import { changeFrequency, shell, type SandboxAction } from "niceeval/sandbox";

const HEREDOC_DELIMITER = "__MEMORYBENCH_ENV_NOTES__";
const MARKER = "<!-- memorybench:environment-notes -->";

export interface SandboxEnvironmentNotesOptions {
  readonly id: string;
  readonly notes: readonly [string, ...string[]];
  readonly revision?: string;
}

/**
 * 将仓库级运行/测试环境约定在 Sandbox `.before()` 阶段写入工作区 `AGENTS.md`，
 * 而不是塞进每道题的 `t.send()` prompt 中。
 *
 * - 若仓库本身已有 `AGENTS.md`（如 toggl-cli），只追加 `## Environment notes` 段落，保留原内容；
 * - 对已追踪的 `AGENTS.md` 执行 `git update-index --assume-unchanged`，对未追踪的写入 `.git/info/exclude`，
 *   避免污染被测仓库内的 `git status` / `git diff`；
 * - 该步骤在 `t.send()` 之前完成，不计入 NiceEval 的 Agent diff。
 */
export function buildEnvironmentNotesScript(notes: readonly [string, ...string[]]): string {
  const lines = [
    MARKER,
    "## Environment notes",
    "",
    ...notes.map((note) => `- ${note}`),
  ];
  const body = lines.join("\n");
  if (body.includes(HEREDOC_DELIMITER)) {
    throw new Error(`Environment notes must not contain delimiter ${HEREDOC_DELIMITER}`);
  }

  return [
    "set -eu",
    `marker=${JSON.stringify(MARKER)}`,
    'if [ ! -f AGENTS.md ] || ! grep -Fq "$marker" AGENTS.md; then',
    "  if [ -s AGENTS.md ]; then",
    "    printf '\\n\\n' >> AGENTS.md",
    "  fi",
    `  cat >> AGENTS.md <<'${HEREDOC_DELIMITER}'`,
    body,
    HEREDOC_DELIMITER,
    "fi",
    "if [ -d .git ]; then",
    "  if git ls-files --error-unmatch AGENTS.md >/dev/null 2>&1; then",
    "    git update-index --assume-unchanged AGENTS.md",
    "  else",
    "    mkdir -p .git/info",
    "    grep -Fxq 'AGENTS.md' .git/info/exclude 2>/dev/null || printf '%s\\n' 'AGENTS.md' >> .git/info/exclude",
    "  fi",
    "fi",
  ].join("\n");
}

export function sandboxEnvironmentNotes(options: SandboxEnvironmentNotesOptions): SandboxAction {
  const id = options.id.trim();
  if (!/^[a-zA-Z0-9._-]+$/.test(id)) {
    throw new TypeError("sandboxEnvironmentNotes id must be a stable identifier");
  }
  const revision = options.revision?.trim() || "1";

  return shell({
    id: `memorybench.env-notes.${id}`,
    command: buildEnvironmentNotesScript(options.notes),
    changeFrequency: changeFrequency.frequent,
    cache: { fingerprint: { id, revision, notes: [...options.notes] } },
  });
}
