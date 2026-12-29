import type { CodexConfig, SkillSpec } from "niceeval/adapter";
import { changeFrequency, shell } from "niceeval/sandbox";
import type { SandboxAction, SandboxCommand } from "niceeval/sandbox";

/**
 * Obelisk 记忆条件:官方 Node CLI(`@obelisk-apps/cli`)把 `~/.codex/sessions` 的会话 transcript
 * 索引进本地 `~/.obelisk/obelisk.sqlite`(SQLite + FTS5)，配套 Skill 教 agent 经
 * `obelisk --query <file>` / `obelisk --search "text"` 检索自己的历史会话。
 *
 * ## 会话归档
 *
 * Agent 启动时会重置 `~/.codex/sessions`。`obeliskArchiveSessions()`（Agent after）把每条 Attempt 的
 * rollout jsonl 复制到 `$HOME/.obelisk-session-archive`，`obeliskRestoreSessions()`（Agent before）再复制回新的
 * `~/.codex/sessions` 并重建索引。归档目录在 Sandbox 内，随 Eval Group 复用延续；本条件不做跨 run checkpoint。
 * Sandbox 必须真正复用（非 root、`lifetimeMs` 覆盖整条 lane），否则中途换容器会丢掉历史会话。
 */

/** npm registry 上 `@obelisk-apps/cli` 固定版本；Before Cache 安装步骤与结果 flags 共用这一处。 */
export const OBELISK_VERSION = "0.2.2";
const OBELISK_SKILL_REVISION = "f618952b1e366a2cc7b86525347fafd654091854";

/** 安装配方版本，与 CLI 版本正交：安装步骤变了就加一档（进入 Before Cache fingerprint）。 */
export const OBELISK_SETUP_REVISION = "r7";
const OBELISK_BIN = "/usr/local/bin/obelisk";

/**
 * 教 agent 用 `obelisk --search` / `--query` 检索历史会话的官方 Skill。内容从
 * tommy0103/obelisk-skill 的固定 commit 原样 vendored（见目录内 UPSTREAM.md）；使用
 * local SkillSpec 让每条 Attempt 直接上传同一份不可变制品，不再重复 clone 远端仓库。
 */
export const obeliskSkill: SkillSpec = {
  kind: "local",
  path: "experiments/shared/obelisk-skill",
  name: "obelisk",
};

/** 记忆条件的实验事实：换 `obeliskVersion` 就是换了被测条件，历史结果不应混入。 */
export function obeliskFlags(): Record<string, string> {
  return {
    memory: "obelisk",
    obeliskVersion: OBELISK_VERSION,
  };
}

/**
 * 会话归档放在 `$HOME/.obelisk-session-archive`（独立于 `~/.codex/sessions`）：
 * Eval Group 复用同一台物理容器时 `$HOME` 会跨 Attempt 保留，而 Codex Adapter 启动时会重置
 * `~/.codex/sessions`，因此用独立子目录保存已归档的 rollout jsonl，并在每次回合前后还原/回存。
 */
const SESSION_ARCHIVE_DIR = "$HOME/.obelisk-session-archive";

/**
 * `after`:agent 回合结束、`$HOME` 被重置之前，把这条 Attempt 写下的 rollout jsonl
 * 复制进归档目录。会话文件名带 session UUID，同名不会冲突，重复复制是幂等的——每条 Attempt
 * 结束时归档目录会包含它自己加上之前所有 Attempt 已归档过的会话。
 */
export function obeliskArchiveSessions(): SandboxCommand {
  return async (sb, ctx) => {
    await sb.runShellOrThrow(
      `mkdir -p "${SESSION_ARCHIVE_DIR}"; [ -d "$HOME/.codex/sessions" ] && cp -R "$HOME/.codex/sessions/." "${SESSION_ARCHIVE_DIR}/" 2>/dev/null; true`,
    );
    const result = await sb.runShellOrThrow(
      `find "${SESSION_ARCHIVE_DIR}" -name "*.jsonl" 2>/dev/null | wc -l | tr -d " "`,
    );
    const archived = Number.parseInt(result.stdout.trim(), 10) || 0;
    ctx.progress({ message: `[obelisk] archived ${archived} session file(s)` });
  };
}

/**
 * `before`:codex 的 agent setup 这时已经重置了 `$HOME`（`~/.codex/sessions` 随之清空），
 * agent 回合开始前把归档找回来——把之前所有 Attempt 累积的会话重新摆回 obelisk 固定索引的
 * 路径，让这条 Attempt 的 agent 能查到自己之前跑过的题。首条 Attempt 归档目录还是空的，`cp`
 * 没内容可复制，正常跳过。
 */
export function obeliskRestoreSessions(): SandboxCommand {
  return async (sb, ctx) => {
    await sb.runShellOrThrow(
      `mkdir -p "$HOME/.codex/sessions" "${SESSION_ARCHIVE_DIR}"; cp -R "${SESSION_ARCHIVE_DIR}/." "$HOME/.codex/sessions/" 2>/dev/null; true`,
    );
    const result = await sb.runShellOrThrow(
      'find "$HOME/.codex/sessions" -name "*.jsonl" 2>/dev/null | wc -l | tr -d " "',
    );
    const restored = Number.parseInt(result.stdout.trim(), 10) || 0;
    ctx.progress({ message: `[obelisk] restored ${restored} session file(s)` });
  };
}

/**
 * Sandbox 级声明式 Before Cache 步骤：以 `node` 身份确保 `/usr/local/bin/obelisk` 已安装为固定版本
 * `OBELISK_VERSION`（前序 `memorybenchBaseSetup` 已将 `/usr/local` 授权给 `node`），缺失时通过
 * `npm install -g --prefix /usr/local` 安装并校验版本。
 *
 * 不在这里代 agent 建索引或跑 `obelisk --build`——首次索引和后续查询都是被测 Skill 该教会
 * agent 自己做的事，属于记忆条件本身，不是环境准备。
 */
export function obeliskProbe(): SandboxAction {
  return shell({
    id: "memorybench.obelisk.install",
    command: [
      "set -eux",
      `${OBELISK_BIN} --version 2>/dev/null | grep -Fx ${JSON.stringify(OBELISK_VERSION)} || npm install -g --prefix /usr/local ${JSON.stringify(`@obelisk-apps/cli@${OBELISK_VERSION}`)}`,
      `${OBELISK_BIN} --version 2>/dev/null | grep -Fx ${JSON.stringify(OBELISK_VERSION)}`,
    ].join("\n"),
    user: "node",
    changeFrequency: changeFrequency.rare,
    cache: { fingerprint: `${OBELISK_VERSION}-${OBELISK_SETUP_REVISION}` },
  });
}

/** Obelisk 的 Skill 与 session hooks 直接属于官方 Codex Agent factory。 */
export function obeliskCodexConfig(): Pick<CodexConfig, "skills" | "before" | "after"> {
  return {
    skills: [obeliskSkill],
    before: [obeliskRestoreSessions()],
    after: [obeliskArchiveSessions()],
  };
}
