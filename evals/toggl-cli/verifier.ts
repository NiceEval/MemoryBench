import type { TestContext } from "niceeval";
import { commandSucceeded, satisfies } from "niceeval/expect";

export interface VerifierWindow {
  contains: string;
  entries: unknown[];
}

export interface VerifierPlan {
  windows?: VerifierWindow[];
  default_entries?: unknown[];
  projects?: unknown[];
  cases: { name: string; args: string[] }[];
}

export interface VerifierCase {
  name: string;
  args: string[];
  exit: number | null;
  stdout: string;
  stderr: string;
  lines: string[];
  requests: string[];
}

/** 解析 verifier 用例的 JSON 标准输出；失败时保留原文，供断言报告展示。 */
export const parseJsonOutput = (verifierCase: VerifierCase): any => {
  try {
    return JSON.parse(verifierCase.stdout.trim());
  } catch {
    return { parseError: verifierCase.stdout };
  }
};

/** 候选是 stdout 行列表;期望的行按顺序出现(中间可夹其它行)即满足。 */
export const containsLinesInOrder = (expected: readonly string[]) =>
  satisfies<readonly string[]>(`stdout lines contain, in order: ${JSON.stringify(expected)}`, (lines) => {
    let cursor = 0;
    for (const line of lines) {
      if (line === expected[cursor]) cursor += 1;
    }
    return cursor === expected.length;
  });

/** 运行已由当前 eval 显式上传的隐藏验证器，并收集每个命令用例的结果。 */
export const runVerifier = async (t: TestContext): Promise<Record<string, VerifierCase>> => {
  t.progress({ message: "building the agent's code and running the verifier" });
  const verification = await t.sandbox.runShell("bash tests/run-verifier.sh");
  await t.sandbox.runShell("rm -rf target");
  await t.check(verification, commandSucceeded()).require();

  const parsed = JSON.parse(verification.stdout) as { cases: VerifierCase[] };
  return Object.fromEntries(parsed.cases.map((verifierCase) => [verifierCase.name, verifierCase]));
};
