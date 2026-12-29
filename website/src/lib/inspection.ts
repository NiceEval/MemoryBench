import { withInspectionQuery } from "niceeval/inspection/host";
import type { InspectionSuccessDocumentFor } from "niceeval/inspection";

export type OverviewDocument = InspectionSuccessDocumentFor<"overview.get">["overview"];
export type OverviewExperiment = OverviewDocument["experiments"][number];
export type AttemptTimingDocument = InspectionSuccessDocumentFor<"attempt.timing">["timing"];

export interface OverviewMetric {
  readonly state: string;
  readonly value: number | null;
}

export interface TimingActivityLike {
  readonly activityId: string;
  readonly parentActivityId: string | null;
  readonly phase: string;
  readonly durationMs: number;
}

export interface AttemptTimingInput {
  readonly state: string;
  readonly activities: readonly TimingActivityLike[];
}

export interface AttemptTimingSplit {
  readonly agentDurationMs: number | null;
  readonly prepareDurationMs: number | null;
}

export interface ExperimentTimingBreakdown {
  readonly agentDurationMs: number | null;
  readonly prepareDurationMs: number | null;
  readonly agentState: "available" | "partial" | "unavailable";
  readonly prepareState: "available" | "partial" | "unavailable";
  readonly observedAttempts: number;
  readonly agentSamples: number;
  readonly prepareSamples: number;
}

export interface CompareSummary {
  readonly passRate: OverviewMetric;
  readonly observed: number;
  readonly classified: number;
  readonly passed: number;
  readonly failed: number;
  readonly costUSD: OverviewMetric;
  readonly maxPassRate: number | null;
}

export interface MemoryBenchReportData {
  readonly generatedAt: string;
  readonly cutoffIdentity: string;
  readonly overview: OverviewDocument;
  readonly compareTiming: Readonly<Record<string, ExperimentTimingBreakdown>>;
}

const AGENT_PHASES = new Set(["agent.send", "agent.run", "agent.turn"]);

const PREPARE_PHASES = new Set([
  "attempt.before",
  "attempt.setup",
  "sandbox.queue",
  "sandbox.create",
  "sandbox.prepare",
  "sandbox.prepare.experiment",
  "sandbox.prepare.group",
  "sandbox.prepare.eval",
  "agent.install",
  "agent.setup",
  "agent.before",
  "workspace.baseline",
  "telemetry.configure",
]);

function isAgentPhase(phase: string): boolean {
  return AGENT_PHASES.has(phase);
}

function isPreparePhase(phase: string): boolean {
  return PREPARE_PHASES.has(phase) || phase.startsWith("sandbox.prepare.");
}

function hasMatchingAncestor(
  activity: TimingActivityLike,
  byId: ReadonlyMap<string, TimingActivityLike>,
  matcher: (phase: string) => boolean,
): boolean {
  const visited = new Set<string>([activity.activityId]);
  let parentId = activity.parentActivityId;
  while (parentId !== null) {
    if (visited.has(parentId)) return false;
    visited.add(parentId);
    const parent = byId.get(parentId);
    if (!parent) return false;
    if (matcher(parent.phase)) return true;
    parentId = parent.parentActivityId;
  }
  return false;
}

function sumTopLevelMatchingDuration(
  activities: readonly TimingActivityLike[],
  byId: ReadonlyMap<string, TimingActivityLike>,
  matcher: (phase: string) => boolean,
): number | null {
  let matched = 0;
  let total = 0;
  for (const activity of activities) {
    if (!matcher(activity.phase)) continue;
    if (hasMatchingAncestor(activity, byId, matcher)) continue;
    if (!Number.isFinite(activity.durationMs) || activity.durationMs < 0) continue;
    total += activity.durationMs;
    matched += 1;
  }
  return matched > 0 ? total : null;
}

