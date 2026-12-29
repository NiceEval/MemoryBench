import { defineEvalGroup } from "niceeval";
import { changeFrequency, sandboxLayer, shell } from "niceeval/sandbox";
import pr6058 from "./pr-6058/eval.ts";
import pr6073 from "./pr-6073/eval.ts";
import pr6092 from "./pr-6092/eval.ts";
import pr6167 from "./pr-6167/eval.ts";
import pr6168 from "./pr-6168/eval.ts";
import pr6172 from "./pr-6172/eval.ts";
import pr6206 from "./pr-6206/eval.ts";

const enableCorepack = shell({
  id: "react-datepicker.enable-corepack",
  command: [
    "set -eu",
    // 官方 Node 基底预装了 Classic Yarn 1.22.22 软链；仅在启用 Corepack（Yarn Berry）前移除同名软链，
    // 不影响 react-tooltip 直接复用基底里的 Yarn Classic。
    "rm -f /usr/local/bin/yarn /usr/local/bin/yarnpkg",
    "corepack enable",
  ].join("\n"),
  changeFrequency: changeFrequency.rare,
});

export default defineEvalGroup({
  onUnavailable: "stop-group",
  sandbox: sandboxLayer().before(enableCorepack),
  evals: [pr6058, pr6073, pr6092, pr6167, pr6168, pr6172, pr6206],
});
