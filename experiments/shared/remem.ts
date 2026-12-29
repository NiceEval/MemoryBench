import { setTimeout as delay } from "node:timers/promises";
import type { CodexConfig } from "niceeval/adapter";
import { changeFrequency, command, shell } from "niceeval/sandbox";
import type {
  SandboxAction,
  SandboxCommand,
  SandboxCommandTarget,
} from "niceeval/sandbox";
import { CARGO_HOME, RUSTUP_HOME, rustToolchainSetup } from "../../plugins/rust-toolchain.ts";

/**
 * remem 记忆条件:https://github.com/majiayu000/remem —— 单二进制、本地 SQLite，
 * Codex 集成用 SessionStart(读)/ Stop(写)hook + MCP server(`remem mcp`)。
 *
 * ## 拓扑与记忆态语义
 *
 * 状态是纯本地文件(`$HOME/.remem/`)，没有跨 run checkpoint。每个 Eval Group 独占一台可复用 Docker
 * Sandbox：组内串行并在 `$HOME` 中积累记忆，组间并行；Attempt 间只 reset workdir，不清 `$HOME`。
 * 因此 Sandbox 必须被真正复用，非 root 身份与足够长的 `lifetimeMs`（本地状态型条件按整条 lane 设为 5 小时）
 * 缺一不可，否则中途换容器会丢掉已积累的记忆。
 *
 * ## 安装与二进制
 *
 * remem 预编译二进制要求 glibc >= 2.39，官方 Codex 基底更旧，所以 `rememPrepare()` 从源码
 * `cargo install remem-ai --no-default-features` 安装，并作为 Before Cache 层复用。
 * `--no-default-features` 关掉 `local-onnx` embedding（其预编译库同样要求新 glibc），检索退化到
 * `feature-hash` + FTS5 BM25 + entity index；记忆捕获/蒸馏路径不受影响。
 *
 * ## 提炼（extraction）的凭据路由
 *
 * Stop hook 的后台 worker 会再启动一个 Codex CLI，且固定忽略用户 config，所以不读 Adapter 写进
 * `~/.codex/config.toml` 的自定义 provider。本文件用专用 wrapper 把 `openai_base_url` 以 CLI override 传入，
 * 并显式钉住 memory model。Agent after 在 25s 收尾预算内尽力排空 extraction，下一条 Attempt 的 Agent before
 * 继续收敛未完成的 retry；丢失、终止失败、超时或零 memory-AI call 都会明确报错。
 */

/** remem crates.io 版本；Before Cache 与结果 flags 共用这一处。 */
export const REMEM_VERSION = "0.6.47";

/** 安装配方版本，与 remem 版本正交：安装步骤变了就加一档（进入 Before Cache fingerprint）。 */
export const REMEM_SETUP_REVISION = "r9";

const REMEM_TEARDOWN_DRAIN_TIMEOUT_MS = 25_000;
const REMEM_SETUP_RECOVERY_TIMEOUT_MS = 5 * 60_000;
const REMEM_DRAIN_POLL_MS = 1_000;
const REMEM_BIN = "/usr/local/bin/remem";
const REMEM_CODEX_WRAPPER = "$HOME/.local/bin/remem-codex";

/** 报告分组与 provenance 共用的实验事实。 */
export function rememFlags(memoryModel: string): Record<string, string> {
  return {
    memory: "remem",
    rememVersion: REMEM_VERSION,
    rememMemoryModel: memoryModel,
  };
}

function commandFailure(label: string, result: { exitCode: number; stdout: string; stderr: string }): Error {
  const tail = (result.stderr || result.stdout).trim().slice(-500) || "no output";
  return new Error(`[remem] ${label} failed (exit ${result.exitCode}): ${tail}`);
}

