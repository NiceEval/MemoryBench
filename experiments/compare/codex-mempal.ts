import { defineExperiment } from "niceeval";
import { dockerSandbox } from "niceeval/sandbox";
import { codexAgent } from "niceeval/adapter";
import {
  mempalCodexConfig,
  mempalFlags,
  mempalInstall,
  mempalLoadState,
  mempalSaveState,
  mempalWarmup,
} from "../shared/mempal.ts";
import { CODEX_BASE_IMAGE, memorybenchBaseSetup } from "../shared/sandbox-base.ts";
import { rustToolchainSetup } from "../../plugins/rust-toolchain.ts";

// codex-mempal 变体:agent 用自带 shell 跑 mempal CLI(`search` / `ingest`),
// Skill 教它先搜索、后写入耐久决策。不走 MCP(见 shared/mempal.ts 文件头注)。
//
// 环境从 NiceEval release-pinned Codex 官方镜像起步；稳定安装与 embedding 预热由
// Before Cache 自动构建并复用，不要求本地预构建镜像。
// host checkpoint 按 cohort × Experiment × Eval Group 隔离并跨 run 累积。正式比较用新的
// `MEMPAL_COHORT` 从空状态起跑，并把 cohort 记进 flags；不需要删除其它批次的 checkpoint。
export default defineExperiment({
  evals: ["react-hook-form/", "react-datepicker/", "downshift/", "react-tooltip/", "yet-another-react-lightbox/", "toggl-cli/"],
  description: "codex · gpt-5.6-luna · mempal",
  labels: { line: "codex", memory: "mempal" },  // 报告坐标必须随 sealed Run 保存，网页不读取私有 flags
  adapter: codexAgent({ ...mempalCodexConfig(), checkEndpoint: true }),
  flags: mempalFlags(),
  model: "gpt-5.6-luna",
  // Eval Group 自己复用物理 Docker Sandbox；lifetimeMs 是每条长 Attempt 的明确容器寿命预算。
  sandbox: dockerSandbox({ source: { type: "image", image: CODEX_BASE_IMAGE }, lifetimeMs: 60 * 60_000, pathPrepend: ["/usr/local/bin"] })
    .before(memorybenchBaseSetup("codex"))
    .before(rustToolchainSetup())
    .before(mempalInstall("codex"))
    .before(mempalWarmup("codex"))
    .before(mempalLoadState)
    .after(mempalSaveState),
  earlyExit: false,
  // 单实验内串行推进各 Eval Group（host checkpoint 按 Experiment × Group 隔离）；全局多实验上限为 10。
  maxConcurrency: 1,
  // 与其它 compare 实验对齐，避免重型题与 toggl-cli 链式题（单题 timeoutMs: 1_800_000）被实验上限截断。
  timeoutMs: 1_800_000,
});
