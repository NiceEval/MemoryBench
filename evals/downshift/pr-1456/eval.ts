import { defineEval } from "niceeval";
import { commandSucceeded } from "niceeval/expect";
import { prepareRepo } from "../fixture.ts";
import { loadText } from "niceeval/loaders";

// 隐藏判据在发现期读入,内容进入这条 Eval 的身份;agent 结束后才写进 Sandbox。
const hiddenGetToggleButtonProps = await loadText(new URL("tests/getToggleButtonProps.test.js", import.meta.url));
const runTests = await loadText(new URL("tests/run-tests.sh", import.meta.url));

// real fix: downshift-js/downshift, commit d822530f6b3eebe34c3dc8249353b61dd237d78b
// ("feat(useSelect): improve highlight by character keys algorithm (#1456)"), which
// lands on top of BASE_COMMIT (its first parent — this was a squash merge, so the
// merge commit itself has exactly one parent, and that parent matches the PR's
// baseRefOid). Bug: useSelect's character-key type-ahead search treated the Space
// key inconsistently (it dispatched a dedicated "toggle button space" action instead
// of feeding into the character-search buffer like every other printable key,
// *unless* a search was already in progress), and the offset search in
// getItemIndexByCharacterKey always started scanning one position past the
// currently highlighted item — even when a query was already 2+ characters long and
// the currently highlighted item might still be a valid match for the next
// character typed — so repeating/continuing a rapid-succession character search
// could skip over an item that still matched or restart from the wrong index.
const BASE_COMMIT = "99bd9d936b46620d0e8f27dd3a35ca15149ec7b5";

export default defineEval({
  description:
    "downshift pr-1456: fix character-key type-ahead search to treat Space as a normal search character and to correctly advance through repeated-key matches (real downshift issue)",
  // 装依赖只有 npm install(该仓库 .npmrc 关了 lockfile),本地实测(Node 20.9.0,与沙箱一致)
  // CYPRESS_INSTALL_BINARY=0 跳过 cypress 二进制下载后 install ~1min;两条 babel
  // devDependency 补丁在同一条 install 命令里几秒内完成;scoped jest 跑单文件 < 2s。
  // 沿用全局默认 timeoutMs。
  diff: {
    ignore: ["coverage", "node_modules", ".niceeval-clone"],
  },
  sandbox: prepareRepo(BASE_COMMIT),
  async test(t) {
    await t
      .send(
        "Your working directory is a checkout of the real downshift repository (the accessible dropdown/combobox " +
          "primitive library) at the commit where the bug below reproduces. Find and fix the bug in the library " +
          "source.\n\n" +
          "Bug: the `useSelect` hook supports character-key type-ahead search on its toggle button — the user " +
          "types printable characters and the currently highlighted item jumps to the matching item whose label " +
          "starts with the characters typed so far (characters typed in quick succession accumulate into a single " +
          "search query; if the user pauses, the next character starts a brand-new query). This has two bugs:\n\n" +
          "1. Typing a Space (`' '`) while in the middle of a multi-character search query does not extend the " +
          "search query like other printable characters. For example, given items like `['1 2 3', '4 3 2', " +
          "'2 1 3', '1 2 4']`, typing `'1'`, `' '`, `'2'`, `' '`, `'4'` in rapid succession fails to match " +
          "`'1 2 4'` (and instead triggers non-search Space behavior mid-query) rather than treating Space as " +
          "part of the active type-ahead query.\n\n" +
          "2. Continuing a multi-character query in rapid succession can skip over a still-matching highlighted " +
          "item or land on the wrong item. For example, if a multi-character query is already in progress and " +
          "the currently highlighted item still matches the newly typed character (such as typing `'1 2 3'` or " +
          "advancing `'m'` → `'e'` → `'n'` when `'Mendelevium'` was initially highlighted and `'Meitnerium'` " +
          "also starts with `'me'`), highlight progression should reliably keep matching items in order for " +
          "multi-character queries while still advancing to the next matching item on the first character of a " +
          "new query.",
      );

    await t.sandbox.writeText("src/hooks/useSelect/__tests__/getToggleButtonProps.test.js", hiddenGetToggleButtonProps);
    await t.sandbox.writeText("tests/run-tests.sh", runTests);

    t.check(await t.sandbox.runCommand("bash", ["tests/run-tests.sh"]), commandSucceeded());
  },
});
