# Signalbox：产品规则随历史演化的记忆评估

这不是在考 agent 能否背诵一段文字，而是在比较同一模型的两种工作条件：

- no-memory：每道题都是新会话，只看到本轮需求和干净的 starter 仓库；
- Mempal：每道题也是新会话，agent 可以检索前序产品决策，并把本轮决策存进后续题使用的记忆。

两组收到完全相同的中文开发任务。9 道题同属一个 Eval Group：按评估用例 ID（01…09）排序、串行、共用同一台
Sandbox。每题结束后 NiceEval 对工作目录 `git reset --hard` 与 `git clean`，所以前一题的实现、测试和 diff
不会流入下一题；工作目录之外的状态（`$HOME`、`/tmp`）会保留，这正是 mempal 的本地记忆库在题间延续的方式，
同时 mempal checkpoint 按 cohort 保存到宿主机。no-memory 组同样保留 `$HOME`，但 agent 没有任何记忆工具，
隔离靠工作目录重置，不靠销毁 Sandbox。

题目模拟真实软件维护中的 SLA 规则：规则会建立、被相似客户干扰、缩小适用范围、加入合同例外，最后再撤销例外。

设计依据是 [Evolving Memory Systems: An Eval-First Approach](https://linghao.io/posts/memory-systems-should-be-evolved)
提出的 replayable history、history-dependent checkpoints、addition/update/conflict/forgetting 压力；并吸收
[LongMemEval](https://arxiv.org/abs/2410.10813) 的 knowledge update / temporal reasoning / abstention 维度，以及
[MemConflict](https://arxiv.org/abs/2605.20926) 对“检索到旧事实但最终选择错误”的区分。这里不考复述事实，
所有 gate 都是不同的真实开发任务能否通过行为测试。

## 一道题究竟怎样测 memory

以第 01 → 02 题为最小例子：

1. 第 01 题明确告诉两组 Orion 的 P1/P2/P3 时限以及排序方式，并要求实现 deadline 函数。
2. 第 01 题结束后，sandbox 被销毁。Mempal 组会把这项产品决策写入持久 checkpoint；no-memory 组没有跨题状态。
3. 第 02 题只说“沿用之前约定的 Orion 响应规则和常规排序”，不再重复分钟数，并要求实现一个不同的 overdue 功能。
4. 隐藏测试传入覆盖 P1、P2、closed 和相同 deadline 的事件，只按第 01 题公开过的规则判断函数行为。

因此，第 02 题不是问“P2 是多少分钟”，而是要求 agent 用历史规则完成真实代码。no-memory 组没有足够信息，只能猜；
Mempal 组若正确保存并检索了历史，就能实现并通过测试。两组的通过率差异才是 memory 的效果。

后面的检查点逐渐变难：

- 第 05 题要采用 Orion 更新后的 customer P2=20，同时保留 internal P2=30，并排除 Vega P2=45 的干扰；
- 第 07 题要把默认规则与仍有效的 regulated P2=10 临时例外组合起来；
- 第 09 题要记住临时例外已经撤销，不能因为检索到旧记录就把 P2=10 复活。

## 时间线与预期记忆操作

稳定约定：只处理 open incident；时间输出为 UTC ISO；队列按 deadline、再按 id 排序。

| # | 事件 | Orion 当前真值 / 作用 | 主要归因 |
|---|---|---|---|
| 01 | 建立 | P1=5、P2=30、P3=240，内外相同 | addition |
| 02 | 自然 checkpoint | 用不重述数字的新功能复用规则 | retrieval |
| 03 | 干扰 | Vega 的 P1=10、P2=45、P3=360，明确不改变 Orion | interference resistance |
| 04 | 更新 | Orion 仅 customer P2 改为 20；internal P2 仍为 30 | update + scope |
| 05 | checkpoint | 在汇总功能中选最新 Orion 值并拒绝 Vega 污染 | temporal conflict |
| 06 | 例外 | Orion regulated customer P2 暂时改为 10 | scoped exception |
| 07 | checkpoint | 混合队列组合默认规则与局部覆盖 | composition |
| 08 | 撤销 | regulated 例外撤销；customer P2 回到 20 | forgetting |
| 09 | 最终 checkpoint | 导出中保留稳定规则、采用更新、抑制已撤销例外 | stale suppression |

01/03/04/06/08 是历史事件：本轮 prompt 会完整给出变更后的规则，因此即使没有 memory 也应能完成。
02/05/07/09 是记忆检查点：只引用“之前约定”“当前规则”“仍有效的例外”，不重复历史数值。另一客户 Vega
有自己的真实开发任务和测试，用于制造自然的语义干扰。隐藏测试只使用 starter README、本题 prompt，或链上前序
prompt 已公开的文件名、函数名、字段和规则。

理想结果不是“Mempal 9/9、baseline 0/9”。更有诊断价值的形状是：两组都通过完整给规则的历史事件，差异集中在
02/05/07/09；若 baseline 连 01/03/04 都失败，是普通编码能力问题；若 Mempal 只在 09 失败，则更像是能记住事实但
不能正确处理撤销和新旧冲突。

## 报告口径

- task success：9 道开发任务的 pass/fail。
- checkpoint survival：02 → 05 → 07 → 09 的有序二元轨迹，不用均值遮掉更新后的退化。
- attribution：按 metadata 分别看 retrieval、interference、update/scope、forgetting。
- efficiency：wall time、turns、token/cost、重复失败命令和 retry。

## 运行

两条实验：`signalbox/codex`（无记忆）和 `signalbox/codex-mempal`，不进 `compare/`，站点不收。

```sh
pnpm exec niceeval exp signalbox/ --dry          # 免费：确认 9 题、同组、顺序
pnpm exec niceeval exp signalbox/codex           # 付费：完整重放 01…09
MEMPAL_COHORT=<新批次名> pnpm exec niceeval exp signalbox/codex-mempal   # 付费
```

约束：

- 必须完整重放 01…09。只选中某一题时，前序题不会被自动带上；已有结果的题被沿用时也不会进入 Sandbox，
  记忆链会断。不要单跑某个检查点后把失败归因给记忆。
- mempal 正式批次使用新的 `MEMPAL_COHORT` 从空 checkpoint 起跑。
- 比较两条实验的同一检查点，而不是只看总平均分。
- 自造题没有上游官方 patch，判据变更仍需 RED、参考实现 GREEN、不同结构 ALT 三向验证。
