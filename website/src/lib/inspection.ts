import { withInspectionQuery } from "niceeval/inspection/host";
import type { InspectionSuccessDocumentFor } from "niceeval/inspection";

export interface MemoryBenchReportData {
  readonly generatedAt: string;
  readonly cutoffIdentity: string;
  readonly overview: InspectionSuccessDocumentFor<"overview.get">["overview"];
}

/** 构建时在可信进程内用公开 Inspection host 读取项目 Record；静态站只输出 HTML/CSS。 */
export async function loadMemoryBenchReport(projectRoot: string): Promise<MemoryBenchReportData> {
  const document = await withInspectionQuery({ cwd: projectRoot }, (query) =>
    query.inspect({ kind: "overview.get" }),
  );
  return {
    generatedAt: new Date().toISOString(),
    cutoffIdentity: document.source.publicationCutoffIdentity,
    overview: document.overview,
  };
}
