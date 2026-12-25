import { defineExperiment } from "niceeval";
import { dockerSandbox } from "niceeval/sandbox";
import { codexAgent } from "niceeval/adapter";
import {
  obeliskCodexConfig,
  obeliskFlags,
  obeliskProbe,
} from "../shared/obelisk.ts";
import { CODEX_BASE_IMAGE, memorybenchBaseSetup } from "../shared/sandbox-base.ts";

// Obelisk 的 session archive 也只存在于当前物理容器；与 Remem 一样，TTL 必须覆盖
// 最长 8-member Group 的整条 lane，不能在正常寿命轮换时丢掉前题会话。
const STATEFUL_GROUP_LIFETIME_MS = 5 * 60 * 60_000;

// codex-obelisk 变体：官方 Node CLI 把 `~/.codex/sessions` 索引进本地 SQLite，Skill 教 agent 用
// `obelisk --query` / `--search` 检索自己的历史会话。纯本地、无外部服务，是与 mempal(host checkpoint)、
// nowledge(远程服务)不同的第三种记忆拓扑。
// 记忆态：一次 run 的物理沙箱内积累，由 obeliskArchiveSessions()/obeliskRestoreSessions() 在 Agent
// after/before 归档、还原会话；归档目录不出沙箱，所以 Sandbox 必须真正复用。背景见 shared/obelisk.ts。
export default defineExperiment({
  evals: ["react-hook-form/", "react-datepicker/", "downshift/", "react-tooltip/", "yet-another-react-lightbox/", "toggl-cli/"],
  description: "codex · gpt-5.6-luna · obelisk",
  labels: { line: "codex", memory: "obelisk" },  // 报告坐标必须随 sealed Run 保存，网页不读取私有 flags
  // Agent factory 提供 Skill 与每条 Attempt 的归档/还原，物理镜像探针仍由 Sandbox 明确拥有。
  adapter: codexAgent({ ...obeliskCodexConfig(), checkEndpoint: true }),
  flags: obeliskFlags(),
  model: "gpt-5.6-luna",
  // Docker TTL 不可续期；5 小时覆盖 8 × 30 分钟的最长 Group 和收尾余量。
  sandbox: dockerSandbox({ source: { type: "image", image: CODEX_BASE_IMAGE }, lifetimeMs: STATEFUL_GROUP_LIFETIME_MS, pathPrepend: ["/usr/local/bin"] })
    .before(memorybenchBaseSetup("codex"))
    .before(obeliskProbe()),
  earlyExit: false,
  // Group 内沿实际执行历史积累 session；不同仓库家族使用独立 Sandbox 并行推进。
  // 当前 Eval Group 不把数组位置解释成业务顺序。
  // One long-lived Sandbox per compare maximizes physical reuse; the repo cap is 10.
  maxConcurrency: 1,
  // 与 codex baseline/mempal/nowledge 对齐,消除条件间超时偏置;toggl-cli 链式题需要
  // 30 分钟的 agent 超时,实验级上限不能比它更紧。
  timeoutMs: 1_800_000,
});
