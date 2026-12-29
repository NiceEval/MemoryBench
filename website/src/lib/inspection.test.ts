import assert from "node:assert/strict";
import test from "node:test";

import {
  aggregateExperimentTiming,
  formatDurationMs,
  resolveExperimentModel,
  splitAttemptTimingActivities,
  summarizeCompareExperiments,
  type CompareExperimentSummaryInput,
  type OverviewExperiment,
} from "./inspection.ts";

function fakeExperiment(
  experimentId: string,
  opts: {
    observed: number;
    classified: number;
    passed: number;
    failed: number;
    costUSD: number | null;
    costState?: "available" | "partial" | "unavailable";
    passRateState?: "available" | "partial" | "unavailable";
  },
): CompareExperimentSummaryInput {
  const passRateValue = opts.classified > 0 ? opts.passed / opts.classified : null;
  return {
    experimentId,
    denominator: {
      expected: opts.observed,
      observed: opts.observed,
      classified: opts.classified,
      missing: 0,
    },
    verdict: {
      tally: {
        passed: opts.passed,
        failed: opts.failed,
        scored: 0,
        errored: 0,
        skipped: 0,
      },
      passRate: {
        state: opts.passRateState ?? (passRateValue !== null ? "available" : "unavailable"),
        value: passRateValue,
        samples: opts.classified,
        total: opts.observed,
        basis: "planned-attempt",
        issues: [],
        refs: [],
      },
    },
    costUSD: {
      source: opts.costUSD !== null ? "reported" : null,
      state: opts.costState ?? (opts.costUSD !== null ? "available" : "unavailable"),
      value: opts.costUSD,
      samples: opts.costUSD !== null ? opts.observed : 0,
      total: opts.observed,
      basis: "planned-attempt",
      issues: [],
      refs: [],
    },
  };
}

test("summarizeCompareExperiments 仅聚合 compare/ 实验，排除 signalbox/* 等非对比实验", () => {
  const summary = summarizeCompareExperiments([
    fakeExperiment("compare/codex", { observed: 10, classified: 10, passed: 8, failed: 2, costUSD: 4.5 }),
    fakeExperiment("compare/codex-mempal", { observed: 10, classified: 10, passed: 9, failed: 1, costUSD: 5.5 }),
    fakeExperiment("signalbox/codex", { observed: 9, classified: 9, passed: 1, failed: 8, costUSD: 99.0 }),
    fakeExperiment("signalbox/codex-mempal", { observed: 9, classified: 9, passed: 9, failed: 0, costUSD: 88.0 }),
  ]);

  assert.equal(summary.observed, 20);
  assert.equal(summary.classified, 20);
  assert.equal(summary.passed, 17);
  assert.equal(summary.failed, 3);
  assert.equal(summary.passRate.state, "available");
  assert.equal(summary.passRate.value, 17 / 20);
  assert.equal(summary.costUSD.state, "available");
  assert.equal(summary.costUSD.value, 10);
  assert.equal(summary.maxPassRate, 0.9);
});

test("summarizeCompareExperiments 无 compare 结果或成本未知时保持 unavailable，不补 0", () => {
  const empty = summarizeCompareExperiments([
    fakeExperiment("signalbox/codex", { observed: 9, classified: 9, passed: 5, failed: 4, costUSD: 12 }),
  ]);
  assert.equal(empty.observed, 0);
  assert.equal(empty.passRate.state, "unavailable");
  assert.equal(empty.passRate.value, null);
  assert.equal(empty.costUSD.state, "unavailable");
  assert.equal(empty.costUSD.value, null);
  assert.equal(empty.maxPassRate, null);

  const partialCost = summarizeCompareExperiments([
    fakeExperiment("compare/codex", { observed: 4, classified: 4, passed: 3, failed: 1, costUSD: 2 }),
    fakeExperiment("compare/bub", { observed: 4, classified: 4, passed: 2, failed: 2, costUSD: null, costState: "unavailable" }),
  ]);
  assert.equal(partialCost.costUSD.state, "partial");
  assert.equal(partialCost.costUSD.value, 2);
});

