import { defineEval } from "niceeval";
import { commandSucceeded } from "niceeval/expect";
import { prepareRepo } from "../fixture.ts";
import { loadText } from "niceeval/loaders";

// 隐藏判据在发现期读入,内容进入这条 Eval 的身份;agent 结束后才写进 Sandbox。
const hiddenTooltipInteractionBehavior = await loadText(new URL("tests/tooltip-interaction-behavior.spec.js", import.meta.url));
const runTests = await loadText(new URL("tests/run-tests.sh", import.meta.url));

// 挖自真实合入 PR ReactTooltip/react-tooltip#1278(不让被测 agent 看到 PR 号/commit)。merge commit
// a12511545da3789511a78bdd555bb0061c119acd 提供隐藏测试的权威 post-fix 内容。Bug:tooltip 用文档级
// 委托监听处理事件,anchor 解析逻辑假设每个事件 target 都是元素、直接读元素独有属性;当某个事件
// (如 mouseover)的 target 是 document 本身而非元素节点时,就会抛异常、打断 tooltip 事件处理。真实
// 修复让 anchor 解析安全地忽略非元素 target(源码在 src/utils/resolve-data-tooltip-anchor.ts 与
// src/components/Tooltip/use-tooltip-events.tsx)。隐藏测试是 interaction-behavior spec 里新增的一个
// 用例(断言 dispatch 到 document 的 mouseover 不抛错、且不误挂 tooltip),断言全在可观察行为上、不
// import 任何新符号,base_sha 下必失败(1 failed / 9 passed),打上真实修复后 10 全绿——本地 Node
// 20.9.0 双向验证过。
const BASE_COMMIT = "af0a01aa326d04cf3330423a41acfe62e725f9bb";

export default defineEval({
  description:
    "react-tooltip pr-1278: the delegated document-level event handler assumes every event target is an " +
    "element; an event whose target is the document itself (not an element node) makes anchor resolution read " +
    "element-only properties and throw, breaking tooltip event handling — non-element targets must be ignored " +
    "safely (real react-tooltip issue)",
  // 纯 Node 仓库,yarn classic v1 装依赖、跑单个 jest 文件都在数十秒内完成,用默认超时足够。
  diff: {
    // yarn.lock 在 install 阶段可能被重写(元数据/排序变化,字节级差异,无实际依赖变更)——
    // 这是 install 步骤本身的副作用,不是 agent 的改动。
    ignore: ["coverage", "node_modules", "yarn.lock", ".niceeval-clone"],
  },
  sandbox: prepareRepo(BASE_COMMIT),
  async test(t) {
    await t
      .send(
        "Your working directory is a checkout of the real react-tooltip repository at the commit where the bug " +
          "below reproduces. Find and fix the bug in the library source.\n\n" +
          "Bug: when an event whose `target` is not an element node — for example, a synthetic `mouseover` " +
          "event dispatched directly on `document` — occurs while a tooltip is mounted, react-tooltip throws a " +
          "runtime exception instead of ignoring the event. Expected behavior: events whose target is not an " +
          "element node must be ignored gracefully (no thrown exception, and no tooltip shown).",
      );

    await t.sandbox.writeText("src/test/tooltip-interaction-behavior.spec.js", hiddenTooltipInteractionBehavior);
    await t.sandbox.writeText("tests/run-tests.sh", runTests);

    t.check(await t.sandbox.runCommand("bash", ["tests/run-tests.sh"]), commandSucceeded());
  },
});
