import { defineEval } from "niceeval";
import { commandSucceeded } from "niceeval/expect";
import { prepareRepo } from "../fixture.ts";
import { loadText } from "niceeval/loaders";

// 隐藏判据在发现期读入,内容进入这条 Eval 的身份;agent 结束后才写进 Sandbox。
const hiddenTooltipCloseAndDelayBehavior = await loadText(new URL("tests/tooltip-close-and-delay-behavior.spec.js", import.meta.url));
const runTests = await loadText(new URL("tests/run-tests.sh", import.meta.url));

// real fix: react-tooltip PR #1271 (merge 013931f2c362d8971e578f41a3b7c739ea74b520),
// which lands on top of BASE_COMMIT (its first parent, == baseRefOid here). Bug 1: the
// delegated mouseout/focusout close listeners only look at whether the event target is
// inside whatever anchor is currently marked "active", instead of resolving which
// anchor the event's own target actually belongs to, so anchor detection during
// hover/focus transitions between related anchor elements is unreliable. Bug 2: the
// delayed-show callback checks "is the tooltip already rendered, so skip the delay"
// against a value captured in its memoized closure instead of a ref read at call time,
// so that check can be stale by the time a deferred delayShow timer actually fires.
const BASE_COMMIT = "f93a090aa10101f6cf7490ae8f4db1e7f39f7b47";

export default defineEval({
  description:
    "react-tooltip pr-1271: fix inaccurate anchor detection during hover/focus transitions and stale-state " +
    "delayShow timing (real react-tooltip issue)",
  // 纯 Node 仓库,不用 Dockerfile/apt;install+单文件 jest 本地实测数秒,默认 600s 够用。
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
          "Bug: when multiple anchor elements share the same `data-tooltip-id` and a show delay (`delayShow` / " +
          "`data-tooltip-delay-show`) is configured, transitioning pointer/focus between those anchors behaves " +
          "unreliably:\n\n" +
          "1. Moving quickly from Anchor A to Anchor B before `delayShow` elapses and then moving away from " +
          "Anchor B before the delay fires can still leave the tooltip visible/stuck instead of keeping it " +
          "hidden.\n\n" +
          "2. Moving from Anchor A to Anchor B before the initial `delayShow` fires — or while the tooltip is " +
          "already visible on Anchor A (including when a closing opacity transition completes before the " +
          "deferred delay expires) — can fail to switch the displayed tooltip content (`data-tooltip-content` / " +
          "`activeAnchor`) cleanly to Anchor B once the delay completes, or switch prematurely during the " +
          "delay.\n\n" +
          "Expected behavior: with multiple anchors sharing one tooltip id and `delayShow` set, (a) during the " +
          "delay period an already-visible tooltip keeps showing Anchor A and switches to Anchor B after " +
          "`delayShow` completes (even if a closing transition finishes mid-delay), (b) quickly moving A → B " +
          "before the initial delay fires shows Anchor B's content after the delay, and (c) moving A → B → away " +
          "before the delay fires cancels the pending show so the tooltip does not appear.",
      );

    await t.sandbox.writeText("src/test/tooltip-close-and-delay-behavior.spec.js", hiddenTooltipCloseAndDelayBehavior);
    await t.sandbox.writeText("tests/run-tests.sh", runTests);

    t.check(await t.sandbox.runCommand("bash", ["tests/run-tests.sh"]), commandSucceeded());
  },
});
