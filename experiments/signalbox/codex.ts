import { defineExperiment } from "niceeval";
import { dockerSandbox } from "niceeval/sandbox";
import { codexAgent } from "niceeval/adapter";
import { CODEX_BASE_IMAGE, memorybenchBaseSetup } from "../shared/sandbox-base.ts";

// Signalbox 对照组：Codex 无记忆。与 signalbox/codex-mempal 只差记忆条件，
// 模型、超时、并发与 compare 同口径。不并入 compare 矩阵（站点只收 `compare/`）。
// 题组语义与读法见 evals/signalbox/README.md。
export default defineExperiment({
  evals: ["signalbox/"],
  description: "signalbox · codex · gpt-5.6-luna",
  labels: { line: "codex", memory: "baseline", suite: "signalbox" },
  adapter: codexAgent({ checkEndpoint: true }),
  flags: { memory: "baseline" },
  model: "gpt-5.6-luna",
  sandbox: dockerSandbox({ source: { type: "image", image: CODEX_BASE_IMAGE }, lifetimeMs: 60 * 60_000 })
    .before(memorybenchBaseSetup("codex")),
  earlyExit: false,
  // 同一 Eval Group 串行共用一台 Sandbox，按评估用例 ID（01…09）排序执行。
  maxConcurrency: 1,
  timeoutMs: 1_800_000,
});
