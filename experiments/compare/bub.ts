import { defineExperiment } from "niceeval";
import { dockerSandbox } from "niceeval/sandbox";
import { bubAgent } from "niceeval/adapter";
import { BUB_BASE_IMAGE, memorybenchBaseSetup } from "../shared/sandbox-base.ts";

// compare 组唯一一组【可对比】的实验：同一批题、同一个模型(gpt-5.6-luna)，实验名不带模型名。
//
// 这一条是 Bub 的 **no-memory baseline，不是 tape 记忆条件**：bub 的 tape 只用于同一 Attempt 内的会话续接
// 与 transcript，本实验不提供跨 Eval 的 tape 检索，所以用途是「同模型下 bub vs codex 的 Agent 对照」。
// 要采 tape 记忆条件，须先零成本验证 bub 是否有跨 session 检索历史 tape 的能力，再另开变体文件。
export default defineExperiment({
  description: "bub · gpt-5.6-luna",
  labels: { line: "bub", memory: "baseline" },  // 报告坐标必须随 sealed Run 保存，网页不读取私有 flags
  // 显式共用 CODEX_* 代理，保证两条 baseline 的模型与上游服务一致。
  adapter: bubAgent({
    baseUrl: process.env.CODEX_BASE_URL,
    apiKey: process.env.CODEX_API_KEY,
  }),
  flags: { memory: "baseline" },
  model: "gpt-5.6-luna", // 两边钉同一个模型,差异才归因到 agent / 记忆机制
  evals: ["react-hook-form/", "react-datepicker/", "downshift/", "react-tooltip/", "yet-another-react-lightbox/", "toggl-cli/"],
  // 从 NiceEval 官方 Bub 镜像起步，经 memorybenchBaseSetup("bub") Before Cache 收敛公共工具与 /usr/local 权限。
  sandbox: dockerSandbox({ source: { type: "image", image: BUB_BASE_IMAGE }, lifetimeMs: 60 * 60_000 })
    .before(memorybenchBaseSetup("bub")),
  // 注:各题仓库检出、依赖安装与环境说明属于 Eval 自身准备，声明在各题组的 fixture.ts `.before()` 中；experiment 只管怎么跑。
  earlyExit: false, // 要完整通过率分布,以便报 pass^k
  // 单实验内保持 1 条并发 lane 依次推进各 Eval Group，最大化物理 Sandbox 复用；全局 10 是多实验并行时的资源安全阀。
  maxConcurrency: 1,
  // 与 codex 各条对齐，避免重型题与 toggl-cli 链式题（单题 timeoutMs: 1_800_000）被实验级上限截断。
  timeoutMs: 1_800_000,
});