/**
 * 从单条 Attempt 的公开 timing activities 拆分 Agent 耗时与 Prepare 耗时。
 * - 只对 `state === "complete"` 的记录拆分；缺失、部分或无效记录返回 `null`（不补 0）。
 * - 仅累计同类别最顶层节点，避免父节点（如 `attempt.before`）与子节点（如 `sandbox.prepare`）重复计入。
 */
export function splitAttemptTimingActivities(timing: AttemptTimingInput): AttemptTimingSplit {
  if (timing.state !== "complete" || timing.activities.length === 0) {
    return { agentDurationMs: null, prepareDurationMs: null };
  }
  const byId = new Map(timing.activities.map((activity) => [activity.activityId, activity]));
  return {
    agentDurationMs: sumTopLevelMatchingDuration(timing.activities, byId, isAgentPhase),
    prepareDurationMs: sumTopLevelMatchingDuration(timing.activities, byId, isPreparePhase),
  };
}

/** 按实验聚合拆分耗时；若没有任何已知样本则保持 `null`（不补 0）。 */
export function aggregateExperimentTiming(
  splits: readonly AttemptTimingSplit[],
): ExperimentTimingBreakdown {
  const observedAttempts = splits.length;
  let agentSum = 0;
  let agentSamples = 0;
  let prepareSum = 0;
  let prepareSamples = 0;

  for (const split of splits) {
    if (split.agentDurationMs !== null && Number.isFinite(split.agentDurationMs)) {
      agentSum += split.agentDurationMs;
      agentSamples += 1;
    }
    if (split.prepareDurationMs !== null && Number.isFinite(split.prepareDurationMs)) {
      prepareSum += split.prepareDurationMs;
      prepareSamples += 1;
    }
  }

  return {
    agentDurationMs: agentSamples > 0 ? agentSum : null,
    prepareDurationMs: prepareSamples > 0 ? prepareSum : null,
    agentState:
      agentSamples === 0
        ? "unavailable"
        : agentSamples === observedAttempts
          ? "available"
          : "partial",
    prepareState:
      prepareSamples === 0
        ? "unavailable"
        : prepareSamples === observedAttempts
          ? "available"
          : "partial",
    observedAttempts,
    agentSamples,
    prepareSamples,
  };
}

export type CompareExperimentSummaryInput = Pick<
  OverviewExperiment,
  "experimentId" | "denominator" | "verdict" | "costUSD"
>;

/** 仅基于 `compare/` 实验聚合顶部 Summary，排除 `signalbox/*` 等非对比实验。 */
export function summarizeCompareExperiments(
  experiments: readonly CompareExperimentSummaryInput[],
): CompareSummary {
  const compareExperiments = experiments.filter(({ experimentId }) =>
    experimentId.startsWith("compare/"),
  );

  let observed = 0;
  let classified = 0;
  let passed = 0;
  let failed = 0;
  let anyPartialPassRate = false;

  let costSum = 0;
  let costKnownCount = 0;
  let allCostAvailable = compareExperiments.length > 0;

  let maxPassRate: number | null = null;

  for (const exp of compareExperiments) {
    observed += exp.denominator.observed;
    classified += exp.denominator.classified;
    passed += exp.verdict.tally.passed;
    failed += exp.verdict.tally.failed;

    if (exp.verdict.passRate.state === "partial") {
      anyPartialPassRate = true;
    }
    if (
      (exp.verdict.passRate.state === "available" || exp.verdict.passRate.state === "partial") &&
      exp.verdict.passRate.value !== null
    ) {
      maxPassRate =
        maxPassRate === null
          ? exp.verdict.passRate.value
          : Math.max(maxPassRate, exp.verdict.passRate.value);
    }

    if (
      (exp.costUSD.state === "available" || exp.costUSD.state === "partial") &&
      exp.costUSD.value !== null
    ) {
      costSum += exp.costUSD.value;
      costKnownCount += 1;
      if (exp.costUSD.state !== "available") {
        allCostAvailable = false;
      }
    } else {
      allCostAvailable = false;
    }
  }

  const passRate: OverviewMetric =
    classified > 0
      ? {
          state: anyPartialPassRate || classified < observed ? "partial" : "available",
          value: passed / classified,
        }
      : { state: "unavailable", value: null };

  const costUSD: OverviewMetric =
    costKnownCount > 0
      ? {
          state: allCostAvailable ? "available" : "partial",
          value: costSum,
        }
      : { state: "unavailable", value: null };

  return {
    passRate,
    observed,
    classified,
    passed,
    failed,
    costUSD,
    maxPassRate,
  };
}

