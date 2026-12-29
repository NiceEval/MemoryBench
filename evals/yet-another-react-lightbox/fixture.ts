import { sandboxLayer, shell } from "niceeval/sandbox";
import { dependencyInstall } from "../../plugins/dependency-install.ts";
import { gitRepository } from "../../plugins/git-checkout.ts";
import { sandboxEnvironmentNotes } from "../../plugins/sandbox-agents-md.ts";

const repository = gitRepository({
  repository: "https://github.com/igordanchenko/yet-another-react-lightbox.git",
  instanceKey: "yet-another-react-lightbox",
});

const installDependencies = dependencyInstall({
  name: "yet-another-react-lightbox",
  revision: "1",
  commands: [shell("npm install")],
});

const environmentNotes = sandboxEnvironmentNotes({
  id: "yet-another-react-lightbox",
  notes: [
    "This is a Node/TypeScript project managed with npm (Node 22.13.0); dependencies are already installed.",
    "Run a single Vitest test file with `npx vitest run <path-to-file>`.",
    "Implement fixes and features in the library source under `src/`; do not just add workarounds in test files.",
  ],
});

export const prepareRepo = (baseCommit: string) =>
  sandboxLayer()
    .before(repository.checkout({ commit: baseCommit, acceptCohortObjectVisibility: true }))
    .before(installDependencies)
    .before(environmentNotes);
