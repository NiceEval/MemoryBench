# [MemoryBench](https://coding-agent-memory-evals.vercel.app)

[中文](README.md) · [![License: MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

Powered by [NiceEval](https://github.com/CorrectRoadH/NiceEval)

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

| Condition | Status |
|---|---|
| no-memory baseline | integrated |
| bub + Tape | integrated |
| Codex / Claude Code host memory | integrated |
| mempal | integrated |
| Nowledge Mem | integrated |
| Mem0 | integrated (codex; see `experiments/shared/mem0.ts`) |

Full candidate list in [docs/benchmarks.md](docs/benchmarks.md).

## Quickstart

```sh
git clone https://github.com/CorrectRoadH/MemoryBench.git
cd MemoryBench
pnpm i
pnpm exec niceeval exp compare
```

## Reporting issues

Report issues with eval definitions, memory condition wiring, or report rendering on [GitHub](https://github.com/CorrectRoadH/memorybench/issues).

## Repository layout

```txt
memorybench/
├─ evals/                  # real development tasks, one directory per upstream repo (downshift, react-hook-form, ...), plus the toggl-cli chain
├─ experiments/            # comparable run matrices
│  ├─ shared/              # experimental-condition helpers, not adapter reimplementations
│  └─ compare/             # codex · bub · mempal · obelisk · remem
├─ plugins/                # small Sandbox preparation helpers
├─ workspaces/             # starter repos copied into the sandbox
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
    note   = {https://github.com/CorrectRoadH/MemoryBench}
}
```
