# [MemoryBench](https://coding-agent-memory-evals.vercel.app)

[English](README.en.md) · [![License: MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

Powered by [NiceEval](https://github.com/NiceEval/NiceEval)

MemoryBench 是一个针对 coding agent **记忆能力**的评测:同一批真实开发任务、同一个模型,只切换 memory 条件,看最终代码、diff、测试和命令是否真的变好。

agent memory 的实现正在快速分化——[Tape](https://tape.systems/)、[Nowledge Mem](https://mem.nowledge.co/)、[mempal](https://github.com/ZhangHanDong/mempal/)、[Mem0](https://github.com/mem0ai/mem0) 都在解决"agent 会忘"的问题,但目前缺一个可复现的评测来说清楚它们到底有没有用、值不值得多花的 token 和延迟。MemoryBench 就是这个评测。

---

## 测什么

memory 失效分两层，MemoryBench 都测：

- **会话内长程记忆**:前半段的诊断、约束、架构决定,在后半段修 bug / 重构时被忘掉。
- **跨会话持久记忆**:上次讨论过的决定、被否方案、阻塞原因,新 session 里没被带回来。

memory 的作用不做成额外验收项。真实开发里用户关心的是任务是否完成、完成得多快、花费多少、是否少踩坑——如果无 memory 的 agent 也能重新推理并最终通过,那它也应该算过,只是可能更慢、更贵、更不稳定。因此 MemoryBench 实际打的分是:

- **任务完成率**:最终改动能不能通过原始 benchmark 的 verifier。
- **开发效率**:完成同一任务要多少时间、turn、工具调用和 token。
- **重复试错**:是否少走已经探索过的失败路径。

## Memory 条件

| 条件 | 状态 | Experiment |
|---|---|---|
| no-memory baseline（Codex） | 有实验 | `compare/codex` |
| no-memory baseline（Bub，同模型的 Agent 对照；**不是** Tape 记忆条件） | 有实验 | `compare/bub` |
| mempal | 有实验 | `compare/codex-mempal` |
| obelisk | 有实验 | `compare/codex-obelisk` |
| remem | 有实验 | `compare/codex-remem` |
| Signalbox 记忆题组（Codex 无记忆 / Codex + mempal） | 有实验 | `signalbox/codex`、`signalbox/codex-mempal` |
| Nowledge Mem | 只有接线代码，当前无实验使用 | `experiments/shared/nowledge.ts`、`temporarily-disabled/codex-nowledge.ts` |
| Mem0 | 只有接线代码，当前无实验使用 | `experiments/shared/mem0.ts` |
| Claude Code 变体（mempal / Nowledge） | 只有接线代码，当前无实验使用 | `experiments/shared/` |

候选列表见 [docs/benchmarks.md](docs/benchmarks.md)。

## Quickstart

先跑不花钱的命令，再决定要不要跑付费的：

```sh
git clone https://github.com/NiceEval/MemoryBench.git
cd MemoryBench
pnpm install
cp .env.example .env            # 付费运行需要填 CODEX_* 等代理凭据；下面免费命令不需要
pnpm exec niceeval exp --dry=check  # 免费：校验所有 Experiment 与 Sandbox 选择
pnpm exec niceeval exp list         # 免费：列出 Experiment
```

`--dry` 只规划不运行，免费，会显示每个格子是沿用还是需要重跑：

```sh
pnpm exec niceeval exp compare/codex downshift/ --dry
```

付费命令（会启动 Docker Sandbox 并调用模型，先看 `--dry`）：

```sh
pnpm exec niceeval exp compare/codex downshift/pr-1414   # 付费：单题切片，一次 Attempt
pnpm exec niceeval exp compare                           # 付费：5 个条件 × 36 题的整套矩阵
```

重跑整批要花真钱，先和维护者确认。

## 历史结果

`.niceeval/record.sqlite`（Git LFS，约 90MB）是线上报告的数据源，由 niceeval 0.14 写出，格式是
`niceeval.project-database/0.15`。当前依赖的 niceeval 0.24 **不能读取它**。
新结果写进旁边的 `.niceeval/record-4.sqlite`：先执行一次 `pnpm exec niceeval run upgrade` 建库，旧文件不会被改动；
建库前 `--dry` 和正式运行都会拒绝执行，`--dry=check` 不受影响。niceeval 0.14.3 可以完整读出：

```sh
mkdir -p /tmp/memorybench-history && cd /tmp/memorybench-history
npm init -y && npm install niceeval@0.14.3
cp <仓库路径>/.niceeval/record.sqlite ./rec.sqlite     # 只读副本，不要在原文件上操作
./node_modules/.bin/niceeval show --all --record rec.sqlite             # 总览与全部 Attempt
./node_modules/.bin/niceeval show @<locator> --execution --record rec.sqlite   # 单个 Attempt 的对话与命令
```

读取只用 `show`，不要直接解析 SQLite。0.14 的 `show` 语法与当前版本不同，以其 `show --help` 为准。

## Reporting issues

在 [GitHub](https://github.com/NiceEval/MemoryBench/issues) 上报 eval 定义、memory 条件接线或报告展示的问题。

## 仓库结构

```txt
MemoryBench/
├─ evals/                  # 每个上游仓库一个目录的真实开发任务，外加链式题 toggl-cli 与记忆题组 signalbox
├─ experiments/
│  ├─ compare/             # 可比较的五个条件（codex · bub · mempal · obelisk · remem）
│  ├─ signalbox/           # Signalbox 的无记忆 / mempal 对照，不进 compare 矩阵
│  └─ shared/              # 记忆条件的跨实验封装，不重写 adapter
├─ plugins/                # Sandbox 准备用的小工具
├─ workspaces/signalbox/   # Signalbox 的起始仓库
├─ configs/                # 各 Agent 的配置文件片段
├─ website/                # Astro 静态站；构建期读取 NiceEval Inspection documents
├─ docs/benchmarks.md      # SWE benchmark 调研与候选题
└─ niceeval.config.ts      # 全局超时与并发安全上限
```

## Citation & License

基于 MIT 协议开源，见 [LICENSE](LICENSE)。

如果 MemoryBench 对你有帮助，欢迎引用：

```bibtex
@misc{memorybench2026,
    title  = {MemoryBench: Evaluating Coding Agent Memory on Real Development Tasks},
    author = {CorrectRoadH},
    year   = {2026},
    note   = {https://github.com/NiceEval/MemoryBench}
}
```
