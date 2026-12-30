# 07 · 拆解 Codex 的工作机制

[完整的 27 站走读讲义](cases.md)中，前 11 站按顺序追踪一次读取。接下来的 16 个功能专题各自回答一个工程问题，也可按需跳读。

打开[课程首页](../index.html)，进入源码走读。也可以直接用这份指南在编辑器里跟踪。课程基于提交 `cfbdbdcc4a6308425c91e70d30fca332f1bdd530`。从 Rust 核心层开始，选取线程空闲、普通用户请求、直接函数调用这条路径。不同配置下，工具暴露方式、请求传输和执行环境可以不同。

## 先在纸上记两个编号

用户问「读 NOTES.md，告诉我下个里程碑」。假设文件只有一行「周五发布，先跑回归」。这里的文件与编号用于演练，无需创建文件或连接模型服务。

- **T1** 是从接收任务到收尾的一轮。一次采样让模型提出动作，再一次采样让它利用结果给出答案。两次采样都在 T1 中。
- **C1** 是这轮里的一次工具请求。模型提出执行 `cat NOTES.md`，结果应带相同调用编号返回。给它换一个 ID，再想想还有谁能证明这段输出来自哪条命令。

第一次阅读只圈出每站的输入和输出。第二次再找每站的失败分支。阅读 Rust 时看到 `.await`，问这里在等待什么。看到 `?`，问失败会向谁返回。看到 `match`，只跟本例会走的分支。

## 跟着一次中断做对照