test("splitAttemptTimingActivities 拆分 agentDurationMs 与 prepareDurationMs 且不重复计入嵌套子节点", () => {
  const split = splitAttemptTimingActivities({
    state: "complete",
    activities: [
      { activityId: "a1", parentActivityId: null, phase: "attempt.before", durationMs: 30_000 },
      { activityId: "a2", parentActivityId: "a1", phase: "sandbox.prepare", durationMs: 25_000 },
      { activityId: "a3", parentActivityId: "a1", phase: "agent.install", durationMs: 4_000 },
      { activityId: "a4", parentActivityId: null, phase: "eval.run", durationMs: 120_000 },
      { activityId: "a5", parentActivityId: "a4", phase: "agent.send", durationMs: 90_000 },
      { activityId: "a6", parentActivityId: "a5", phase: "agent.turn", durationMs: 89_000 },
      { activityId: "a7", parentActivityId: "a4", phase: "sandbox.command", durationMs: 28_000 },
      { activityId: "a8", parentActivityId: null, phase: "attempt.after", durationMs: 5_000 },
    ],
  });

  assert.deepEqual(split, {
    agentDurationMs: 90_000,
    prepareDurationMs: 30_000,
  });
});

test("splitAttemptTimingActivities 在非 complete 或缺失阶段时保持 null 不补 0", () => {
  assert.deepEqual(
    splitAttemptTimingActivities({
      state: "not-recorded",
      activities: [{ activityId: "a1", parentActivityId: null, phase: "agent.send", durationMs: 10_000 }],
    }),
    { agentDurationMs: null, prepareDurationMs: null },
  );

  assert.deepEqual(
    splitAttemptTimingActivities({
      state: "complete",
      activities: [{ activityId: "a1", parentActivityId: null, phase: "sandbox.prepare", durationMs: 15_000 }],
    }),
    { agentDurationMs: null, prepareDurationMs: 15_000 },
  );
});

test("aggregateExperimentTiming 区分 available / partial / unavailable 且未知保持 null", () => {
  const legacy = aggregateExperimentTiming([
    { agentDurationMs: null, prepareDurationMs: null },
    { agentDurationMs: null, prepareDurationMs: null },
  ]);
  assert.equal(legacy.agentDurationMs, null);
  assert.equal(legacy.prepareDurationMs, null);
  assert.equal(legacy.agentState, "unavailable");
  assert.equal(legacy.prepareState, "unavailable");

  const partial = aggregateExperimentTiming([
    { agentDurationMs: 60_000, prepareDurationMs: 10_000 },
    { agentDurationMs: null, prepareDurationMs: 20_000 },
  ]);
  assert.equal(partial.agentDurationMs, 60_000);
  assert.equal(partial.agentState, "partial");
  assert.equal(partial.agentSamples, 1);
  assert.equal(partial.prepareDurationMs, 30_000);
  assert.equal(partial.prepareState, "available");
  assert.equal(partial.prepareSamples, 2);
});

test("resolveExperimentModel 从实验快照读取真实模型并在缺失时回退 —", () => {
  assert.equal(
    resolveExperimentModel({ model: { state: "available", value: "gpt-5.6-luna" } } as Pick<OverviewExperiment, "model">),
    "gpt-5.6-luna",
  );
  assert.equal(
    resolveExperimentModel({ model: { state: "mixed" } } as Pick<OverviewExperiment, "model">),
    "mixed",
  );
  assert.equal(
    resolveExperimentModel({ model: { state: "unavailable" } } as Pick<OverviewExperiment, "model">),
    "—",
  );
  assert.equal(resolveExperimentModel(undefined), "—");
});

test("formatDurationMs 未知返回 —，已知按 s / min / h 格式化", () => {
  assert.equal(formatDurationMs(null), "—");
  assert.equal(formatDurationMs(42_000), "42 s");
  assert.equal(formatDurationMs(180_000), "3 min");
  assert.equal(formatDurationMs(5_400_000), "1.5 h");
});
