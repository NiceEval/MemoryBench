import { defineEval } from "niceeval";
import { commandSucceeded } from "niceeval/expect";
import { prepareRepo } from "../fixture.ts";
import { loadText } from "niceeval/loaders";

// 隐藏判据在发现期读入,内容进入这条 Eval 的身份;agent 结束后才写进 Sandbox。
const hiddenProps = await loadText(new URL("tests/useCombobox/props.test.js", import.meta.url));
const hiddenProps2 = await loadText(new URL("tests/useSelect/props.test.js", import.meta.url));
const runTests = await loadText(new URL("tests/run-tests.sh", import.meta.url));

// real fix: downshift PR #1587 (merge 87a8137e6c69d4d0086bd2a2b333367762ce477a),
// which lands on top of BASE_COMMIT (its first parent). Bug: getHighlightedIndexOnOpen()
// in src/hooks/utils.js picks initialHighlightedIndex / defaultHighlightedIndex without
// ever checking isItemDisabled(), so opening useCombobox/useSelect can initially highlight
// a disabled item.
const BASE_COMMIT = "57981b297cfab75e0b11c8685195ad17cbf928d5";

export default defineEval({
  description:
    "downshift pr-1587: skip disabled items when computing the initial highlighted index on menu open (real downshift issue)",
  // 装依赖是 npm install(需 --legacy-peer-deps,root devDependency react-native 与 react
  // 版本冲突,和 Node 版本无关;CYPRESS_INSTALL_BINARY=0 跳过 cypress postinstall 冷下载,
  // 与 scoped jest 跑测试无关),本地实测 install ~2 分钟,scoped jest 跑两个文件 < 3s;
  // 沿用全局默认 timeoutMs。
  diff: {
    ignore: ["coverage", "node_modules", ".niceeval-clone"],
  },
  sandbox: prepareRepo(BASE_COMMIT),
  async test(t) {
    await t
      .send(
        "Your working directory is a checkout of the real downshift repository at the commit where the bug below " +
          "reproduces. Find and fix the bug in the library source.\n\n" +
          "Bug: downshift's `useCombobox` and `useSelect` hooks accept an `isItemDisabled(item, index)` prop to " +
          "mark items as disabled, as well as `initialHighlightedIndex` and `defaultHighlightedIndex` props to " +
          "control which item is highlighted when the menu opens. Currently, if `initialHighlightedIndex` or " +
          "`defaultHighlightedIndex` points to an item marked disabled by `isItemDisabled`, opening the menu " +
          "still highlights that disabled item.\n\n" +
          "Expected behavior: opening the menu should never initially highlight a disabled item. If " +
          "`initialHighlightedIndex` points at a disabled item, it should be skipped (falling through to " +
          "`defaultHighlightedIndex` if that item is enabled, or to the existing fallback behavior). Likewise, " +
          "if `defaultHighlightedIndex` points at a disabled item, it must not be highlighted on open.",
      );

    await t.sandbox.writeText("src/hooks/useCombobox/__tests__/props.test.js", hiddenProps);
    await t.sandbox.writeText("src/hooks/useSelect/__tests__/props.test.js", hiddenProps2);
    await t.sandbox.writeText("tests/run-tests.sh", runTests);

    t.check(await t.sandbox.runCommand("bash", ["tests/run-tests.sh"]), commandSucceeded());
  },
});
