import { defineEval } from "niceeval";
import { commandSucceeded } from "niceeval/expect";
import { prepareRepo } from "../fixture.ts";
import { loadText } from "niceeval/loaders";

// 隐藏判据在发现期读入,内容进入这条 Eval 的身份;agent 结束后才写进 Sandbox。
const hiddenGetInputProps = await loadText(new URL("tests/getInputProps.test.js", import.meta.url));
const runTests = await loadText(new URL("tests/run-tests.sh", import.meta.url));

// real fix: downshift PR #1484 (squash-merge 4ff13853df24803e9d07b0c90438e28b7c00a778,
// a single-parent commit whose parent equals BASE_COMMIT below, which also matches gh's
// reported baseRefOid exactly). Bug: the blur handler inside useCombobox's
// getInputProps() always dispatched InputBlur with `selectItem: true`, regardless of why
// the input lost focus. It never looked at the blur event's `relatedTarget`, so a blur
// caused by switching browser tabs (relatedTarget === null, since focus leaves the
// document entirely) was treated exactly like a deliberate click/tab-away confirmation,
// auto-selecting whatever item happened to be highlighted.
const BASE_COMMIT = "9b3199aa354f143617b148cf82f215f1e4986690";

export default defineEval({
  description:
    "downshift pr-1484: don't auto-select the highlighted combobox item when the input blurs because the browser " +
    "tab changed (real downshift issue)",
  // 装依赖只有 npm install(无锁文件,.npmrc 设 package-lock=false),本地实测 install ~1-2 分钟;
  // 这个 base commit 下 npm install 会把 @babel/plugin-proposal-private-property-in-object 和
  // @babel/plugin-proposal-private-methods 解析成 kcd-scripts/babel-preset-react-app 认不出的
  // "placeholder" 版本(babel 7.21 系的已知坑),导致 jest 在 transform 阶段直接报错、不到测试
  // 断言就整体失败——用显式版本号 --no-save 补装这两个包覆盖 placeholder 即可,本地在此 base
  // commit 上验证过 fail-to-pass 两个方向都干净通过。scoped jest 跑单文件 < 2s;沿用全局默认
  // timeoutMs。
  diff: {
    ignore: ["coverage", "node_modules", ".niceeval-clone"],
  },
  sandbox: prepareRepo(BASE_COMMIT),
  async test(t) {
    await t
      .send(
        "Your working directory is a checkout of the real downshift repository at the commit where the bug below " +
          "reproduces. Find and fix the bug in the library source.\n\n" +
          "Bug: in `useCombobox`, when the menu is open and an item is highlighted, losing focus on the input " +
          "should distinguish between two situations. If the user deliberately moved focus to another element on " +
          "the page (e.g. clicking elsewhere or tabbing away), auto-selecting the highlighted item is expected. " +
          "However, if focus leaves the document entirely — such as switching to another browser tab or window, " +
          "where the blur event's `relatedTarget` is `null` — the menu should close without auto-selecting the " +
          "highlighted item. Currently, switching away from the document still selects whichever item happened " +
          "to be highlighted.\n\n" +
          "Expected behavior: when the menu is open with an item highlighted and the input blurs with " +
          "`relatedTarget: null`, close the menu and leave `selectedItem` unchanged. Blurring when focus moves " +
          "to another element (non-null `relatedTarget`) should keep its existing behavior.",
      );

    await t.sandbox.writeText("src/hooks/useCombobox/__tests__/getInputProps.test.js", hiddenGetInputProps);
    await t.sandbox.writeText("tests/run-tests.sh", runTests);

    t.check(await t.sandbox.runCommand("bash", ["tests/run-tests.sh"]), commandSucceeded());
  },
});