打开[第 06 站](../index.html#7/6)，先在纸上写下 C1 已经进入历史、已经执行、已有结果这三个判断。第一遍只看入口代码，猜测三个判断会同时成立吗？再打开「关联源码」，找到检查新输入的地方。用「分支推演」播放正常路径，保留派发前后的关键帧，切换到用户追加指令的条件，同一条 C1 的结局发生了什么变化？点「定位源码」回到对应 Rust 行，再点「返回实验」继续。

每站都提供两种条件。推演用源码里的分支和示例输入演示关键节点，省去了与当前问题无关的调度细节。实际排查时还需要查看具体版本的运行日志、调用编号和线程状态。

## 11 站源码路线

下表的链接从当前仓库打开。右列的行号对应上述提交。网页中的片段、解释和自测题保存在 [source.js](source.js)。

| 站  | 文件与起始行                                                                                  | 要找的动作                                                        |
| --- | --------------------------------------------------------------------------------------------- | ----------------------------------------------------------------- |
| 01  | [session/mod.rs](../../codex-rs/core/src/session/mod.rs#L1496) · 1496                         | `submit_turn_input` 发送提交，等待路由回执。                      |
| 02  | [session/turn.rs](../../codex-rs/core/src/session/turn.rs#L830) · 830                         | `run_turn` 再次进入循环时重新获取历史快照。                       |
| 03  | [context_manager/history.rs](../../codex-rs/core/src/context_manager/history.rs#L1444) · 1444 | `normalize_history` 检查调用配对，处理不支持的输入类型。          |
| 04  | [session/turn.rs](../../codex-rs/core/src/session/turn.rs#L3383) · 3383                       | `open_model_response` 打开一次模型响应，随后消费事件。            |
| 05  | [tools/router.rs](../../codex-rs/core/src/tools/router.rs#L345) · 345                         | `build_tool_call` 为 C1 保留名字、参数和 ID。                     |
| 06  | [stream_events_utils.rs](../../codex-rs/core/src/stream_events_utils.rs#L380) · 380           | `handle_output_item_done` 先记下 C1，再决定能否派发。             |
| 07  | [tools/parallel.rs](../../codex-rs/core/src/tools/parallel.rs#L347) · 347                     | `handle_tool_call_with_source` 根据并发能力选择锁，再交给注册表。 |
| 08  | [tools/orchestrator.rs](../../codex-rs/core/src/tools/orchestrator.rs#L196) · 196             | `ToolOrchestrator::run` 处理拒绝、审批和受限执行。                |
| 09  | [session/turn.rs](../../codex-rs/core/src/session/turn.rs#L3278) · 3278                       | `drain_in_flight` 把已收集的输出交给历史记录流程。                |
| 10  | [session/turn.rs](../../codex-rs/core/src/session/turn.rs#L925) · 925                         | `needs_follow_up` 为真时，沿常规路径回到第 02 站。                |
| 11  | [tasks/mod.rs](../../codex-rs/core/src/tasks/mod.rs#L957) · 957                               | `try_finish_turn` 合并最后的消息、错误和耗时，生成终态事件。      |

## 在编辑器之外跟踪跳转

从仓库根目录运行。用文件名和符号搜索可以应对后续提交导致的行号变化。

```sh
cd codex-rs/core/src
rg -n 'start_turn_if_idle|submit_turn_input\(' codex_thread.rs session/mod.rs
rg -n 'SubmissionOp::TurnInput|turn_input::admit' session/handlers.rs
rg -n 'start_reserved_turn|regular::run|run_turn\(' session/turn_input.rs tasks
rg -n 'SamplingInput::capture|build_prompt\(|open_model_response|OutputItemDone' session/turn.rs
rg -n 'build_tool_call|handle_tool_call\(|needs_follow_up' stream_events_utils.rs
rg -n 'dispatch_tool_call_with_state|dispatch_any_with_state|handle_any_tool' tools/{parallel,router,registry}.rs
rg -n 'exec_command\(|ToolOrchestrator' tools/handlers/unified_exec/exec_command.rs unified_exec/process_manager.rs
rg -n 'initial_approval_source|sandbox_override_for_first_attempt|run_attempt\(' tools/orchestrator.rs
rg -n 'drain_in_flight|record_step_items|let needs_follow_up|run_stop\(' session/turn.rs
rg -n 'try_finish_turn|TurnComplete\(|TurnAborted\(' tasks/{worker,mod}.rs
```

找第 10 站的分支时，可以把不同路径的条件并排看。以下命令仍从 `codex-rs/core/src` 运行，直接读取课程对应版本，不需要切换工作目录中的分支。

```sh
git show cfbdbdcc4a:codex-rs/core/src/session/turn.rs | nl -ba | sed -n '925,937p;1059,1072p;1083,1098p;1170,1176p'
```

## 三次改动假设的练习

1. **连接中断。** 第一条请求还没返回完整调用就断开。搜索 `handle_response_stream_error`。它与执行完 C1 后再次采样有什么不同？
2. **读取被拒绝。** 保留 C1，把成功输出替换为权限错误。找 `failure_response`。模型应怎样回答才能忠于证据？
3. **收尾时追加一句。** 模型给完答案后，用户要求「只保留日期」。跟踪 `finish_attempt` 与 `try_finish_turn`。为什么检查待处理输入的逻辑出现了两次？

<details>
<summary>展开核对思路</summary>

1. 重试处理会检查错误类型和取消状态，能否继续取决于重试策略。正常的工具后续步骤则已经有新的输出要带给模型。排查重复请求时，需要同时看历史与重试记录。
2. 可恢复的函数调用错误可携带原 ID 和失败详情。此时应该说明未能读取以及失败原因，不能声称已确认发布日期。拒绝也不能自动转成扩大权限的依据。
3. 前一次检查可避免无意义的保存等待。保存本身需要时间，期间又可能收到输入。临近关闭队列时在锁内复查，符合条件就继续处理。

</details>

## 与下一章对照

在[下一章](../08-mini-harness/README.md)里，先把两次采样和 C1 的配对写出来，再加审批、事件和步数上限。第三步 [03-loop.ts](../08-mini-harness/03-loop.ts) 的 `history.push` 同时加入决策和输出。回头看第 06 和 09 站，真实系统在不同时间点记录两者，因此恢复中断历史时需要额外处理未配对的调用。

第 08 站的进程级执行边界在实战中被简化为仅能访问指定键的内存笔记。实战中的允许列表和审批只适用于这个受限示例，不足以隔离任意系统命令。

## 校对网页摘录

从仓库根目录运行以下脚本即可逐行核对 54 个片段。需要 Node.js，无需安装依赖。若当前检出版本发生变化，请先核对版本，再按符号重新定位。

```sh
node --input-type=commonjs <<'NODE'
const fs = require("node:fs");
const assert = require("node:assert/strict");
globalThis.window = {};
require("./tutorial/07-source/source.js");
require("./tutorial/07-source/cases.js");
require("./tutorial/07-source/boundaries.js");
const branches = require("./tutorial/07-source/branches.json");
const all = [...window.sourceTour, ...window.sourceCases, ...window.boundaryCases, ...branches];
assert.equal(all.length, 54);
for (const { path, start, code } of all) {
  const lines = fs.readFileSync(path, "utf8").split(/\r?\n/);
  const count = code.split("\n").length;
  assert.equal(lines.slice(start - 1, start - 1 + count).join("\n"), code, path);
}
console.log("54 个片段均与当前检出源码一致");
NODE
```
