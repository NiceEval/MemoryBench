import { defineEval } from "niceeval";
import { commandSucceeded } from "niceeval/expect";
import { prepareRepo } from "../fixture.ts";
import { loadText } from "niceeval/loaders";

// 隐藏判据在发现期读入,内容进入这条 Eval 的身份;agent 结束后才写进 Sandbox。
const hiddenFormState = await loadText(new URL("tests/formState.test.tsx", import.meta.url));
const runTests = await loadText(new URL("tests/run-tests.sh", import.meta.url));

// 挖自真实合入 PR react-hook-form/react-hook-form#13599(不让被测 agent 看到 PR 号/commit/URL):
// 内部 _setValid() 是 fire-and-forget(9 处调用点都不 await),对乱序完成毫无防护——如果一次更早
// 发起的校验(等待 resolver 或字段自己的 async validate)在一次更晚发起的校验already resolve 之后
// 才 resolve,前者仍会把自己现在已经过期的 isValid/isValidating 结果提交上去,悄悄覆盖掉后者刚提交
// 的正确结果。真实修复给每次 _setValid() 调用发一个单调递增的 call id,提交前检查自己是不是仍是
// 最新一次调用,只改了 src/logic/createFormControl.ts 几行。隐藏测试见 fixtures(两个用例:一个测
// isValid 的整表校验,一个测 resolver 表单下 isValidating 的同款竞态)。

const BASE_COMMIT = "521adfcbd7e6c99e0253af574006c6e26077887b";

export default defineEval({
  description:
    "react-hook-form pr-13599: stale out-of-order _setValid() calls can overwrite a newer, correct isValid/isValidating result (real react-hook-form issue)",
  diff: { ignore: ["coverage", "node_modules", ".niceeval-clone"] },
  sandbox: prepareRepo(BASE_COMMIT),
  async test(t) {
    await t
      .send(
        "Your working directory is a checkout of the real react-hook-form repository at the commit where the bug below " +
          "reproduces. Find and fix the bug in the library source.\n\n" +
          "Bug: when multiple asynchronous whole-form validity checks overlap and resolve out of order, stale " +
          "validation passes can overwrite `formState.isValid` and `formState.isValidating`:\n\n" +
          "1. `isValid`: if a field with an async `validate` function is still pending validation when a newer " +
          "whole-form validity check starts (for example after editing another field) and resolves first as " +
          "valid, the earlier pending validation resolving later can still commit its now-stale result and flip " +
          "`formState.isValid` back to `false`.\n\n" +
          "2. `isValidating` with a `resolver`: if a second resolver validation pass starts (for example via " +
          "`resetField`) while an earlier mount-time resolver pass is still pending, when the earlier pass " +
          "resolves first it flips `formState.isValidating` back to `false` even though the newer validation " +
          "pass is still in flight.\n\n" +
          "Expected behavior: an earlier, superseded validation pass must not overwrite `isValid` with stale " +
          "results or clear `isValidating` while a newer validation pass is still pending.",
      );

    // 真实仓库路径:覆盖掉 agent 可能留下的任何版本,判分对齐上游隐藏测试。
    await t.sandbox.writeText("src/__tests__/useForm/formState.test.tsx", hiddenFormState);
    await t.sandbox.writeText("tests/run-tests.sh", runTests);

    t.check(await t.sandbox.runCommand("bash", ["tests/run-tests.sh"]), commandSucceeded());
  },
});
