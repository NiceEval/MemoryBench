import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

import { buildEnvironmentNotesScript } from "./sandbox-agents-md.ts";

function runNotesCheck(withExistingAgentsMd: boolean): void {
  const dir = mkdtempSync(join(tmpdir(), "memorybench-env-notes-"));
  try {
    execFileSync("git", ["init", "-q"], { cwd: dir });
    execFileSync("git", ["config", "user.email", "test@example.com"], { cwd: dir });
    execFileSync("git", ["config", "user.name", "Test"], { cwd: dir });
    writeFileSync(join(dir, "README.md"), "starter\n");
    if (withExistingAgentsMd) {
      writeFileSync(join(dir, "AGENTS.md"), "# Existing Repo Guide\n\nKeep original instructions.\n");
    }
    execFileSync("git", ["add", "."], { cwd: dir });
    execFileSync("git", ["commit", "-q", "-m", "base"], { cwd: dir });

    const script = buildEnvironmentNotesScript([
      "Run tests with `npx kcd-scripts test --no-watch <path-to-file>`.",
      "Do not expand $HOME or `uname`.",
    ]);

    execFileSync("sh", ["-c", script], { cwd: dir });
    const first = readFileSync(join(dir, "AGENTS.md"), "utf8");
    execFileSync("sh", ["-c", script], { cwd: dir });
    const second = readFileSync(join(dir, "AGENTS.md"), "utf8");

    assert.equal(first, second, "environment notes script must be idempotent");
    assert.match(first, /## Environment notes/);
    assert.ok(first.includes("`npx kcd-scripts test --no-watch <path-to-file>`"));
    assert.ok(first.includes("$HOME"));
    assert.ok(first.includes("`uname`"));
    if (withExistingAgentsMd) {
      assert.ok(first.includes("# Existing Repo Guide"));
      assert.ok(first.includes("Keep original instructions."));
    }

    const status = execFileSync("git", ["status", "--porcelain"], { cwd: dir, encoding: "utf8" }).trim();
    const diff = execFileSync("git", ["diff"], { cwd: dir, encoding: "utf8" }).trim();
    assert.equal(status, "", "git status must stay clean");
    assert.equal(diff, "", "git diff must stay clean");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test("无原生 AGENTS.md 的仓库：写入 Environment notes、幂等且不污染 git status", () => {
  runNotesCheck(false);
});

test("已有 tracked AGENTS.md 的仓库（如 toggl-cli）：追加段落、保留原内容且不污染 git diff", () => {
  runNotesCheck(true);
});
