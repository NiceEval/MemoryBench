import { sandboxLayer, shell } from "niceeval/sandbox";
import { dependencyInstall } from "../../plugins/dependency-install.ts";
import { gitRepository } from "../../plugins/git-checkout.ts";
import { sandboxEnvironmentNotes } from "../../plugins/sandbox-agents-md.ts";

const repository = gitRepository({
  repository: "https://github.com/ReactTooltip/react-tooltip.git",
  instanceKey: "react-tooltip",
});

const installDependencies = dependencyInstall({
  name: "react-tooltip",
  revision: "1",
  commands: [shell("yarn install --ignore-scripts --ignore-engines")],
});

const environmentNotes = sandboxEnvironmentNotes({
  id: "react-tooltip",
  notes: [
    "This is a Node/TypeScript project managed with Yarn Classic v1; dependencies are already installed and no root access is needed.",
    "Run a single Jest test file with `node_modules/.bin/jest <path-to-file>` (or `npx jest <path-to-file>`).",
    "Fix the library source under `src/`; do not just add workarounds in test files.",
  ],
});

export const prepareRepo = (baseCommit: string) =>
  sandboxLayer()
    .before(repository.checkout({ commit: baseCommit, acceptCohortObjectVisibility: true }))
    .before(installDependencies)
    .before(environmentNotes);
