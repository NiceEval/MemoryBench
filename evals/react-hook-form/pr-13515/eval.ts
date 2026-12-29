import { defineEval } from "niceeval";
import { commandSucceeded } from "niceeval/expect";
import { prepareRepo } from "../fixture.ts";
import { loadText } from "niceeval/loaders";

// 隐藏判据在发现期读入,内容进入这条 Eval 的身份;agent 结束后才写进 Sandbox。
const hiddenDeepEqual = await loadText(new URL("tests/deepEqual.test.ts", import.meta.url));
const hiddenUseForm = await loadText(new URL("tests/useForm.test.tsx", import.meta.url));
const runTests = await loadText(new URL("tests/run-tests.sh", import.meta.url));

// 挖自真实合入 PR react-hook-form/react-hook-form#13515(不让被测 agent 看到 PR 号/commit/URL):
// deepEqual() 的循环引用防护把「已访问过的对象」全塞进一个共享 WeakSet,只要本次比较里任何一侧
// 曾经在别处出现过,就直接判 true——导致两个只是复用了同一个对象引用(并非真正循环)的结构被
// 误判为相等。真实修复把 visited 从单个 WeakSet 换成 WeakMap<object, WeakSet<object>>,只有
// 「这一对」对象曾经被彼此比较过才短路为 true,真正的循环引用防护(避免爆栈)不受影响。
// 隐藏测试见 fixtures,两个文件合起来才能验证修复:deepEqual.test.ts 里已有一个循环引用用例,
// 一个「只删掉 visited 防护」的作弊修复能让新增的复用引用断言通过,但会在那个循环引用用例上
// 爆栈——所以 run-tests.sh 对 deepEqual.test.ts 是整份跑,不按 test name 抠。

const BASE_COMMIT = "1e00a1b18643d6de6cd9a92bcb05b996ac163455";

export default defineEval({
  description:
    "react-hook-form pr-13515: deepEqual's circular-reference guard makes equality \"sticky\" across unrelated " +
    "reused object references instead of only guarding genuine cycles (real react-hook-form issue)",
  diff: { ignore: ["coverage", "node_modules", ".niceeval-clone"] },
  sandbox: prepareRepo(BASE_COMMIT),
  async test(t) {
    await t
      .send(
        "Your working directory is a checkout of the real react-hook-form repository at the commit where the bug " +
          "below reproduces. Find and fix the bug in the library source.\n\n" +
          "Bug: `deepEqual` can incorrectly return `true` when comparing non-equal non-circular structures if one " +
          "side reuses the same nested object reference in more than one place. For example, given " +
          "`shared = { value: 1 }`: `deepEqual({ first: shared, second: shared }, { first: { value: 1 }, " +
          "second: { value: 2 } })` returns `true` instead of `false` (likewise when the arguments are reversed, " +
          "or for arrays like `deepEqual([shared, shared], [{ value: 1 }, { value: 9 }])`). In real forms, when " +
          "`useForm` re-renders with external `values` that reuse a nested object reference across fields, form " +
          "change detection can treat differing fields as unchanged and leave stale values rendered.\n\n" +
          "Expected behavior: (1) genuinely circular / self-referential object graphs must still compare " +
          "correctly without infinite recursion or stack overflow, and (2) reusing the same object reference " +
          "multiple times in a structure must compare each occurrence accurately against its counterpart on the " +
          "other side (returning `false` when values differ and `true` when they match).",
      );

    // 真实仓库路径:覆盖掉 agent 可能留下的任何版本,判分对齐上游隐藏测试。
    await t.sandbox.writeText("src/__tests__/utils/deepEqual.test.ts", hiddenDeepEqual);
    await t.sandbox.writeText("src/__tests__/useForm.test.tsx", hiddenUseForm);
    await t.sandbox.writeText("tests/run-tests.sh", runTests);

    t.check(await t.sandbox.runCommand("bash", ["tests/run-tests.sh"]), commandSucceeded());
  },
});
