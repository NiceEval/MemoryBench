import { sandboxLayer, shell } from "niceeval/sandbox";
import { dependencyInstall } from "../../plugins/dependency-install.ts";
import { gitRepository } from "../../plugins/git-checkout.ts";
import { sandboxEnvironmentNotes } from "../../plugins/sandbox-agents-md.ts";

const repository = gitRepository({
  repository: "https://github.com/react-hook-form/react-hook-form.git",
  instanceKey: "react-hook-form",
});

const installDependencies = dependencyInstall({
  name: "react-hook-form",
  revision: "1",
  commands: [shell("CYPRESS_INSTALL_BINARY=0 pnpm install --no-frozen-lockfile --ignore-scripts")],
});

const environmentNotes = sandboxEnvironmentNotes({
  id: "react-hook-form",
  notes: [
    "This is a Node/TypeScript project managed with pnpm; dependencies are already installed.",
    "Run a single Jest test file with `node_modules/.bin/jest --config ./scripts/jest/jest.config.js <path-to-file>`.",
    "Fix the library source under `src/`; do not just add workarounds in test files.",
  ],
});

export const prepareRepo = (baseCommit: string) =>
  sandboxLayer()
    .before(repository.checkout({ commit: baseCommit, acceptCohortObjectVisibility: true }))
    .before(installDependencies)
    .before(environmentNotes);
