import { defineExperiment } from "niceeval";
import { codexAgent } from "niceeval/adapter";
import { dockerSandbox } from "niceeval/sandbox";
import {
  rememCodexConfig,
  rememFlags,
  rememInstall,
} from "../shared/remem.ts";
import { CODEX_BASE_IMAGE, memorybenchBaseSetup } from "../shared/sandbox-base.ts";
import { rustToolchainSetup } from "../../plugins/rust-toolchain.ts";

const MODEL = "gpt-5.6-luna";
// Remem 没有跨物理容器 checkpoint。最大 Group 有 8 个 member，每条最多 30 分钟；
// Docker TTL 又不能续期，所以要覆盖整条 lane，而不只是单条 Attempt。
const STATEFUL_GROUP_LIFETIME_MS = 5 * 60 * 60_000;

// codex-remem 变体：同模型，只多 remem 记忆条件（SessionStart/Stop hook + `remem mcp`）。
// 记忆态是本次 run 物理沙箱内的 `$HOME/.remem/`，不做跨 run checkpoint；要从空库开始，开一次新 run 即可。
// 背景见 experiments/shared/remem.ts 文件头。
export default defineExperiment({
  evals: ["react-hook-form/", "react-datepicker/", "downshift/", "react-tooltip/", "yet-another-react-lightbox/", "toggl-cli/"],
  description: "codex · gpt-5.6-luna · remem",
  labels: { line: "codex", memory: "remem" }, // 报告坐标必须随 sealed Run 保存，网页不读取私有 flags
  adapter: codexAgent({ ...rememCodexConfig(MODEL), checkEndpoint: true }),
  flags: rememFlags(MODEL),
  model: MODEL,
  // 每次借出前，NiceEval 要求剩余 TTL 足以覆盖本条 Attempt 的 30 分钟上限和 cleanup；
  // Docker TTL 不可续期。1 小时配置在两路全量跑的 05→06 之间触发了正常轮换，导致
  // raw_messages 从 63 回到 14。5 小时覆盖 8 × 30 分钟的最长 Group 和收尾余量。
  sandbox: dockerSandbox({ source: { type: "image", image: CODEX_BASE_IMAGE }, lifetimeMs: STATEFUL_GROUP_LIFETIME_MS, pathPrepend: ["/usr/local/bin"] })
    .before(memorybenchBaseSetup("codex"))
    .before(rustToolchainSetup())
    .before(rememInstall()),
  // 复用:remem 安装层由 Before Cache 管理。Agent before 的 `remem install --target codex` 在残留 $HOME
  // 上幂等重放(2026-08-04 手工验证过两遍:key/db 显示 existing、mcp_servers.remem 不重复写)。
  earlyExit: false,
  // Group 内沿实际执行历史积累本地状态；单实验内串行推进各 Eval Group，全局多实验上限为 10。
  // 当前 Eval Group 不把数组位置解释成业务顺序。
  maxConcurrency: 1,
  // 与 codex baseline/mempal/nowledge 对齐;toggl-cli 链式题需要 30 分钟的 agent deadline,
  // 实验上限保持一致不截断它的单题超时。
  timeoutMs: 1_800_000,
});
