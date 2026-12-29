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

// Signalbox 记忆组：Codex + mempal，其余与 signalbox/codex 一致。
// 正式采集用新的 MEMPAL_COHORT 从空 checkpoint 起跑，并完整重放 01…09；
// 不要单跑某个检查点后把失败归因给记忆（见 evals/signalbox/README.md）。
export default defineExperiment({
  evals: ["signalbox/"],
  description: "signalbox · codex · gpt-5.6-luna · mempal",
  labels: { line: "codex", memory: "mempal", suite: "signalbox" },
  adapter: codexAgent({ ...mempalCodexConfig(), checkEndpoint: true }),
  flags: mempalFlags(),
  model: "gpt-5.6-luna",
  sandbox: dockerSandbox({ source: { type: "image", image: CODEX_BASE_IMAGE }, lifetimeMs: 60 * 60_000, pathPrepend: ["/usr/local/bin"] })
    .before(memorybenchBaseSetup("codex"))
    .before(rustToolchainSetup())
    .before(mempalInstall("codex"))
    .before(mempalWarmup("codex"))
    .before(mempalLoadState)
    .after(mempalSaveState),
  earlyExit: false,
  maxConcurrency: 1,
  timeoutMs: 1_800_000,
});
