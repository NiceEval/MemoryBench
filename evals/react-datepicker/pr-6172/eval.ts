import { defineEval } from "niceeval";
import { commandSucceeded } from "niceeval/expect";
import { prepareRepo } from "../fixture.ts";
import { loadText } from "niceeval/loaders";

// 隐藏判据在发现期读入,内容进入这条 Eval 的身份;agent 结束后才写进 Sandbox。
const hiddenDateUtilsTest = await loadText(new URL("tests/date_utils_test.test.ts", import.meta.url));
const runTests = await loadText(new URL("tests/run-tests.sh", import.meta.url));

// PR #6172 (fix/restore-native-date-fallback-6164), merge commit 75a4ed1fd2d45f4af5cbb2c9e533ae7c0a793c34.
// gh's reported baseRefOid (df8a91d9) is 13 commits behind this — that's just the branch point at
// PR-creation time, before the base branch moved on. The merge commit's actual first parent is
// d4625d425ae31b15ed13de98446ffb6431f82659, which matches BASE_COMMIT below exactly, so this is not
// a real discrepancy.
const BASE_COMMIT = "d4625d425ae31b15ed13de98446ffb6431f82659";

export default defineEval({
  description:
    "react-datepicker pr-6172: restore native Date() fallback in parseDate when strictParsing is false (real react-datepicker issue)",
  // 纯 Node 仓库,corepack+yarn 装依赖、跑单个 jest 文件都在数十秒内完成,用默认超时足够。
  diff: {
    ignore: ["coverage", "node_modules", "package.json", ".niceeval-clone"],
  },
  sandbox: prepareRepo(BASE_COMMIT),
  async test(t) {
    await t
      .send(
        "Your working directory is a checkout of the real react-datepicker repository at the commit where the " +
          "bug below reproduces. Find and fix the bug in the library source.\n\n" +
          "Bug: react-datepicker's date parser accepts a `strictParsing` prop. Previously, when `strictParsing` " +
          "is false and a typed/pasted date string doesn't exactly match the configured `dateFormat`, the parser " +
          "fell back to the JS engine's native `new Date(string)` constructor, which understands many common " +
          "date/time formats regardless of `dateFormat`. That fallback is currently missing: with `strictParsing` " +
          "false, `parseDate` (exported from `src/date_utils.ts`) now returns `null` for such flexible input " +
          "instead of a valid `Date`. For example `parseDate(\"2025-12-16\", \"MM/dd/yyyy\", undefined, false)` " +
          "should resolve to December 16, 2025 (native `Date` can parse the ISO string even though it doesn't " +
          "match `dateFormat`), but currently returns null. Two things must NOT regress while fixing this: when " +
          "`strictParsing` is true there should be no native-parsing fallback (non-matching input still returns " +
          "null), and when the input does match `dateFormat` exactly, that strict format-based result should " +
          "still be preferred over the native fallback.\n\n" +
          "Environment notes: no root access is needed. Dependencies are already installed via " +
          "`corepack enable && yarn install --immutable`. Run tests with Jest, e.g. " +
          "`node_modules/.bin/jest src/test/date_utils_test.test.ts` to scope to the date-parsing tests. " +
          "Fix the library source; do not just add workarounds in test files.",
      )
      .then((turn) => turn.succeeded().orStop());

    await t.sandbox.writeText("src/test/date_utils_test.test.ts", hiddenDateUtilsTest);
    await t.sandbox.writeText("tests/run-tests.sh", runTests);

    t.check(await t.sandbox.runCommand("bash", ["tests/run-tests.sh"]), commandSucceeded());
  },
});
