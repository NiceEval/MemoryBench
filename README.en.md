# [MemoryBench](https://coding-agent-memory-evals.vercel.app)

[中文](README.md) · [![License: MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

Powered by [NiceEval](https://github.com/NiceEval/NiceEval)

MemoryBench is an evaluation of coding agents' **memory capability**: the same batch of real development tasks, the same model, only the memory condition is switched — and we check whether the final code, diff, tests, and commands actually get better.

Agent memory implementations are diversifying fast — [Tape](https://tape.systems/), [Nowledge Mem](https://mem.nowledge.co/), [mempal](https://github.com/ZhangHanDong/mempal/), and [Mem0](https://github.com/mem0ai/mem0) are all tackling the "agents forget" problem, but there's currently no reproducible evaluation that can clearly say whether they actually help and whether they're worth the extra tokens and latency. MemoryBench is that evaluation.

---

## What it measures

Memory failure happens at two layers, and MemoryBench measures both:

- **Long-horizon memory within a session**: diagnoses, constraints, and architectural decisions made early on get forgotten later when fixing bugs or refactoring.
- **Persistent memory across sessions**: decisions, rejected approaches, and blockers discussed last time don't carry over into a new session.

Memory's contribution is not scored as an extra checklist item. In real development, what users care about is whether the task got done, how fast, how much it cost, and whether fewer mistakes were made along the way — if a no-memory agent can also re-reason its way through and eventually pass, it should still pass, just possibly slower, more expensive, or less stable. So what MemoryBench actually scores is:

- **Task completion rate**: whether the final change passes the original benchmark's verifier.
- **Development efficiency**: how much time, how many turns, tool calls, and tokens it takes to finish the same task.
- **Repeated trial and error**: whether fewer already-explored failed paths are retraced.

## Memory conditions

| Condition | Status | Experiment |
|---|---|---|
| no-memory baseline (Codex) | has an experiment | `compare/codex` |
| no-memory baseline (Bub; an agent control at the same model, **not** a Tape memory condition) | has an experiment | `compare/bub` |
| mempal | has an experiment | `compare/codex-mempal` |
| obelisk | has an experiment | `compare/codex-obelisk` |
| remem | has an experiment | `compare/codex-remem` |
| Signalbox memory suite (Codex no-memory / Codex + mempal) | has an experiment | `signalbox/codex`, `signalbox/codex-mempal` |
| Nowledge Mem | wiring code only, no experiment uses it | `experiments/shared/nowledge.ts`, `temporarily-disabled/codex-nowledge.ts` |
| Mem0 | wiring code only, no experiment uses it | `experiments/shared/mem0.ts` |
| Claude Code variants (mempal / Nowledge) | wiring code only, no experiment uses it | `experiments/shared/` |

Candidate list in [docs/benchmarks.md](docs/benchmarks.md).

## Quickstart

Run the free commands first, then decide whether to run anything that costs money:

```sh
git clone https://github.com/NiceEval/MemoryBench.git
cd MemoryBench
pnpm install
cp .env.example .env            # paid runs need the CODEX_* proxy credentials; the free commands below do not
pnpm exec niceeval exp --dry=check  # free: validate every Experiment and Sandbox selection
pnpm exec niceeval exp list         # free: list Experiments
```

`--dry` only plans, is free, and shows which cells are reused and which need a rerun:

```sh
pnpm exec niceeval exp compare/codex downshift/ --dry
```

Paid commands (start Docker Sandboxes and call models; check `--dry` first):

```sh
pnpm exec niceeval exp compare/codex downshift/pr-1414   # paid: one-eval slice, one Attempt
pnpm exec niceeval exp compare                           # paid: the full matrix, 5 conditions x 36 evals
```

Rerunning a whole batch costs real money; confirm with the maintainers first.

## Historical results

`.niceeval/record.sqlite` (Git LFS, about 90 MB) is the data source of the published report. It was written by
niceeval 0.14 in the `niceeval.project-database/0.15` format. The niceeval 0.24 this repo depends on **cannot read
it**. New results go to `.niceeval/record-4.sqlite` beside it: run `pnpm exec niceeval run upgrade` once to create it;
the old file is not changed. Until then `--dry` and real runs refuse to start; `--dry=check` works. niceeval 0.14.3 reads it completely:

```sh
mkdir -p /tmp/memorybench-history && cd /tmp/memorybench-history
npm init -y && npm install niceeval@0.14.3
cp <repo>/.niceeval/record.sqlite ./rec.sqlite          # work on a copy, never the original
./node_modules/.bin/niceeval show --all --record rec.sqlite                    # overview and all Attempts
./node_modules/.bin/niceeval show @<locator> --execution --record rec.sqlite   # one Attempt's conversation and commands
```

Read it with `show` only; do not parse the SQLite file. The 0.14 `show` syntax differs from the current one;
follow its `show --help`.

## Reporting issues

Report problems with eval definitions, memory-condition wiring or report display on [GitHub](https://github.com/NiceEval/MemoryBench/issues).

## Repository layout

```txt
MemoryBench/
├─ evals/                  # real development tasks, one directory per upstream repo, plus the toggl-cli chain and the signalbox memory suite
├─ experiments/
│  ├─ compare/             # the five comparable conditions (codex · bub · mempal · obelisk · remem)
│  ├─ signalbox/           # signalbox no-memory / mempal pair, outside the compare matrix
│  └─ shared/              # experimental-condition helpers, not adapter reimplementations
├─ plugins/                # small Sandbox preparation helpers
├─ workspaces/signalbox/   # the signalbox starter repo
├─ configs/                # per-agent config file fragments
├─ website/                # Astro static site; reads NiceEval Inspection documents at build time
├─ docs/benchmarks.md      # SWE benchmark survey and candidate evals
└─ niceeval.config.ts      # global timeout and concurrency safety limits
```

## Citation & License

Licensed under the MIT License. See [LICENSE](LICENSE).

If you find MemoryBench helpful, please cite it:

```bibtex
@misc{memorybench2026,
    title  = {MemoryBench: Evaluating Coding Agent Memory on Real Development Tasks},
    author = {CorrectRoadH},
    year   = {2026},
    note   = {https://github.com/NiceEval/MemoryBench}
}
```
