import { defineConfig } from "niceeval";

export default defineConfig({
  // 不在这里配 judge：judge 配置进指纹，写在全局会让换一次评审模型作废所有 eval 的沿用结果。
  // 用到 judge 的 eval 自己声明（目前只有 evals/toggl-cli/04-billing-doc）。
  // 评审模型不与被测 agent 相同（避免自评）；代理的可用模型会变，见 AGENTS.md「judge 配置写在 eval 上」。

  // compare 的重型仓库题与链式记忆题按 30 分钟设计；全局值不能把实验级上限截回 10 分钟。
  timeoutMs: 1_800_000,

  // 全局并发硬上限，同时约束多实验首次 Before Cache miss，避免多个 Attempt 并发编译
  // mempal/remem 造成 cache stampede 与 OOM。实验自己的 maxConcurrency 是独立的实验级闸，
  // 只串行化本实验，不钳全局；共享状态条件由各自 Eval Group 的串行队列保证。
  maxConcurrency: 10,
});
