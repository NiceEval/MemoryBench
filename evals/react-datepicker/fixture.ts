import { sandboxLayer, shell } from "niceeval/sandbox";
import { dependencyInstall } from "../../plugins/dependency-install.ts";
import { gitRepository } from "../../plugins/git-checkout.ts";
import { sandboxEnvironmentNotes } from "../../plugins/sandbox-agents-md.ts";

const repository = gitRepository({
  repository: "https://github.com/Hacker0x01/react-datepicker.git",
  instanceKey: "react-datepicker",
});

const installDependencies = dependencyInstall({
  name: "react-datepicker",
  revision: "1",
  commands: [shell("yarn install --immutable")],
});

const environmentNotes = sandboxEnvironmentNotes({
  id: "react-datepicker",
  notes: [
    "This is a Node/TypeScript project managed with Yarn (Berry) via Corepack; dependencies are already installed (`yarn install --immutable`) and no root access is needed.",
    "Run a single Jest test file with `NODE_ENV=test node_modules/.bin/jest <path-to-file>` (or `NODE_ENV=test yarn test <path-to-file>`).",
    "Fix the library source under `src/`; do not just add workarounds in test files.",
  ],
});

export const prepareRepo = (baseCommit: string) =>
  sandboxLayer()
    .before(repository.checkout({ commit: baseCommit, acceptCohortObjectVisibility: true }))
    .before(installDependencies)
    .before(environmentNotes);
