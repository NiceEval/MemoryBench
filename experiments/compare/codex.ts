import { defineExperiment } from "niceeval";
import { dockerSandbox } from "niceeval/sandbox";
import { codexAgent } from "niceeval/adapter";
import { CODEX_BASE_IMAGE, memorybenchBaseSetup } from "../shared/sandbox-base.ts";

// compare 组的 Codex 无记忆基线：同模型（gpt-5.6-luna）下与 mempal / obelisk / remem 记忆变体
// 以及 Bub 无记忆基线（compare/bub）对照。
export default defineExperiment({
  evals: ["react-hook-form/", "react-datepicker/", "downshift/", "react-tooltip/", "yet-another-react-lightbox/", "toggl-cli/"],
  description: "codex · gpt-5.6-luna",
  labels: { line: "codex", memory: "baseline" },  // 报告坐标必须随 sealed Run 保存，网页不读取私有 flags
  adapter: codexAgent({ checkEndpoint: true }),
  flags: { memory: "baseline" },
  model: "gpt-5.6-luna", // → ctx.model → niceeval codex adapter 写进 config.toml 的 model 行
  // 从 NiceEval 官方 Codex 镜像起步，经 memorybenchBaseSetup("codex") Before Cache 收敛公共工具与权限。
  sandbox: dockerSandbox({ source: { type: "image", image: CODEX_BASE_IMAGE }, lifetimeMs: 60 * 60_000 })
    .before(memorybenchBaseSetup("codex")),
  // 代理(base_url + key)走 .env,由 niceeval codex adapter 配成自定义 model_provider(wire_api=responses)
  earlyExit: false,
  // 单实验内保持 1 条并发 lane 依次推进各 Eval Group，最大化物理 Sandbox 复用；全局多实验上限为 10。
  maxConcurrency: 1,
  // 与其它 compare 实验对齐，避免重型题与 toggl-cli 链式题（单题 timeoutMs: 1_800_000）被实验上限截断。
  timeoutMs: 1_800_000,
});