/** 从实验快照读取真实模型名；缺失或未运行时返回 `—`。 */
export function resolveExperimentModel(
  experiment: Pick<OverviewExperiment, "model"> | undefined,
): string {
  if (!experiment) return "—";
  if (experiment.model.state === "available") {
    const value = experiment.model.value.trim();
    return value.length > 0 ? value : "—";
  }
  if (experiment.model.state === "mixed") {
    return "mixed";
  }
  return "—";
}

/** 毫秒时长格式化；未知（`null`）显示 `—`，不补 0。 */
export function formatDurationMs(ms: number | null): string {
  if (ms === null || !Number.isFinite(ms) || ms < 0) return "—";
  const hours = ms / 3_600_000;
  if (hours >= 1) {
    return `${hours.toFixed(1).replace(/\.0$/, "")} h`;
  }
  if (ms >= 60_000) {
    return `${Math.round(ms / 60_000)} min`;
  }
  return `${Math.round(ms / 1_000)} s`;
}

/** 构建时在可信进程内用公开 Inspection host 读取项目 Record；静态站只输出 HTML/CSS。 */
export async function loadMemoryBenchReport(projectRoot: string): Promise<MemoryBenchReportData> {
  return withInspectionQuery({ cwd: projectRoot }, async (query) => {
    const document = await query.inspect({ kind: "overview.get" });
    const locatorsByExperiment = new Map<string, Set<string>>();

    for (const cell of document.overview.cells) {
      if (!cell.experimentId.startsWith("compare/")) continue;
      let locators = locatorsByExperiment.get(cell.experimentId);
      if (!locators) {
        locators = new Set<string>();
        locatorsByExperiment.set(cell.experimentId, locators);
      }
      for (const member of cell.members) {
        if (member.publication.state === "published") {
          locators.add(member.publication.attemptLocator);
        }
      }
    }

    const compareTiming: Record<string, ExperimentTimingBreakdown> = {};

    for (const [experimentId, locators] of locatorsByExperiment) {
      const splits: AttemptTimingSplit[] = [];
      for (const locator of locators) {
        try {
          const activities: TimingActivityLike[] = [];
          let continuation: string | undefined;
          const seenContinuations = new Set<string>();
          let complete = true;

          while (true) {
            const response = await query.inspect({
              kind: "attempt.timing",
              locator,
              ...(continuation ? { continuation } : {}),
            });
            if (response.timing.state !== "complete") {
              complete = false;
              break;
            }
            activities.push(...response.timing.activities);
            if (!response.timing.hasMore || !response.timing.continuation) {
              break;
            }
            if (seenContinuations.has(response.timing.continuation)) {
              complete = false;
              break;
            }
            seenContinuations.add(response.timing.continuation);
            continuation = response.timing.continuation;
          }

          splits.push(
            complete
              ? splitAttemptTimingActivities({ state: "complete", activities })
              : { agentDurationMs: null, prepareDurationMs: null },
          );
        } catch {
          splits.push({ agentDurationMs: null, prepareDurationMs: null });
        }
      }
      compareTiming[experimentId] = aggregateExperimentTiming(splits);
    }

    return {
      generatedAt: new Date().toISOString(),
      cutoffIdentity: document.source.publicationCutoffIdentity,
      overview: document.overview,
      compareTiming,
    };
  });
}
