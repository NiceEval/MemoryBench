import { defineEval } from "niceeval";
import { commandSucceeded } from "niceeval/expect";
import { prepareRepo } from "../fixture.ts";
import { loadText } from "niceeval/loaders";

// 隐藏判据在发现期读入,内容进入这条 Eval 的身份;agent 结束后才写进 Sandbox。
const hiddenGetSelectedItemProps = await loadText(new URL("tests/getSelectedItemProps.test.js", import.meta.url));
const hiddenProps = await loadText(new URL("tests/props.test.js", import.meta.url));
const runTests = await loadText(new URL("tests/run-tests.sh", import.meta.url));

// real fix: downshift-js/downshift, commit d1a7f67977e207a1f489af964c707a73e0763dc1
// ("fix(useMultipleSelection): prevent adding items on Backspace/Delete without
// activeIndex (#1458)"), which lands on top of BASE_COMMIT (its first parent — this
// was a squash merge, so the merge commit itself has exactly one parent). Bug: the
// useMultipleSelection reducer handled SelectedItemKeyDownBackspace/Delete without
// checking whether an item was actually focused (activeIndex >= 0), so Backspace/
// Delete on a non-focused selected item could still remove/duplicate items.
const BASE_COMMIT = "d822530f6b3eebe34c3dc8249353b61dd237d78b";

export default defineEval({
  description:
    "downshift pr-1458: only react to Backspace/Delete on a selected item when that item is actually focused (real downshift issue)",
  // 装依赖只有 npm install(该仓库 .npmrc 关了 lockfile),本地实测 CYPRESS_INSTALL_BINARY=0
  // 跳过 cypress 二进制下载后 install ~25s;两条 babel devDependency 补丁各几秒;scoped jest
  // 跑两个文件 < 2s。沿用全局默认 timeoutMs。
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
          "Bug: in `useMultipleSelection`, pressing Backspace or Delete on a selected-item chip is supposed to " +
          "remove that item only when a selected item is currently active/focused (i.e., `activeIndex` is not " +
          "`-1`). Currently, dispatching a Backspace or Delete keydown on a selected-item chip when no selected " +
          "item is active/focused still mutates the `selectedItems` list (removing or corrupting items). " +
          "Expected behavior: when no selected item is currently active/focused, Backspace and Delete keydowns " +
          "on selected items should be a no-op and leave `selectedItems` unchanged.",
      );

    await t.sandbox.writeText("src/hooks/useMultipleSelection/__tests__/getSelectedItemProps.test.js", hiddenGetSelectedItemProps);
    await t.sandbox.writeText("src/hooks/useMultipleSelection/__tests__/props.test.js", hiddenProps);
    await t.sandbox.writeText("tests/run-tests.sh", runTests);

    t.check(await t.sandbox.runCommand("bash", ["tests/run-tests.sh"]), commandSucceeded());
  },
});
