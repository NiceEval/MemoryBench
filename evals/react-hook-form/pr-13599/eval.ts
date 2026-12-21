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
          "Bug: react-hook-form recomputes the form's overall `isValid` (and, for resolver-based forms, " +
          "`isValidating`) through an internal routine that is triggered fire-and-forget from many places (mount, " +
          "`setValue`, `unregister`, `trigger`, `resetField`, disabled-state changes, etc.) and is never awaited by " +
          "whatever triggered it. There is no guard against out-of-order completion: if an earlier one of these " +
          "validity checks is still waiting on async validation (either a resolver or a field's own `validate` " +
          "function) when a later one starts and finishes first, the earlier check can still commit its result " +
          "afterward — even though it's now stale — silently overwriting the correct, current `isValid`/`isValidating` " +
          "value that the later check already committed. For example: a field with an async `validate` function is " +
          "still pending when an unrelated form change (editing an adjacent field with no validation rules of its " +
          "own) re-triggers a whole-form validity check; that second, later check resolves first and correctly " +
          "reports the form valid, but when the first (now-stale) check's `validate` eventually resolves, its " +
          "result still gets committed and can flip `isValid` back to an incorrect value even though nothing " +
          "meaningful has changed since the newer, correct result landed. The same kind of staleness problem " +
          "separately affects `isValidating` for forms configured with a `resolver`: an internal helper " +
          "unconditionally clears the in-flight validating state and reports `isValidating: false` whenever a " +
          "resolver-driven validity check completes, with no check for whether a newer validity check (started " +
          "after this one) is still actually in flight — so a superseded resolver pass finishing late can wrongly " +
          "report validation as finished while a newer pass is still genuinely running.\n\n" +
          "Fix the library source so a validity check that has been superseded by a newer one (of either kind " +
          "above) does not commit its now-stale result — mirroring the staleness check react-hook-form already " +
          "does per-field elsewhere for value updates. Do not just add workarounds in test files.\n\n" +
          "Environment notes: dependencies are already installed (via `npm install -g pnpm@10.34.5 && CYPRESS_INSTALL_BINARY=0 " +
          "pnpm install --no-frozen-lockfile --ignore-scripts`). Run the relevant tests with `node_modules/.bin/jest --config " +
          "./scripts/jest/jest.config.js src/__tests__/useForm/formState.test.tsx`. Fix the library source; do not " +
          "just edit tests.",
      )
      .then((turn) => turn.succeeded().orStop());

    // 真实仓库路径:覆盖掉 agent 可能留下的任何版本,判分对齐上游隐藏测试。
    await t.sandbox.writeText("src/__tests__/useForm/formState.test.tsx", hiddenFormState);
    await t.sandbox.writeText("tests/run-tests.sh", runTests);

    t.check(await t.sandbox.runCommand("bash", ["tests/run-tests.sh"]), commandSucceeded());
  },
});
