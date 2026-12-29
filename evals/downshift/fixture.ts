import { sandboxLayer, shell } from "niceeval/sandbox";
import { dependencyInstall } from "../../plugins/dependency-install.ts";
import { gitRepository } from "../../plugins/git-checkout.ts";
import { sandboxEnvironmentNotes } from "../../plugins/sandbox-agents-md.ts";

const repository = gitRepository({
  repository: "https://github.com/downshift-js/downshift.git",
  instanceKey: "downshift",
});

const installBaseDependencies = dependencyInstall({
  name: "downshift",
  revision: "1",
  commands: [
    shell({
      id: "downshift.install-dependencies",
      command: "CYPRESS_INSTALL_BINARY=0 npm install --legacy-peer-deps --ignore-scripts",
    }),
  ],
});

// 2022 年代 base commit 下裸 npm install 会把这两个 Babel 插件解析为 kcd-scripts 无法识别的
// placeholder 版本，单独拆为第二步 `.before()` 覆盖精确版本以便分层缓存。
const installBabelOverrides = dependencyInstall({
  name: "downshift.babel-overrides",
  revision: "1",
  commands: [
    shell({
      id: "downshift.install-babel-overrides",
      command:
        "npm install --no-save --save-exact --legacy-peer-deps --ignore-scripts " +
        "@babel/plugin-proposal-private-property-in-object@7.21.11 " +
        "@babel/plugin-proposal-private-methods@7.18.6",
    }),
  ],
});

const environmentNotes = sandboxEnvironmentNotes({
  id: "downshift",
  notes: [
    "Dependencies are already installed (Node, npm).",
    "Run a single Jest test file with `npx kcd-scripts test --no-watch <path-to-file>` (or `node_modules/.bin/jest <path-to-file>`).",
    "Fix the library source under `src/`; do not just add workarounds in test files.",
  ],
});

export const prepareRepo = (baseCommit: string) =>
  sandboxLayer()
    .before(repository.checkout({ commit: baseCommit, acceptCohortObjectVisibility: true }))
    .before(installBaseDependencies)
    .before(installBabelOverrides)
    .before(environmentNotes);
