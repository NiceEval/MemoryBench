import { defineEval } from "niceeval";
import { commandSucceeded } from "niceeval/expect";
import { prepareRepo } from "../fixture.ts";
import { loadText } from "niceeval/loaders";

// 隐藏判据在发现期读入,内容进入这条 Eval 的身份;agent 结束后才写进 Sandbox。
const hiddenDatepickerTest = await loadText(new URL("tests/datepicker_test.test.tsx", import.meta.url));
const runTests = await loadText(new URL("tests/run-tests.sh", import.meta.url));

// PR #6058 (Hacker0x01/react-datepicker), merged as 928b2cf5b7fb2ed70798dc280568c22de040fbd4;
// base_sha below == that merge commit's first parent (verified: `git merge-base --is-ancestor`
// and direct oid equality against `gh pr view --json baseRefOid`).
const BASE_COMMIT = "bd3ab113a4d5b6f092017e54d29b7678195c9613";

export default defineEval({
  description:
    "react-datepicker pr-6058: changeMonth from a custom header doesn't reset monthSelectedIn back to the first panel with monthsShown=2 (real react-datepicker issue)",
  // 纯 Node 仓库,不用 Dockerfile/apt;install+单文件 jest 本地实测数十秒,默认 600s 够用。
  diff: {
    ignore: ["coverage", "node_modules", "package.json", ".niceeval-clone"],
  },
  sandbox: prepareRepo(BASE_COMMIT),

  async test(t) {
    await t
      .send(
        "Your working directory is a checkout of the real react-datepicker repository at the commit where the " +
          "bug below reproduces. Find and fix the bug in the library source.\n\n" +
          "Bug: when a `DatePicker` is rendered with `monthsShown={2}` and a `renderCustomHeader` render prop, " +
          "if the user selects a day in the second (rightmost) month panel and then navigates to a different " +
          "month using the custom header's `changeMonth` callback, the newly selected month renders in the " +
          "second panel instead of the first (leftmost) panel — and subsequent `changeMonth` calls from the " +
          "custom header continue landing in the second panel until the component remounts or a day is clicked " +
          "back in the first panel. Expected: calling the custom header's `changeMonth` callback should always " +
          "display the target month in the first (leftmost) panel, regardless of which panel the user's most " +
          "recent day selection came from.",
      );

    await t.sandbox.writeText("src/test/datepicker_test.test.tsx", hiddenDatepickerTest);
    await t.sandbox.writeText("tests/run-tests.sh", runTests);

    t.check(await t.sandbox.runCommand("bash", ["tests/run-tests.sh"]), commandSucceeded());
  },
});
