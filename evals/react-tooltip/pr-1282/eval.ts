import { defineEval } from "niceeval";
import { commandSucceeded } from "niceeval/expect";
import { prepareRepo } from "../fixture.ts";
import { loadText } from "niceeval/loaders";

// 隐藏判据在发现期读入,内容进入这条 Eval 的身份;agent 结束后才写进 Sandbox。
const hiddenTooltipAnchorSelection = await loadText(new URL("tests/tooltip-anchor-selection.spec.js", import.meta.url));
const runTests = await loadText(new URL("tests/run-tests.sh", import.meta.url));

// real fix: react-tooltip PR #1282 (merge 5bc1fe6ad7a42defa1a5ae05b953641f5b2dc227),
// which lands on top of BASE_COMMIT (its first parent, == baseRefOid here). Bug: the
// global delegated-event listener setup never attached a `touchstart` handler for the
// hover-style open events (mouseenter/mouseover/focus), so touch taps on an anchor
// never opened the tooltip on touch-only devices; separately, the scroll/resize
// global-close handler cleared the tooltip's visible state but didn't clear the
// pending show-delay timer, so a show that was already in flight when scroll/resize
// fired could still land afterwards and make the tooltip reappear.
const BASE_COMMIT = "1099ad1a619ef12ca872ab755372af29928e1848";

export default defineEval({
  description:
    "react-tooltip pr-1282: support touch-based tooltip opening and stop a pending show from reopening a " +
    "tooltip closed by scroll/resize (real react-tooltip issue)",
  // 纯 Node 仓库,不用 Dockerfile/apt;install+单文件 jest 本地实测数十秒,默认 600s 够用。
  // yarn.lock 在本仓库现状下本来就跟 package.json 的 caret range 对不上(--frozen-lockfile
  // 直接报错),任何一次 `yarn install`(不管 agent 有没有改代码)都会把它重写成实际解析到
  // 的版本——这是安装期噪音,不是 agent 的改动,故忽略。
  diff: {
    ignore: ["coverage", "node_modules", "yarn.lock", ".niceeval-clone"],
  },
  sandbox: prepareRepo(BASE_COMMIT),
  async test(t) {
    await t
      .send(
        "Your working directory is a checkout of the real react-tooltip repository at the commit where the bugs " +
          "below reproduce. Find and fix the bugs in the library source.\n\n" +
          "Bug 1 (touch devices): on touch-only devices, tapping an anchor (`touchstart`) fails to open a " +
          "hover-triggered tooltip — and after a tooltip is closed by a global close event such as `scroll`, " +
          "tapping the anchor again must cleanly reopen it without getting stuck in a closing state.\n\n" +
          "Bug 2 (reappearing after scroll/resize close): when a tooltip is configured with `globalCloseEvents` " +
          "for `scroll` or `resize` and a show is currently pending (e.g. due to a show delay), firing scroll " +
          "or resize closes the tooltip, yet the already-pending show can still complete afterward and cause " +
          "the tooltip to reappear. Expected: once scroll or resize closes a tooltip, any in-flight show must " +
          "not reopen it.",
      );

    await t.sandbox.writeText("src/test/tooltip-anchor-selection.spec.js", hiddenTooltipAnchorSelection);
    await t.sandbox.writeText("tests/run-tests.sh", runTests);

    t.check(await t.sandbox.runCommand("bash", ["tests/run-tests.sh"]), commandSucceeded());
  },
});