function requiredCodexBaseUrl(): string {
  const value = process.env.CODEX_BASE_URL?.trim();
  if (!value || !/^https?:\/\/[^\s"]+$/.test(value)) {
    throw new Error("CODEX_BASE_URL must be a non-empty HTTP(S) URL without whitespace or quotes.");
  }
  return value;
}

function requiredCodexApiKey(): string {
  const value = process.env.CODEX_API_KEY?.trim();
  if (!value) throw new Error("CODEX_API_KEY is required for Remem memory extraction.");
  return value;
}

function assertMemoryModel(memoryModel: string): void {
  if (!/^[a-z0-9][a-z0-9._-]*$/i.test(memoryModel)) {
    throw new Error(`Invalid Remem memory model name: ${JSON.stringify(memoryModel)}`);
  }
}

/**
 * 编译并安装 remem 二进制（依赖前序公共 Rust 工具链层），与 rustup 分层缓存。
 */
export function rememInstall(): SandboxAction {
  return shell({
    id: "memorybench.remem.install",
    command: [
      "set -eu",
      `export RUSTUP_HOME=${RUSTUP_HOME} CARGO_HOME=${CARGO_HOME}`,
      `export PATH="/usr/local/bin:${CARGO_HOME}/bin:$HOME/.cargo/bin:$PATH"`,
      `${REMEM_BIN} --version 2>/dev/null | grep -F -- ${JSON.stringify(REMEM_VERSION)} >/dev/null || cargo install remem-ai --version ${JSON.stringify(REMEM_VERSION)} --bin remem --no-default-features --locked --root /usr/local`,
      `${REMEM_BIN} --version | grep -F -- ${JSON.stringify(REMEM_VERSION)} >/dev/null`,
    ].join("\n"),
    user: "node",
    changeFrequency: changeFrequency.rare,
    cache: { fingerprint: `${REMEM_VERSION}-${REMEM_SETUP_REVISION}` },
  });
}

/**
 * 声明式安装层拆分为两步（公共 Rust 工具链 → 编译安装 remem），由 Before Cache 自动构建、
 * 发现并跨实验复用；只有后面的 extraction drain 因为依赖运行期队列状态而继续保留 callback。
 */
export function rememPrepare(): readonly [SandboxAction, SandboxAction] {
  return [rustToolchainSetup(), rememInstall()] as const;
}

const INSTALL_REMEM_CODEX_WRAPPER = [
  "set -eu",
  'test -n "${CODEX_BASE_URL:-}" || { printf \'%s\\n\' \'[remem] CODEX_BASE_URL is required\' >&2; exit 1; }',
  'test -x /usr/local/bin/codex || { printf \'%s\\n\' \'[remem] /usr/local/bin/codex is missing\' >&2; exit 1; }',
  'install -d -m 0755 "$HOME/.local/bin"',
  `cat >"${REMEM_CODEX_WRAPPER}" <<'EOF'`,
  "#!/bin/sh",
  ': "${CODEX_BASE_URL:?CODEX_BASE_URL is required for Remem memory extraction}"',
  'exec /usr/local/bin/codex -c "openai_base_url=\\"${CODEX_BASE_URL}\\"" "$@"',
  "EOF",
  `chmod 0755 "${REMEM_CODEX_WRAPPER}"`,
].join("\n");

/**
 * before 的静态命令都用 `shell()` / `command()` 声明，因此
 * `niceeval exp ... --dry --commands` 能按生命周期顺序展示它们。这些步骤每条
 * Attempt 幂等收敛：重写同一 wrapper、重放 remem install、重申明 profile。
 */
export function rememAgentBefore(
  memoryModel: string,
  codexBaseUrl: string,
  codexApiKey: string,
): SandboxCommand[] {
  assertMemoryModel(memoryModel);
  const wrapperPath = REMEM_CODEX_WRAPPER.replace("$HOME", "${HOME}");
  return [
    shell(INSTALL_REMEM_CODEX_WRAPPER, { env: { CODEX_BASE_URL: codexBaseUrl } }),
    command(REMEM_BIN, ["install", "--target", "codex"]),
    shell(`${REMEM_BIN} config set memory_ai.profiles.codex.path "${wrapperPath}"`),
    command(REMEM_BIN, ["model", "use", memoryModel, "--profile", "codex"]),
    shell(
      [
        "set -eu",
        'grep -q \'"SessionStart"\' "${CODEX_HOME:-$HOME/.codex}/hooks.json"',
        'grep -q \'"Stop"\' "${CODEX_HOME:-$HOME/.codex}/hooks.json"',
        'grep -q "mcp_servers.remem" "${CODEX_HOME:-$HOME/.codex}/config.toml"',
        `${REMEM_BIN} config show | grep -Fq -- "${wrapperPath}"`,
        `${REMEM_BIN} model current --profile codex | grep -Fq -- ${JSON.stringify(memoryModel)}`,
        `"${REMEM_CODEX_WRAPPER}" --help >/dev/null`,
      ].join("\n"),
      { env: { CODEX_BASE_URL: codexBaseUrl } },
    ),
    // 上一条 Attempt 如果在 30s teardown 预算内未完成 retry，必须在本条 Agent
    // 启动前收敛，否则 SessionStart 会在旧记忆未就绪时读库。首题空队列立即返回。
    rememDrainExtraction({ baseUrl: codexBaseUrl, apiKey: codexApiKey }, {
      timeoutMs: REMEM_SETUP_RECOVERY_TIMEOUT_MS,
      requireCapturedWork: false,
    }),
  ];
}

interface RememStatus {
  totals?: {
    memories?: number;
    raw_messages?: number;
  };
  raw_archive?: {
    ingest_failures?: number;
  };
  capture_pipeline?: {
    captured?: number;
    dropped?: number;
    unrecovered_spills?: number;
    extract_todo?: number;
    extract_running?: number;
    extract_failed?: number;
  };
  latest_session_memory_spend?: {
    ai_calls?: number;
    ai_total_tokens?: number;
  } | null;
}

function statusCount(value: unknown, label: string): number {
  if (!Number.isSafeInteger(value) || (value as number) < 0) {
    throw new Error(`[remem] status field ${label} is not a non-negative integer.`);
  }
  return value as number;
}

async function readRememStatus(sb: SandboxCommandTarget, signal: AbortSignal): Promise<RememStatus> {
  const result = await sb.runCommand(REMEM_BIN, ["status", "--json"], { signal });
  if (result.exitCode !== 0) throw commandFailure("remem status --json", result);
  try {
    return JSON.parse(result.stdout) as RememStatus;
  } catch (error) {
    throw new Error(
      `[remem] remem status --json returned invalid JSON: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
}

/**
 * Stop hook 会后台启动 `remem worker --once`，所以只看一次 status 会把「已捕获、
 * 尚未提炼」误当成健康。这里等整个本地 extraction queue 排空；如果背景
 * worker 已经退出而队列还有 todo，同步补跑一次 worker，让 Remem 自己的 retry
 * 契约有机会收敛。这是数据依赖的运行时分支，在 `--dry --commands` 中保持 opaque；
 * 其余静态 shell 都是可展示的声明式命令。
 */
function rememDrainExtraction(
  credentials: { baseUrl: string; apiKey: string },
  options: { timeoutMs: number; requireCapturedWork: boolean },
): SandboxCommand {
  return async (sb, ctx) => {
    const deadline = Date.now() + options.timeoutMs;
    let lastQueue = "";

    while (true) {
      const status = await readRememStatus(sb, ctx.signal);
      const memories = statusCount(status.totals?.memories, "totals.memories");
      const rawMessages = statusCount(status.totals?.raw_messages, "totals.raw_messages");
      const captured = statusCount(status.capture_pipeline?.captured, "capture_pipeline.captured");
      const dropped = statusCount(status.capture_pipeline?.dropped, "capture_pipeline.dropped");
      const spills = statusCount(
        status.capture_pipeline?.unrecovered_spills,
        "capture_pipeline.unrecovered_spills",
      );
      const todo = statusCount(status.capture_pipeline?.extract_todo, "capture_pipeline.extract_todo");
      const running = statusCount(
        status.capture_pipeline?.extract_running,
        "capture_pipeline.extract_running",
      );
      const failed = statusCount(
        status.capture_pipeline?.extract_failed,
        "capture_pipeline.extract_failed",
      );
      const ingestFailures = statusCount(status.raw_archive?.ingest_failures, "raw_archive.ingest_failures");
      const aiCalls = statusCount(
        status.latest_session_memory_spend?.ai_calls ?? 0,
        "latest_session_memory_spend.ai_calls",
      );
      const aiTokens = statusCount(
        status.latest_session_memory_spend?.ai_total_tokens ?? 0,
        "latest_session_memory_spend.ai_total_tokens",
      );

      if (dropped > 0 || spills > 0 || failed > 0 || ingestFailures > 0) {
        throw new Error(
          `[remem] capture/extraction is unhealthy: dropped=${dropped}, spills=${spills}, ` +
            `failed=${failed}, ingest_failures=${ingestFailures}.`,
        );
      }

      if (todo === 0 && running === 0) {
        if (options.requireCapturedWork && (captured === 0 || rawMessages === 0 || aiCalls === 0)) {
          throw new Error(
            `[remem] extraction drained without usable memory-AI work: captured=${captured}, ` +
              `raw_messages=${rawMessages}, ai_calls=${aiCalls}.`,
          );
        }
        ctx.progress({
          message: `[remem] extraction drained: captured=${captured}, memories=${memories}, ai_calls=${aiCalls}`,
        });
        return;
      }

      if (Date.now() >= deadline) {
        throw new Error(
          `[remem] extraction did not drain within ${options.timeoutMs}ms: todo=${todo}, running=${running}.`,
        );
      }

      const queue = `todo=${todo}, running=${running}`;
      if (queue !== lastQueue) {
        ctx.progress({ message: `[remem] waiting for extraction: ${queue}` });
        lastQueue = queue;
      }

      if (running === 0) {
        const worker = await sb.runCommand(REMEM_BIN, ["worker", "--once"], {
          env: {
            CODEX_API_KEY: credentials.apiKey,
            CODEX_BASE_URL: credentials.baseUrl,
          },
          sensitiveValues: [credentials.apiKey, credentials.baseUrl],
          signal: ctx.signal,
          timeoutMs: Math.max(1, deadline - Date.now()),
        });
        if (worker.exitCode !== 0) throw commandFailure("remem worker --once", worker);
      }
      await delay(REMEM_DRAIN_POLL_MS, undefined, { signal: ctx.signal });
    }
  };
}

export function rememAgentAfter(credentials: { baseUrl: string; apiKey: string }): SandboxCommand {
  return rememDrainExtraction(credentials, {
    timeoutMs: REMEM_TEARDOWN_DRAIN_TIMEOUT_MS,
    requireCapturedWork: true,
  });
}

/** Codex 主进程和 Remem Stop-hook worker 共用同一份实验凭据/代理路由。 */
export function rememCodexConfig(
  memoryModel: string,
): Pick<CodexConfig, "configFile" | "env" | "before" | "after"> {
  assertMemoryModel(memoryModel);
  const codexBaseUrl = requiredCodexBaseUrl();
  const codexApiKey = requiredCodexApiKey();
  const credentials = { baseUrl: codexBaseUrl, apiKey: codexApiKey };
  return {
    // remem 需要 [features] hooks = true 才能让 SessionStart/Stop 生效;mcp_servers 是
    // Adapter 保留键,不写在这里——remem install 会在 before 里自己往 config.toml 追加
    // [mcp_servers.remem],发生在 Adapter 自己的 setup(含保留键校验)完成之后,不冲突。
    configFile: "configs/codex/remem.toml",
    // apiKey 仍由 Codex Adapter 的专用通道注入；这里只增加 lifecycle worker
    // 必须继承的 base URL。NiceEval 对 env 值统一脱敏，dry plan 只显示 key。
    env: { CODEX_BASE_URL: codexBaseUrl },
    before: rememAgentBefore(memoryModel, codexBaseUrl, codexApiKey),
    after: [
      rememAgentAfter(credentials),
      shell(
        [
          "set -eu",
          'test -s "$HOME/.remem/remem.db"',
          'grep -q \'"Stop"\' "${CODEX_HOME:-$HOME/.codex}/hooks.json"',
        ].join("\n"),
      ),
    ],
  };
}
