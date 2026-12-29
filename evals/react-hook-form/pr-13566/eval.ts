import { defineEval } from "niceeval";
import { commandSucceeded } from "niceeval/expect";
import { prepareRepo } from "../fixture.ts";
import { loadText } from "niceeval/loaders";

// 隐藏判据在发现期读入,内容进入这条 Eval 的身份;agent 结束后才写进 Sandbox。
const hiddenFlatten = await loadText(new URL("tests/flatten.test.ts", import.meta.url));
const runTests = await loadText(new URL("tests/run-tests.sh", import.meta.url));

// real fix: react-hook-form PR #13566 (merge f89388f5f60b8a8222a42b340f49b38e77d9ed26),
// which lands on top of BASE_COMMIT (its first parent). Bug: flatten() recurses into
// any non-null object-typed field value, including Date instances, instead of keeping
// Date as a single leaf value.
const BASE_COMMIT = "46381fa8fe690fc16d17afde8a43738a55b2c6e6";

export default defineEval({
  description:
    "react-hook-form pr-13566: preserve Date values as leaf nodes in the flatten() utility (real react-hook-form issue)",
  // 装依赖只有 pnpm install,本地实测全程 < 1 分钟,scoped jest 跑单文件 < 2s;沿用全局默认 timeoutMs。
  diff: {
    ignore: ["coverage", "node_modules", ".niceeval-clone"],
  },
  sandbox: prepareRepo(BASE_COMMIT),
  async test(t) {
    await t
      .send(
        "Your working directory is a checkout of the real react-hook-form repository at the commit where the bug " +
          "below reproduces. Find and fix the bug in the library source.\n\n" +
          "Bug: the `flatten` utility (which converts nested form values into a flat map of dot-separated paths " +
          "to leaf values) silently drops fields whose values are `Date` instances instead of keeping them as " +
          "leaf values. For example, `flatten({ name: 'Alice', createdAt: new Date('2024-01-01'), age: 30 })` " +
          "should return an object whose `createdAt` key holds that same `Date`, but `createdAt` is missing " +
          "from the output. The same happens for nested `Date` fields: `flatten({ range: { start, end }, " +
          "label: 'year' })` should include `range.start` and `range.end` holding those `Date` instances.",
      );

    await t.sandbox.writeText("src/__tests__/utils/flatten.test.ts", hiddenFlatten);
    await t.sandbox.writeText("tests/run-tests.sh", runTests);

    t.check(await t.sandbox.runCommand("bash", ["tests/run-tests.sh"]), commandSucceeded());
  },
});
