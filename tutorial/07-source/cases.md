# 拆解 Codex · 27 站双片段走读

[回到走读路线](README.md)

每站先看第一处高亮代码，再找关联的调用者、下游实现或失败分支。以下路径是按给定输入手工推演的关键节点，行号指向对应片段，并非 Rust 运行时跟踪记录。

## 01 · 提交输入，等待回执

输入「读 NOTES.md，告诉我下个里程碑」。按下回车后，第一条回信会是什么？

[`codex-rs/core/src/session/mod.rs` · 第 1496 行](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/core/src/session/mod.rs#L1496)

```rust
        let id = new_submission_id();
        let (reply_tx, reply_rx) = oneshot::channel();
        let WithTurnExtensionData {
            mut request,
            turn_extension_init,
        } = request.into();
        let trace = request.trace.take();
        self.submit_with_id(Box::new(Submission {
            id,
            op: SubmissionOp::TurnInput {
                request: Box::new(request),
                mode,
                reply: reply_tx,
            },
```

从 CodexThread::start_turn_if_idle 进来，假设线程空闲。先给这次提交分配 id，再建一对只能回信一次的通道。把请求、提交模式 mode 和回信端 reply_tx 装进 Submission，交给会话的提交队列。

session/handlers.rs 的 submission_loop 收到它，转给 turn_input::admit。StartIfIdle 检查能否开新轮，Steer 则要核对目标轮次。这里的 reply_rx 等的是路由结果，例如 Started 或 NotSubmitted。模型的回答随后通过事件通道送出。

把这次成功开启的轮次记为 T1。后续所有模型请求都可以归在 T1 下。例子中的编号和笔记内容是教学假设，代码取自实际仓库。

先停在第 1498 行，把这一条 `let` 拆开读。等号右边的 `request.into()` 把调用者传入的对象转成函数约定的形状。左边的大括号按字段名拆开它，取出请求本身和本轮扩展的初始化数据。拆出来的新变量也叫 `request`，从这里开始，这个名字指向里面那层请求。`mut` 允许下一行从中取走一项数据。假如你在调试器里展开请求，发现进函数时有跟踪信息，走了五行却空了，先别判断数据丢了。

第 1502 行的 `take()` 从可选字段中移出原值，在原处留下 `None`。跳到第 1510 行，刚取出的值已经装到外层提交对象。再往前翻到第 1477 行，只有外层仍然为空时，发送函数才会尝试从当前跟踪范围补上。可以用两份相同的读笔记请求验证这件事。一份由调用方提供跟踪上下文，另一份留空。分别在入队前观察外层字段，就能分清哪一份沿用了上游信息，哪一份走了补充路径。跟踪信息用于串联日志，轮次归属还要另找依据。

第 1503 行有两层 `Box`，分别把提交对象和具体请求放进各自拥有的堆空间。发送时移动这些对象的所有权，调用方手中还留着接收端。沿 `id` 跟到 `session/turn_input.rs` 第 203 行附近，新建轮次时提交编号被传入创建函数，我们把这个编号简写为 T1。若稍后补交「只看下个里程碑」，新提交也有自己的编号。沿追加分支看第 1223 行，实际目标取自正在运行的轮次，仍可能是 T1。统计用户开了几轮时，数提交编号会多算。因此界面可以先显示这句话处于待处理状态，等收到路由结果再核对它最终落在哪一轮。

### 消息已经投递，为何界面仍在等？

[`codex-rs/core/src/session/mod.rs` · 第 1510 行](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/core/src/session/mod.rs#L1510)

```rust
            trace,
            turn_extension_init,
            parent_turn_id: None,
            root_turn_id: None,
            residency_guard: None,
            message_delivery: None,
        }))
        .await?;
        reply_rx.await.unwrap_or(Err(CodexErr::InternalAgentDied))
```

把一次提交拆成两次等待。想象你在前台拿到一个取件码，窗口把申请转给仓库，仓库稍后才告诉你有货还是缺货。取件码让人能找到这次提交。一次性通道则约束这次回信只有一个接收者。若同时提交两条内容相同的消息，靠比对文字来分发结果，哪怕一条晚回了半秒，也可能把另一条的状态显示错。

沿着 `reply_tx` 找到它被放进操作的地方，再沿 `reply_rx` 找到留在本函数的另一半。先读最末的 `await?`。只有通过这一层，代码才会等待回信。接收通道自身可能关闭，回信内容也可能是业务上的失败。`unwrap_or` 处理的是前一种情况，不能把所有故障都翻译成内部执行者消失。排查无响应时分别记录提交开始、提交等待结束和收到路由判定的时刻，才能知道时间花在哪里。

#### 推演 · 正常接收

1. [mod.rs L1496](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/core/src/session/mod.rs#L1496) **提交 S1**　给本次请求编号，后面用它找对应提交。
2. [mod.rs L1497](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/core/src/session/mod.rs#L1497) **通道已建**　发送端随任务走，接收端留给发起者。
3. [mod.rs L1517](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/core/src/session/mod.rs#L1517) **第一处等待结束**　提交过程返回成功，仍没有模型答复。
4. [mod.rs L1518](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/core/src/session/mod.rs#L1518) **收到路由判定**　这封回信告诉调用者输入被怎样接纳。后续事件另行送达。

#### 推演 · 发送端提前丢弃

1. [mod.rs L1497](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/core/src/session/mod.rs#L1497) **创建一次性通道**　本次实验假设投递本身成功。
2. [mod.rs L1508](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/core/src/session/mod.rs#L1508) **发送端已移交**　处理者拿到了回信能力，却在发送前退出。
3. [mod.rs L1517](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/core/src/session/mod.rs#L1517) **进入第二处等待**　第一处成功不会替第二处作担保。
4. [mod.rs L1518](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/core/src/session/mod.rs#L1518) **InternalAgentDied**　接收失败触发默认错误。这条错误本身无法证明外部动作是否发生。

**回到源码**　对读上下文的第 1480 行和 1518 行。tx_sub 送出任务，reply_rx 收到路由回执，两处 await 等待的对象不同。

<details>
<summary>想一想 · 提交已经入队，调用方却不再等待回执，T1 会自动取消吗？</summary>

不会。丢掉回执接收端不会撤回已排队的操作。需要显式中断时，可继续查找 interrupt_turn。

</details>

## 02 · 找到一轮里的循环

沿着普通任务入口，找出同一个问题能问模型多次的地方。

[`codex-rs/core/src/session/turn.rs` · 第 830 行](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/core/src/session/turn.rs#L830)

```rust
            let sampling_request_input = SamplingInput::capture(&sess, &turn_context)
                .instrument(trace_span!("run_turn.prepare_sampling_request_input"))
                .await;

            let Some((mut output, notifications)) = run_sampling_request(
                Arc::clone(&sess),
                Arc::clone(&step_context),
                Arc::clone(&turn_diff_tracker),
                &mut client_session,
                sampling_request_input,
                &mut unfinished_plan_id,
                cancellation_token.child_token(),
            )
            .await?
```

从 session/turn_input.rs 的 start_if_idle 跟到 start_reserved_turn。任务注册完成后，普通任务经 tasks/regular.rs 的 sample 进入 run_turn。它先记录当前环境，再通过 run_hooks_and_record_input_entries 处理用户输入。钩子拦截输入时，这条路径可以直接返回。

本段位于循环内。SamplingInput::capture 短暂锁住会话状态，取得历史快照等数据。随后 run_sampling_request 使用这份快照请求模型。取证前的快照只有问题与已有上下文，取证后的快照还会有命令和输出。

sess 是跨轮次共享的会话，turn_context 指向 T1，step_context 对应当前这一步。child_token 让本步可以响应上层取消。先不必逐个深究 Arc::clone，它让多个任务共享同一个对象。

先看第 830 行上方十几行。循环每次走近采样点，都会经过环境变化记录的检查，再按条件校验所需技能，记录本步的推理强度覆盖信息。现在把断点下在 `capture`。第一次停住时，沿调用栈能回到 T1 已接收的用户问题，但还找不到 C1 的输出。如果实际运行中一次都没停住，先往上查这些准备步骤有没有提前报错。只盯着网络客户端，很容易把尚未构造好的输入误诊为请求超时。

跳到第 2178 行，观察 `state` 的作用域。拿到锁之后，代码从同一份状态取得历史和待报告数据，还从轮次取出工具需要的输入来源信息。返回的结构里有这些数据，却没有持锁的守卫。函数返回时守卫离开作用域，锁随之释放。因此第 834 行开始的模型请求哪怕耗时十秒，也不会靠这把锁把会话历史冻结十秒。反过来，这十秒里后来记录的内容也不会自动进入已经取得的快照。等 C1 回来，下一次执行到这里才有机会把它装进新输入。

回到调用参数，按写法给它们分组。前面几次 `clone` 让下层也能持有共享对象。带 `&mut` 的客户端会话和未完成计划编号则是暂借给下层修改，等这一调用返回，外层还能沿用变更后的值。第 839 行的输入直接交出去，下次走到这里会重新取得。调试时选其中两个作对照。在两次断点记录轮次编号与历史中最后几种项的类型，应当看到轮次仍为 T1，第二份历史却多了调用与回执。若只看到提示词多了几行，先查具体新增的是环境记录还是工具证据。

### 屏幕有最后一条消息，这次工作就有答案吗？

[`codex-rs/core/src/session/turn.rs` · 第 844 行](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/core/src/session/turn.rs#L844)

```rust
            else {
                return Ok(None);
            };
            let has_final_answer =
                !output.mailbox_preempted && output.last_agent_message.final_answer.is_some();
            let next = work.accept_response(has_final_answer)?;
```

先给返回值画三个格子。第一格是 Rust 的 `Result`，代表操作是否沿错误通道退出。第二格是 `Option`，代表正常返回时有没有这次可处理的输出。最后才是输出里面的字段。读嵌套类型时，从外往内消去一层就记下一条保证。否则很容易把 `Ok(None)` 当成空字符串，再把它喂给 UI 当作助手答复。

看下方的 `has_final_answer`。同一段文字可以先到达界面，随后这次处理被邮箱里的新任务抢占。若仅检查回答字段，旧任务的收尾可能掩盖更新后的要求。因此计算要同时看抢占位和回答存在性，计算结果再交给 `work` 做状态转换。不要把布尔值直接画成退出箭头。这里还没有处理回复以后可能到达的输入或停止钩子。

#### 推演 · 回答未被抢占

1. [turn.rs L830](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/core/src/session/turn.rs#L830) **捕获快照**　把这次要用的上下文固定下来。
2. [turn.rs L843](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/core/src/session/turn.rs#L843) **Ok(Some(...))**　通过两层检查，成功解出输出与通知。
3. [turn.rs L848](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/core/src/session/turn.rs#L848) **has_final_answer = true**　假定存在最终消息，并且没有邮箱抢占。
4. [turn.rs L849](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/core/src/session/turn.rs#L849) **交给工作状态机**　由接收响应的逻辑决定下一状态。

#### 推演 · 旧回答遭抢占

1. [turn.rs L830](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/core/src/session/turn.rs#L830) **捕获同一份输入**　先让模型看到旧要求，再模拟新事项到达。
2. [turn.rs L843](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/core/src/session/turn.rs#L843) **拿到完整输出**　返回值有内容，甚至保留着旧的最终消息。
3. [turn.rs L848](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/core/src/session/turn.rs#L848) **has_final_answer = false**　抢占标志为真，即使存在回答也不满足合取条件。
4. [turn.rs L849](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/core/src/session/turn.rs#L849) **传入 false**　下一步要区分已有文字与当前任务可采用的结论。

**回到源码**　先在编辑器里折叠 run_turn 内的长分支，找到第 1175 行的 continue，再回看第 830 行。

<details>
<summary>想一想 · 怎样从源码判断第二步会用到新的历史？</summary>

重新进入循环时再次执行 SamplingInput::capture。跳到第 2178 行可以看到 state.clone_history()，两次采样之间还会记录工具结果。

</details>

## 03 · 整理模型能读的历史

如果上次只留下工具调用，恢复后该把什么交给模型？

[`codex-rs/core/src/context_manager/history.rs` · 第 1444 行](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/core/src/context_manager/history.rs#L1444)

```rust
    pub(crate) fn normalize_history(&mut self, input_modalities: &[InputModality]) {
        let items = Arc::make_mut(&mut self.items);

        // all function/tool calls must have a corresponding output
        normalize::ensure_call_outputs_present(items, self.restored_through_sequence);

        // Paired outputs must have a corresponding call; named external outputs stand alone.
        normalize::remove_orphan_outputs(items);

        normalize::strip_unsupported_media(input_modalities, items);
```

run_sampling_request 调用 for_prompt_annotated，按当前模型支持的输入类型整理历史快照。Arc::make_mut 让这次整理能在共享时复制所需数据，避免直接改写其他读者持有的历史。

以普通函数调用为例，如果恢复记录里只有请求，ensure_call_outputs_present 会补一条同 ID 的 aborted，避免把上次中断误读成成功。接着检查哪些配对输出找不到原调用，最后处理模型不支持的图片、音频等内容。

回到 session/turn.rs 的 build_prompt，还要带上可见工具、指令和输出约束。增量窗口把指令和工具声明放进历史，顶层的 tools 可能只留下托管的搜索工具。看不到顶层声明时，也要检查 input。

把第 1444 行参数里的两个借用符号放在一起看。函数能通过 `&mut self` 调整这份历史，却只能读取模型支持的输入类型列表。接下来的三次调用都拿到同一份可修改的 `items`，没有把三个独立的检查结果拼起来。为了看见前一步怎样影响后一步，先在纸上构造一份中断后的快照，只放用户问题、普通调用 C1、普通调用 C2 和一条新用户消息，两条调用都缺回执。

跟到 `normalize.rs` 第 166 至 171 行。扫描时把待补的位置和输出先存起来，插入时用 `rev()` 从后往前走。按从零开始的下标，C1 在 1，C2 在 2。先在 3 插入 C2 的占位，再在 2 插入 C1 的占位，最后一条用户消息自然排到了两对记录之后。要是按原下标从前往后插，第一次插入已把 C2 推到了 3，第二次还往 3 填，就会把回执排到调用前面。调试时检查相邻记录的次序，光看补齐后总数是六条，发现不了这种错误。这次推演特意保留最后一条消息，方便检查插入是否打乱了原有对话。

回到第 1455 行，整理完还要重算最后一个模型输出所在的位置。`rposition` 从尾部向前找，找到后用 `map` 把下标加一。查第 1851 行附近的分类，普通函数调用算模型输出，工具回执与用户消息都不算。上面那份六条记录的例子里，最后一个模型输出是下标 3 的 C2，保存的值应是 `Some(4)`。换回 T1 的正常轨迹，只保留问题、C1 和真实回执三项，结果是 `Some(2)`。回执明明在列表末尾，位置却停在调用之后，正好提醒我们分清最后一条记录和最后一条由模型生成的记录。

### 两条记录都叫 C1，为什么配不成对？

[`codex-rs/core/src/context_manager/normalize.rs` · 第 22 行](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/core/src/context_manager/normalize.rs#L22)

```rust
// Call IDs are scoped to their output kind. Local shell calls use function outputs.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(super) enum PairKey<'a> {
    Function(&'a str),
    Custom(&'a str),
    Search(&'a str),
}

fn call_key(item: &ResponseItem) -> Option<PairKey<'_>> {
    match item {
        ResponseItem::FunctionCall { call_id, .. }
        | ResponseItem::LocalShellCall {
            call_id: Some(call_id),
            ..
        } => Some(PairKey::Function(call_id)),
        ResponseItem::CustomToolCall { call_id, .. } => Some(PairKey::Custom(call_id)),
```

调试历史缺口时，先试着在纸上写一张以编号为键的表。放入一条普通函数调用 C1 和一条自定义工具输出 C1。若表只有一列字符串，它会宣布配对成功。现在把键改成两列，第一列写协议约定的输出类别，第二列才写编号。前者要找的是普通函数输出，后者属于自定义工具，两列没有同时相等。

`PairKey` 正是在类型层面表达这个区别。值得注意的是，本地 shell 在带有调用编号的分支里也会使用函数输出。按名字做一一映射同样会出错。检查恢复记录时，确认缺的是哪一种配对，再看未完成调用的补位和孤立输出清理。合成的终止结果能让下一次请求有合法形状，却不能告诉你那个进程最后有没有写过文件。

#### 推演 · 本地 shell + 函数输出

1. [history.rs L1445](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/core/src/context_manager/history.rs#L1445) **取得可改写的记录**　存在共享引用时，写时复制避免直接改动另一份快照。
2. [normalize.rs L33](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/core/src/context_manager/normalize.rs#L33) **本地命令携带 C1**　命令看起来不是普通函数。先别按工具名字猜键。
3. [normalize.rs L36](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/core/src/context_manager/normalize.rs#L36) **Function(C1)**　它要求普通函数类型的输出。实验放入同类同号的回执。
4. [history.rs L1451](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/core/src/context_manager/history.rs#L1451) **匹配得到保留**　这对记录有完整证据，随后还要检查媒体支持。

#### 推演 · 函数 + 自定义输出

1. [normalize.rs L32](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/core/src/context_manager/normalize.rs#L32) **普通函数调用 C1**　本次假设它属于需要普通配对的调用。
2. [normalize.rs L36](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/core/src/context_manager/normalize.rs#L36) **期待 Function(C1)**　给出的却是 Custom(C1)，仅字符串相同。
3. [history.rs L1448](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/core/src/context_manager/history.rs#L1448) **没有找到对应结果**　按缺失回执处理，不能把另一种输出里的成功当作本次成功。
4. [history.rs L1451](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/core/src/context_manager/history.rs#L1451) **清理孤立输出**　假定没有另一条自定义调用，关闭调试断言时记录异常并移走输出。启用调试断言时，`error_or_panic` 会先触发 panic。

**回到源码**　跟进 context_manager/normalize.rs，看第 131 至 138 行如何构造占位结果。这个修复动作不会自动重新执行命令。

<details>
<summary>想一想 · 历史里孤零零地出现了「周五发布」的配对输出，可以直接把它当作本次读文件的证据吗？</summary>

不可以。先确认它能通过 call_id 找到原调用。remove_orphan_outputs 会报告并清理孤立的配对输出，具名独立输出则另有规则。

</details>

## 04 · 打开模型响应流

第一个模型请求带着问题和工具说明出发。此时还没有读取文件。

[`codex-rs/core/src/session/turn.rs` · 第 3383 行](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/core/src/session/turn.rs#L3383)

```rust
        let send = client_session
            .open_model_response(
                &prompt,
                &step_context.settings.model_info,
                &step_context.session_telemetry,
                SamplingOptions {
                    reasoning_effort: effort.clone(),
                    reasoning_summary: step_context.settings.reasoning_summary,
                    service_tier: step_context.settings.service_tier.clone(),
                },
                responses_metadata,
                &inference_trace,
            )
            .instrument(trace_span!("stream_request"));
```

沿 run_sampling_request 找到 try_run_sampling_request。open_model_response 收到整理好的 prompt、模型信息和本次推理选项。prompt 说清楚模型能看见的材料，SamplingOptions 则带上推理强度、摘要设置等选项。

这段构造异步发送操作。继续往下看 stream_request(prompt) 和事件循环，才能看到响应如何被消费。文本增量可用于逐字展示，OutputItemDone 表示某一个输出项完整，Completed 标记这次响应完成。一条响应可以包含多个项。

传输遇到问题时，外层有 handle_response_stream_error 处理重试和取消。排查请求次数时，要区分连接失败后的再次尝试与工具执行后携带新证据发起的下一步。

第 3382 行的两根竖线围出异步闭包的参数。传进来的是一份指向提示内容的共享引用，模型信息和会话遥测等其余变量从外围取得。读这类函数可以先把用户能影响的输入圈出来。比如 T1 里用户把「下个里程碑」改成「发布时间」，先找 `prompt` 里的用户消息。假如问题原封不动，只是本步换了一档推理强度，就到第 3389 行查选项。即使两次请求在界面上看起来完全一样，底层传参仍然可能有差异。

拿到响应流后，在第 3439 行附近暂停。此时工具队列为空，`needs_follow_up` 为假，`active_item` 也为空。假设先收到一条助手消息，内容分两次送来，「我来查」和「项目笔记」。跟到第 4104 行，只有找到正在流式展示的项，才会进入里面的处理。对于助手消息，解析器拿到的是这一项的编号和本次增量。若下一条消息的开头接到了上一条气泡里，先看两段文字各自关联的项编号。用 T1 作为唯一的拼接依据，会把同一轮中的多条消息混在一起。

现在让普通函数调用 C1 到达。第 3839 行附近给某些自定义工具准备了一个处理参数增量的对象，遇到普通函数调用时却把它清空。再读第 4136 行的 `let Some`，没有该对象就跳过这次参数增量处理。由此做个预测，界面上完全没有「一点点拼出读取命令」的动画，仍可能在稍后收到完整的 C1。可以在第 3777 行检查传入的完整项，确认工具名和参数是否在场，再判断该往传输层还是路由层排查。

### 读到 open，远端是不是已经收到请求？

[`codex-rs/core/src/session/turn.rs` · 第 3397 行](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/core/src/session/turn.rs#L3397)

```rust
        let send = async {
            if interrupt_at_boundary {
                SamplingInterrupt::register(&sess, &turn_context, tool_cancellation).await?;
            }
            let mut opened = send.await?;
            opened.wait_for_output = wait_for_output;
            Ok(opened)
        };
```

把准备请求、开始等待、取得响应流、读完所有输出项分别记成四个时刻。Rust 的异步函数调用一般会先构造可被轮询的工作。这里先给打开响应的工作加跟踪信息，再包上与中断有关的处理。只在创建变量的位置开始计时，会把后面的调度等待也算进去。只在取得流后开始计时，又看不到建立连接的那段延迟。

用手指盖住 `send.await?` 之后的几行，假设这一步就失败。后面没有可配置的流，不能去寻找丢失的工具回执。再换一个故障点，让连接成功却在第一项完成前断开。此时打开阶段是成功的，问题发生在读取阶段。二者都可能表现为用户等了很久没看到回答，修复方向却不同。第一种先检查请求与传输，第二种还要检查上游已产生的项和本地已经消费的事件。

#### 推演 · 正常打开

1. [turn.rs L3384](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/core/src/session/turn.rs#L3384) **准备打开响应**　组装 prompt、模型设置与本次尝试的追踪上下文。
2. [turn.rs L3396](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/core/src/session/turn.rs#L3396) **绑定追踪跨度**　这时不能推断远端已经处理了请求。
3. [turn.rs L3401](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/core/src/session/turn.rs#L3401) **收到 opened**　异步等待返回成功，但到这里还没有读完整条流。
4. [turn.rs L3402](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/core/src/session/turn.rs#L3402) **写入等待策略**　把这次的等待要求带到后面的消费过程。

#### 推演 · 启用边界中断，注册失败

1. [turn.rs L3384](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/core/src/session/turn.rs#L3384) **同样的请求**　固定模型和 prompt，只改变本地中断注册的结果。
2. [turn.rs L3398](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/core/src/session/turn.rs#L3398) **需要注册**　外层异步块先处理这项条件。
3. [turn.rs L3399](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/core/src/session/turn.rs#L3399) **错误沿 ? 提前返回**　假设注册返回错误，本段不会继续执行下面的 send.await。不要把它归成模型回答格式错误。

**回到源码**　搜索同一函数内的 OutputItemAdded、OutputItemDone、OutputTextDelta 和 Completed。match 分支在文件中的排列顺序不代表收到事件的时间顺序。

<details>
<summary>想一想 · 模型在一段文字里写出「我将运行 cat NOTES.md」，会据此启动命令吗？</summary>

不会。普通文字只描述意图。沿这条直接调用路径，必须出现完整的结构化工具调用项并经过后续检查。

</details>

## 05 · 识别结构化调用

假设模型返回函数调用 exec_command，参数是 {"cmd":"cat NOTES.md"}，调用编号为 C1。

[`codex-rs/core/src/tools/router.rs` · 第 345 行](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/core/src/tools/router.rs#L345)

```rust
                Ok(Some(ToolCall {
                    tool_name,
                    call_id: call_id.as_str().into(),
                    payload: ToolPayload::Function {
                        arguments: arguments.clone(),
                    },
                    encrypted_function_args: encrypted_function_args.clone(),
                    native_call: retain_native_call.then(|| Arc::new(item.clone())),
                }))
```

从 OutputItemDone 进入 stream_events_utils.rs 的 handle_output_item_done，再跟进 build_tool_call。它按响应项类型做匹配。普通消息走 Ok(None)，这个函数调用会产生 Ok(Some(ToolCall))。

tool_name 说明要找哪个工具，call_id 标识这一次请求，payload 装着具体参数。即使连续调用两次 exec_command，读笔记的 C1 和读另一个文件的 C2 也各自有归属。这里仍保留参数字符串，后面的处理器才会按工具语义解析它。

工具名可能带命名空间。前几行仅在原名未注册、备选名匹配受信任工具等条件成立时，才使用兼容名称。能构造 ToolCall 还不能保证注册表里确实有这个工具。

把函数开头第 305 行和结尾第 352 行连起来看。传进来的是 `&ResponseItem`，路由只借用这个响应项。`match` 读到函数调用时，大括号中只列所需字段，两个点允许忽略其他字段。这样调用者还可以把原始项交给历史记录流程。新建的 `ToolCall` 需要在本函数返回之后继续流转，因此会复制自己要带走的参数。第 347 行先取调用编号的字符串视图，再转换成目标字段要求的类型。转换前后都可以用 C1 搜索日志。

第 352 行为什么还可能再复制一份完整项？把传给 `then` 的无参闭包读成「满足条件才计算」。回看第 336 行，注册信息要求原生审查，或者相应的外部工具声明了加密参数时，才有保留整项的理由。做一次对照，假定普通命令处理器没有这两种要求，C1 的 `native_call` 就是 `None`，但第 348 行构造的函数载荷仍然在。若把「没有额外保留原项」误作「没有参数」，就会把正常请求拦下来。

再往下读一个能暴露边界的变体。工具搜索分支在模式中直接写了 `Some(call_id)`，大括号后又要求执行方是客户端。两项都满足，才尝试把参数解析成搜索所需的形状。假设搜索交给服务端执行，它会落到第 374 行，本地无需再派一个搜索任务。如果明确由客户端执行且携带编号，却给了不合格式的搜索参数，第 361 行附近就可能返回错误。拿这两种结果和 C1 的成功构造作比较，给路由测试准备三条断言，分别核对没有本地工作、无法构造工作、得到待处理调用。

### 路由遇到重名工具，可以换一个试试吗？

[`codex-rs/core/src/tools/router.rs` · 第 327 行](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/core/src/tools/router.rs#L327)

```rust
                if let Some(alternate) = alternate
                    && self.registry.registered_tool(&tool_name).is_none()
                    && self
                        .registry
                        .registered_tool(&alternate)
                        .is_some_and(|tool| tool.is_trusted)
                {
                    tool_name = alternate;
                }
```

假设本地有一个工具，外部服务也提供了相近名称。看完候选名称生成逻辑后，沿 `alternate` 往下读。条件里有三道门，必须有候选、原名未注册、替代项已经注册且受信任。把其中任一条件删掉，都可能让同名工具在配置变化后发生意料外的替换。这里只讨论源代码为特定名称构造了候选的情况，并不支持任意模糊搜索。

做一次故障定位。模型输出里的工具名、解析后的工具名、注册表中实际处理器的完整名字，分别写在三列。观察最终进入载荷的 `call_id` 是否仍与原请求相同。名字的归一化可以改变查找路径，不能顺便更换回执编号。即使进入了构造成功的分支，参数依旧只是被拷贝过来的内容。想确认某个文件能不能读，还得继续追到具体实现与权限层。

#### 推演 · 原名已经注册

1. [router.rs L327](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/core/src/tools/router.rs#L327) **有候选替代项**　固定候选已受信任。
2. [router.rs L328](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/core/src/tools/router.rs#L328) **原名存在**　原名未注册这个条件为假，短路后不执行替换。
3. [router.rs L346](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/core/src/tools/router.rs#L346) **保留原工具名**　候选再可信也没有覆盖现有工具的优先权。
4. [router.rs L347](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/core/src/tools/router.rs#L347) **保留 C1**　名称与配对编号各自承担一种职责。

#### 推演 · 原名缺失且候选可信

1. [router.rs L328](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/core/src/tools/router.rs#L328) **原名缺失**　假设已找到适用候选，继续检查它的注册信息。
2. [router.rs L332](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/core/src/tools/router.rs#L332) **受信任检查通过**　仅仅候选名称相似并不足够。
3. [router.rs L334](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/core/src/tools/router.rs#L334) **改用候选名**　后续选择相应的注册信息。
4. [router.rs L349](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/core/src/tools/router.rs#L349) **参数原样进入载荷**　路由成功没有替代参数校验。

**回到源码**　盯住 call_id 从响应项复制进 ToolCall 的那一行。接下来再追踪它进入 ToolInvocation 和 AnyToolResult。

<details>
<summary>想一想 · 可以用工具名字作为唯一键，收到输出后填回同名调用吗？</summary>

同一种工具可以在一次响应中被请求多次，完成顺序也可能变化。按工具名关联会串结果，应使用各次调用自己的 ID。

</details>

## 06 · 记录请求，再安排执行

C1 已经进入历史。接下来才轮到运行时尝试执行它。

[`codex-rs/core/src/stream_events_utils.rs` · 第 380 行](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/core/src/stream_events_utils.rs#L380)

```rust
            record_completed_response_item(ctx.sess.as_ref(), ctx.step_context.as_ref(), &item)
                .await;

            let cancellation_token = ctx.cancellation_token.child_token();
            let runtime = ctx.tool_runtime.clone();
            let dispatch = |allowed: bool| -> InFlightFuture<'static> {
                if allowed && !cancellation_token.is_cancelled() {
                    Box::pin(runtime.handle_tool_call(call, cancellation_token))
                } else {
                    let output = ToolCallRuntime::aborted_before_dispatch(&call);
                    Box::pin(std::future::ready(Ok(
                        output.into_response(/*file_backed_tool_audio*/ false)
                    )))
                }
            };
```

先执行 record_completed_response_item，记录模型刚刚提交的调用。这里的 completed 描述模型输出项已经完整。命令是否启动、是否成功，还要往下看。

dispatch 接收能否派发的信号，并检查取消令牌。条件满足时它把 C1 交给 handle_tool_call，否则直接构造「派发前中止」的结果。这里的 allowed 负责当前响应能否继续派发，具体命令审批还在后面。

回到 session/turn.rs 第 3789 行，tool_future 进入 in_flight。这个异步对象让采样循环能继续处理后续事件。当前分支还会标记 needs_follow_up，要求后续模型步骤消费结果。

先把两个名字写在纸上，`item` 是模型给出的完整响应项，`call` 是上一站从中提取的执行请求。第 364 行把工具名、C1 和所属轮次 T1 交给调用跟踪逻辑。第 380 行借用原项做记录。走到第 387 行时，真正往运行时送的却是 `call`。如果把工具参数改成一段解析不了的内容，前两个观察点仍可能都有记录。要查原话和运行时理解的请求是否一致，可以分别在这两处展开参数，勿凭一条只列出工具名的日志判断。

第 385 行右边看似是一段马上执行的判断，其实在定义一个带参数的闭包。读到右花括号后，再往下找 `dispatch` 后面接圆括号的地方，那里才传入判定。正常路径会把持有的调用和取消令牌交出去，无法拿同一份已移交的调用再派发一次。把断点放在闭包定义处和内部两条返回路径上，应该看见前者先到，后两者只会命中其一。若 T1 一共提出两次调用，每次处理完整项都会建立自己的闭包。

两条返回路径一条可能等很久，一条已经有结果，为什么能放进同一个字段？查本文件第 232 行的类型别名。`dyn Future` 让不同实现都按一份异步接口使用，`Box` 把它们装进同一种指针，`Pin` 让需要稳定地址的异步状态留在原位。中止路径用 `ready` 把现成的结果也做成可等待的对象。这样外层只用一种收集方式。看到队列长度增加一，能推断多了一个要收取结果的对象，至于有多少命令实际启动，还得单独查处理器。

### 工具请求已经记下，用户这时说「别改了」会怎样？

[`codex-rs/core/src/stream_events_utils.rs` · 第 395 行](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/core/src/stream_events_utils.rs#L395)

```rust
            // Steer acceptance appends input under this lock. A buffered request
            // loses admission if the user steered while its response was settling.
            output.tool_future = Some(
                if ctx.step_context.turn.config.response_process_mode
                    == codex_config::config_toml::ResponseProcessMode::AfterCompleteResponse
                    && let Some(preempt) = &ctx.step_context.preempt
                {
                    let active = ctx.sess.active_turn.lock().await;
                    let running = active
                        .as_ref()
                        .and_then(|turn| turn.running_for(&ctx.step_context.turn));
                    dispatch(running.is_some_and(|running| {
                        !running.pending_input.has_user_input() && !preempt.is_cancelled()
                    }))
                } else {
                    dispatch(true)
                },
            );

            output.needs_follow_up = true;
```

用两条时间线看同一个 `call_id`。上面一条是流的时间线，模型已经交回完整调用项，历史里有 C1。下面一条是执行时间线，到此刻处理器可能还没开始。两个时间点之间允许出现新输入。把记录动作放在前面，既能保留模型究竟提议过什么，也给没有获准执行的提议留下返回原因的位置。

跟踪完整响应后处理、存在抢占标记的特定路径。代码持有活动轮次的锁，检查正在运行的轮次、用户输入与抢占状态，再把判定传给前面创建的闭包。闭包还会检查取消令牌。这样你能区分「没有获得执行机会」和「进程启动后被中断」。前者有一条立即准备好的回执，后者必须继续查运行时。另一条路径直接传入 true，仍受闭包里的取消检查约束。

#### 推演 · 无追加输入

1. [stream_events_utils.rs L380](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/core/src/stream_events_utils.rs#L380) **记下调用 C1**　请求可见，工具尚未因此执行。
2. [stream_events_utils.rs L407](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/core/src/stream_events_utils.rs#L407) **准入检查通过**　假设本轮仍在运行、队列空、未被抢占。
3. [stream_events_utils.rs L386](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/core/src/stream_events_utils.rs#L386) **取消检查通过**　检查的是此刻的取消令牌。
4. [stream_events_utils.rs L387](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/core/src/stream_events_utils.rs#L387) **创建工具 future**　进入可调度路径，还不能报执行成功。

#### 推演 · 收尾前追加了用户输入

1. [stream_events_utils.rs L380](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/core/src/stream_events_utils.rs#L380) **记下同一条 C1**　这个时刻与正常样例完全一样。
2. [stream_events_utils.rs L407](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/core/src/stream_events_utils.rs#L407) **发现排队输入**　在本例限定的分支里，传给闭包的是 false。
3. [stream_events_utils.rs L389](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/core/src/stream_events_utils.rs#L389) **派发前中止**　构造有编号的终止结果，没有调用真实处理器。
4. [stream_events_utils.rs L414](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/core/src/stream_events_utils.rs#L414) **需要后续处理**　下一步还有新证据和输入需要处理。不要把继续标志当作本次工具已执行。

**回到源码**　向下翻到第 414 行，再回到调用方看 needs_follow_up |= …。同一响应里后来的普通文本不会抹掉先前工具留下的继续标记。

<details>
<summary>想一想 · 日志里看见了 C1 的函数调用，就能告诉用户文件读成功了吗？</summary>

还不能。调用项只证明模型请求了读取。应检查 C1 的返回结果、进程是否结束、退出状态和实际输出。

</details>

## 07 · 决定并发，分派工具

如果还有 C2 要执行，是否一定要等 C1 完成？

[`codex-rs/core/src/tools/parallel.rs` · 第 347 行](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/core/src/tools/parallel.rs#L347)

```rust
                    let guard = if supports_parallel {
                        Either::Left(
                            lock.read()
                                .instrument(trace_span!("tool_dispatch.parallel_lock"))
                                .await,
                        )
                    } else {
                        Either::Right(
                            lock.write()
                                .instrument(trace_span!("tool_dispatch.exclusive_lock"))
                                .await,
                        )
                    };
```

先看 supports_parallel 的来源。ToolRouter 向注册表查询工具的并行能力，查不到就默认关闭。支持并行的任务申请共享读锁，其余任务申请独占写锁。同一把锁上，两个读者可以同时进入，写者必须独占。

这里的读锁描述的是调度关系，无法限制进程读写磁盘。exec_command 的处理器声明支持并行，具体能访问哪些路径仍由执行策略决定。若第二条命令依赖第一条的输出，模型就应该先等第一条的结果。

取得执行资格后，dispatch_tool_call_with_state 把参数、会话、取消令牌等一起交给注册表。tools/registry.rs 先查工具名、载荷类型，再经检查与钩子进入 handle_any_tool。未注册的名字会产生 RespondToModel 错误。

回到本文件第 59 行，锁的类型参数是 `()`，一对空括号。平常给数据加锁时会把数据放在锁里，这里却连一个文件名都没有。结合第 123 行和第 229 行看，每次新建工具运行时会创建这把锁，复制运行时引用的任务能拿到同一把。要验证两个调用能否相互阻挡，先确认它们是否共享这个对象。若你在测试中为 C1 和 C2 各自新建运行时，两边都能立即拿到独占锁，实验就没有测到预想的竞争。

再看第 347 行，Rust 要求 `if` 两边产出的值能归到同一类型，但读锁和写锁返回两种不同的守卫。`Either` 给两种结果各留了一个位置，每次只装其中一种。拿到的 `guard` 后面没有被用来读取数据，它活着的这段时间本身就有意义。手指从这里一路往下移，越过第 409 行执行派发的等待点，在第 412 行才看到主动释放。如果把释放移到派发之前，即便两次申请独占锁完全按先后顺序成功，处理器仍有机会同时运行。

最后做一道计数题。让 T1 先派出真正的 C1，再派一个名字拼错的 C2，两次都走进注册表，此时活动轮次一直存在。`registry.rs` 第 860 行先把调用计数加一，达到整数上限时会保持上限。第 865 行才查名字，稍后还要核对载荷类别。于是从零开始的调用计数已经变成二，真正进入处理器的却可能只有一次。要统计实际运行了多少条命令，可以对照处理器入口和进程启动记录，不能用这项计数直接换算。

### 等到锁了，为什么还没有进入处理器？

[`codex-rs/core/src/tools/parallel.rs` · 第 360 行](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/core/src/tools/parallel.rs#L360)

```rust
                    (guard, admission_started)
                }
                .or_cancel_tool(&invocation_cancellation_token)
                .await?;
                // A peer may have exhausted the account while this call waited for its slot.
                if session
                    .tool_start_denial()
                    .map_err(|error| FunctionCallError::Fatal(error.to_string()))?
                    .is_some()
                {
                    tracing::Span::current().record("aborted", true);
                    record_result_ready(&turn.sub_id, &dispatch_tool_name, &dispatch_call_id);
                    return Err(ToolDispatchError::Aborted(ToolAbort::BeforeDispatch));
                }
```

把同一把锁画在两个调用中间。假设 A 和 B 都可并行，它们能同时持有读锁。把 B 换成需要独占的实现，它就必须等 A 释放读锁。这里的读写字样说的是如何使用并发控制对象，不能据此给工具贴上「只读文件」或「可以写文件」的标签。即使只是查询，处理器也可能因共享状态要求独占。

现在给等待加一个细节。B 排队前检查正常，A 在工作期间耗尽了共享的会话工作预算。B 拿到锁时，它排队前看到的判断已经过时。源码在这一步重新检查启动条件。如果只记录处理器内部耗时，会完全漏掉这段等待和拒绝。排查慢调用时应分别记请求入队、锁可用、允许启动、处理完成，不能把所有空白都归到远端服务。

#### 推演 · 允许并行且可启动

1. [parallel.rs L347](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/core/src/tools/parallel.rs#L347) **supports_parallel 为真**　假设另一个共享调用仍然活跃，且没有挡在前面的独占等待者。
2. [parallel.rs L349](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/core/src/tools/parallel.rs#L349) **申请读锁**　两次调用可以共享准入锁。
3. [parallel.rs L366](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/core/src/tools/parallel.rs#L366) **再次检查启动限制**　本次没有得到拒绝原因，可以继续进入后续流程。

#### 推演 · 等待期间条件改变

1. [parallel.rs L355](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/core/src/tools/parallel.rs#L355) **申请独占锁**　先等已有调用退出。
2. [parallel.rs L363](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/core/src/tools/parallel.rs#L363) **等待正常结束**　取得锁本身没有报错。
3. [parallel.rs L368](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/core/src/tools/parallel.rs#L368) **检测到新的限制**　即使锁在手，启动条件也可能不再成立。
4. [parallel.rs L372](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/core/src/tools/parallel.rs#L372) **BeforeDispatch**　工具没有进入处理器，记录的是派发前中止。

**回到源码**　对照 tools/registry.rs 第 865、899 和 1230 行。查找工具、检查载荷、调用处理器是三个分开的动作。

<details>
<summary>想一想 · 如果模型杜撰了一个不存在的 read_anything，注册表会把这个名字当作命令执行吗？</summary>

不会。查找失败会返回可反馈给模型的错误，不会进入工具处理器。工具名和命令参数处于不同层次。

</details>

## 08 · 检查审批和沙箱

沿着 exec_command 的实现，追到真正启动进程之前的检查。

[`codex-rs/core/src/tools/orchestrator.rs` · 第 196 行](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/core/src/tools/orchestrator.rs#L196)

```rust
            ExecApprovalRequirement::Forbidden { reason } => {
                return Err(ToolError::Rejected(reason.clone()));
            }
            ExecApprovalRequirement::Skip { .. }
            | ExecApprovalRequirement::NeedsApproval { .. }
            | ExecApprovalRequirement::NeedsHumanApproval { .. } => {
                let action = tool
                    .approval_action(req, &tool_ctx.call_id)
                    .map_err(|err| {
                        ToolError::Rejected(format!("could not prepare approval action: {err}"))
                    })?;
                request_approval(tool, action, approval_context()).await?
            }
        };
```

从 ExecCommandHandler::handle_call 追到 unified_exec/process_manager.rs。它准备执行环境，计算审批要求，把命令请求交给 ToolOrchestrator。这里跟的是命令执行路径，其他类型的工具有各自的实现。

先看第 187 行。非严格自动审查时，Skip 可以直接通过这一阶段。下面的 Forbidden 会立刻拒绝。需要审批的分支会构造可供审查的动作，等待审批结果。严格自动审查开启时，Skip 也可能进入下方分支。

接着看 sandbox_override_for_first_attempt。已经审批只是决定首次执行边界的一个因素，还要参考请求权限和禁止读取的路径等。即使允许尝试读取，进程也可能被沙箱拒绝。是否能进一步申请权限，取决于拒绝类型和策略。

把 `requirement` 想成一张还没交给审查人的申请单。从第 156 行看起，工具可以自己给出要求，缺省时才执行 `unwrap_or_else` 中的计算。第 186 行的 `match` 借用这张申请单，按书写顺序找第一条符合条件的分支。第 199 至 201 行开头的竖线把几种模式合到一段代码里。即使走同一段代码，原来的要求也仍保存在审批上下文里。你可以在第 164 行核对这一点，看看本次申请是否明确要求人来决定。

让 C1 走一遍需要审批的路径，在第 203 行把它的调用编号同准备展示的动作放在一起看。紧接着的 `map_err` 只在准备失败时改写错误，后面的问号会把它提前送回调用者。若测试工具故意让这一步失败，第 207 行一次也不会执行。界面上虽然没有弹出审批框，你却不能推断这个项目允许命令自动通过。更不能从返回的 `Rejected` 猜出有人按过拒绝按钮。检查错误里有没有准备动作失败的说明，就能缩小范围。

如果准备成功，第 207 行还有第二个问号。顺着它往上找到第 184 行，成功时取的是决定来源，失败则沿原错误返回。现在只给通过这一关的 C1 继续单步，到第 356 行观察首次执行。假设把笔记名拼错，程序报告找不到文件。第 367 行判断的是特定的沙箱拒绝类型，没有对错误文本搜索「无法读取」几个字。先区分命令自身的输出、工具框架的错误和结构化的沙箱拒绝，再考虑下一步。对拼写错误，首先核对工作目录和相对路径更有用。

### 一张允许票会覆盖原来的读取禁区吗？

[`codex-rs/core/src/tools/orchestrator.rs` · 第 211 行](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/core/src/tools/orchestrator.rs#L211)

```rust
        // 2) First attempt under the selected sandbox.
        let has_denied_reads = file_system_sandbox_policy
            .has_denied_read_restrictions_for_convention(environment.executor_path_convention());
        let sandbox_override = sandbox_override_for_first_attempt(
            tool.sandbox_permissions(req),
            &requirement,
            has_denied_reads,
            /*already_approved*/ initial_approval_source.is_some(),
        );
```

先列出提案、审批结果、首次执行环境这三项。提案描述想运行什么，审批给出谁基于哪些条件同意，执行环境再决定进程实际能接触什么资源。只要把审批弹窗里的命令和实际权限配置混成一项，测试就很容易写成「点同意，预期命令必然成功」。这会漏掉最值得保护的负例。

在第二段代码里画出传给选择函数的四个输入。工具申请的权限、原有审批要求、是否存在禁止读取的限制、此前是否已批准，四者分别有自己的来源。用同一个命令换两个目录做纸面演练。即使批准来源相同，环境对目录的限制也可能不同。这个调用点只能证明选择函数收到了什么，无法仅凭函数名推出最终沙箱类型。要回答那一问，下一跳应看函数定义和执行尝试的结果。

#### 推演 · 策略明确禁止

1. [orchestrator.rs L196](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/core/src/tools/orchestrator.rs#L196) **命中 Forbidden**　策略已经拒绝这类操作。
2. [orchestrator.rs L197](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/core/src/tools/orchestrator.rs#L197) **立即返回拒绝**　不会向下组装审批提案，也没有第一次执行。

#### 推演 · 需审批，得到允许

1. [orchestrator.rs L203](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/core/src/tools/orchestrator.rs#L203) **生成审批动作**　本例假定能从请求和调用编号构造出合法动作。
2. [orchestrator.rs L207](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/core/src/tools/orchestrator.rs#L207) **获得审批决定**　假定审批成功返回。
3. [orchestrator.rs L212](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/core/src/tools/orchestrator.rs#L212) **查看禁止读取的限制**　从文件系统策略提取额外条件。
4. [orchestrator.rs L214](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/core/src/tools/orchestrator.rs#L214) **选择首次执行环境**　即使输入里有已经获批的标记，还要结合其他参数决定执行边界。

**回到源码**　第 214 行选择首次尝试的边界，第 356 行调用 run_attempt，第 367 行判断是否属于 SandboxErr::Denied。沿顺序逐个看。

<details>
<summary>想一想 · 用户批准了读取请求，是否就能回答「文件内容已确认」？</summary>

不能。批准解决能否尝试的问题。还要检查实际执行结果，例如文件是否存在、进程能否访问、输出是否完整。

</details>

## 09 · 让结果进入下一步

设 C1 正常结束，输出「周五发布，先跑回归」。模型何时能用上这条证据？

[`codex-rs/core/src/session/turn.rs` · 第 3278 行](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/core/src/session/turn.rs#L3278)

```rust
    while let Some(res) = in_flight.next().await {
        match res {
            Ok(envelope) => {
                mark_thread_memory_mode_polluted_if_external_context(
                    sess.as_ref(),
                    turn_context.as_ref(),
                    &envelope.item,
                )
                .await;
                sess.record_step_items(step_context, vec![envelope], tool_cancellation)
                    .await;
            }
```

工具处理器返回后，handle_any_tool 把结果和原 call_id 包进 AnyToolResult。普通函数调用的结果会转换成模型能理解的输出项。对可恢复的派发错误，failure_response 也可携带原 call_id 和错误说明。

回到采样循环。in_flight 使用 FuturesOrdered，任务可以并发运行，结果按入队顺序取出。在第 4272 行，已取出的结果和剩余任务合成一个流，交给这里的 drain_in_flight 逐项处理。后完成的 C1 可能让先完成的 C2 等一等。

record_step_items 把输出送入历史记录流程。下一次 SamplingInput::capture 会拿到更新后的历史，模型才能把 C1 的请求和结果读到一起。只把工具输出打印到终端，无法完成这个步骤。

第 3278 行把等待和匹配写在了一起。可以先盖住里面的 `match`，只读外层的 `while let`。等下一项时暂时没有结果，异步任务可以让出执行机会。等到明确得到 `None`，这个结果流才走完。假设队列里只有 C1，第一次得到 `Some` 后还要再检查一次流是否结束。这个循环里找不到第二次向模型提问的语句，它所做的是把本次采样留下的工作逐项收干净。记得再做一次没有任何工具调用的对照，这时循环体一次都不用进入，后面仍然可以处理模型给出的文本。

把里面的 `match` 打开，比较第 3284 行和第 3287 行。前者通过引用查看封装中的响应项，后者把整个封装移进一个只有一项的向量。为什么不只传「周五发布」这几个字？到 `session/inject.rs` 第 381 行继续跟，再跳到 `session/mod.rs` 第 4622 行。普通函数输出还能带有历史截断预算，已有工具专用预算就保留，缺失时才按模型策略补上。调用编号、内容、附带的记录信息各有用途。调试大文件只显示一部分时，可以先对照原始输出和进入历史时携带的预算。

再给这段代码喂一个刻意制造的故障。假定处理器名称存在，但调用的载荷类别与它不兼容。`tools/registry.rs` 第 899 行附近把这种错误归为 `Fatal`，经过 `tools/parallel.rs` 第 174 行会沿错误路径返回。如果这样的结果到达本段第 3291 行，程序会调用 `error_or_panic`。启用调试断言时会触发 `panic`，关闭时记录错误。这一次没有可传给第 3287 行的回执。复查 T1 时，若只有调用却始终找不到对应输出，就要查错误分支，不能凭空给 C1 补一份成功文本。

### 两个工具都完成了，为什么历史只出现一条？

[`codex-rs/core/src/session/turn.rs` · 第 4272 行](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/core/src/session/turn.rs#L4272)

```rust
        let mut outputs = futures::stream::iter(completed_tools).chain(in_flight);
        drain_in_flight(
            &mut outputs,
            Arc::clone(&sess),
            &step_context,
            tool_cancellation,
        )
        .await;
```

同时画三行，分别表示进程完成的时刻、可按顺序取走的时刻、写入步骤历史结束的时刻。若 B 在 20 毫秒完成，A 在 200 毫秒完成，而它们按 A、B 加入有序队列，那么 100 毫秒时 B 已经做完，但不能据此推断历史里已有 B。等到 A 出来后，即使 B 已经可以取走，记录 A 的过程本身也可能暂时停在异步等待点。

这次从调用方往回看。合并流先枚举已经收集的完成项，才接着轮询还挂在执行队列里的部分。进入循环后，每个正常返回的封装先经过外部上下文标记逻辑，再走记录路径。`Ok(envelope)` 只说明拿到了可以交回的项，项里完全可能是一条工具失败的说明。把失败回执如实带到下一步，模型才有机会调整方案。

#### 推演 · 已有 A，B 仍在队列

1. [turn.rs L4272](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/core/src/session/turn.rs#L4272) **接上两个来源**　假设 A 已进入 completed_tools，B 仍在后半段。
2. [turn.rs L3278](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/core/src/session/turn.rs#L3278) **先得到 A**　合并流先枚举已收集结果。
3. [turn.rs L3287](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/core/src/session/turn.rs#L3287) **写入 A**　这里也要等待记录工作完成。
4. [turn.rs L3278](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/core/src/session/turn.rs#L3278) **再等 B**　是否马上拿到 B，取决于剩余队列的状态。

#### 推演 · 只有一条失败回执

1. [turn.rs L4272](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/core/src/session/turn.rs#L4272) **已有一条工具拒绝信息**　假定拒绝已被封装为正常返回项，剩余队列为空。
2. [turn.rs L3280](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/core/src/session/turn.rs#L3280) **外层仍然是 Ok**　获得工具返回项与工具达成目标是两个判断。
3. [turn.rs L3287](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/core/src/session/turn.rs#L3287) **写入拒绝原因**　下一次模型请求能看到失败证据。
4. [turn.rs L3278](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/core/src/session/turn.rs#L3278) **流结束**　无更多项，本次收集结束。

**回到源码**　跳到 session/inject.rs 的 record_step_items，注意 HistorySource::Tool。工具输出有自己的来源，即便内容看起来像一句指令，也应作为工具数据处理。

<details>
<summary>想一想 · 工具报「文件不存在」时，直接把这条错误从历史中丢掉会怎样？</summary>

下一步将失去失败原因，模型可能重复相同操作。可恢复错误也应与原调用配对。不可恢复的 Fatal 则有独立错误路径。

</details>

## 10 · 判断是否继续采样

C1 的结果已经写入历史。是立即结束，还是再问模型一次？

[`codex-rs/core/src/session/turn.rs` · 第 925 行](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/core/src/session/turn.rs#L925)

```rust
                // Self-stop suppresses the tool follow-up. Fresh input still runs after compaction.
                let model_needs_follow_up = model_needs_follow_up && !worker_self_stop;
                let needs_follow_up = model_needs_follow_up || has_pending_input || resume_prompt;
                let token_limit_reached = token_status.token_limit_reached;

                super::async_compaction::maybe_start(
                    &sess,
                    &step_context,
                    &world_state,
                    if needs_follow_up {
                        CompactionPhase::MidTurn
                    } else {
                        CompactionPhase::PostTurn
```

这段代码位于常规的采样成功路径。model_needs_follow_up 来自本次响应，工具请求会把它置为真。工作代理主动停止时可以压下这个信号。即使如此，只要有新输入等候，或先前保留的交互需要恢复，仍可能继续。

第一次采样给出 C1，读取结果回填，继续标记为真。循环回到第 830 行，第二次采样看到了文件内容，模型现在可以回答「周五发布，发布前先跑回归测试」。整个过程依旧属于 T1。

假设没有新输入，也没有待恢复的交互，第二次的三个信号都为假。往下看第 1059 行，停止钩子还有机会附带新提示让任务继续。上下文是否需要压缩则另看 token_status。

把视线从第 927 行向下移一行，注意 `token_limit_reached` 单独占了一个变量。现在把 T1 重演两次，都请求读取同一个文件，一次只返回短短的发布提示，另一次把几千行旧日志也一并交回。两次都要让模型消费 C1，所以可以有相同的继续信号，剩余上下文空间却可能完全不同。要定位第二次为什么迟迟没向模型发出请求，先去第 945 行附近找本轮用量、压缩范围和阈值的跟踪字段。

看第 934 行，`if` 在参数列表里面有返回值。需要下一步时选轮次中途阶段，否则选轮次结束阶段，选出的值被传给 `maybe_start`。传递阶段本身并不保证刚刚完成了一次压缩。继续读到第 977 行，有后续工作时还会尝试取一份已经准备好的候选结果。为了单独看清它的作用，假设开启自动压缩，没有额外的窗口重置请求。即使当前用量还没到线，只要仍需继续且拿到了候选，第 989 行也能让程序进入窗口切换逻辑。

用短笔记作参照，先假定没到线也没有候选，再让长日志那组达到阈值。后者进入第 1003 行，必要时可在前台尝试压缩。若返回 `Ok(true)` 且仍要继续，在相关钩子未提前结束任务的情况下，第 1040 行就能回到循环开头。假如你只给第 1175 行下了一个断点，这次重新采样可能从眼前漏过去。更可靠的做法是同时观察第 830 行的历史快照和第 1003 行的压缩结果，检查 T1 仍需要依据的发布条件是否能在新输入里找到。

### 一个 false 究竟能省掉哪一步？

[`codex-rs/core/src/session/turn.rs` · 第 1059 行](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/core/src/session/turn.rs#L1059)

```rust
                if !needs_follow_up {
                    last_agent_message.clone_from(&completion_hooks.last_assistant_message);
                    let stop_outcome = completion_hooks
                        .run_stop(&sess, &step_context, stop_hook_active)
                        .await;
                    let after_stop = work.after_stop_hook()?;
                    if after_stop.is_finished() {
                        return completion_hooks
                            .finish(&sess, &step_context, stop_hook_active, work.take_answer())
                            .await;
                    }
                    if after_stop.should_return(&stop_outcome) {
                        return Ok(work.take_answer());
                    }
```

在纸上把 `model_needs_follow_up` 先算一次，再参与下一行的逻辑或。假设模型要求继续，但子任务也请求自行停止。第一行会压掉工具后续。若这时又来了一条用户输入，第二行仍可重新得到真。将自停放到整个表达式最外面会把新输入一起屏蔽，两种写法只差一对括号，行为却完全不同。

再将三个信号都清零。此时并没有一条直接把最终文本送出进程的指令。沿着 `!needs_follow_up` 继续，代码会把最新回答交给收尾流程，运行停止钩子，再看工作状态。检查日志时先标清求值层次，别把「进入结束检查」统计为「结束成功」。实际运行还要考虑压缩、取消和不同任务来源的特例，本实验固定这些外部条件。

#### 推演 · 自停后收到新输入

1. [turn.rs L926](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/core/src/session/turn.rs#L926) **工具后续变成 false**　模型曾要求继续，自停压掉了这个信号。
2. [turn.rs L927](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/core/src/session/turn.rs#L927) **队列令总条件为 true**　新问题仍然有效，假定没有恢复提示。
3. [turn.rs L935](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/core/src/session/turn.rs#L935) **选择 MidTurn**　这里选的是传给压缩逻辑的阶段，不能据此断言已经压缩。

#### 推演 · 没有待处理事项

1. [turn.rs L927](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/core/src/session/turn.rs#L927) **三个信号均为 false**　当前采样无需通常的后续动作。
2. [turn.rs L937](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/core/src/session/turn.rs#L937) **选择 PostTurn**　假设其余流程允许进入停止检查。
3. [turn.rs L1062](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/core/src/session/turn.rs#L1062) **运行停止钩子**　此时钩子有机会影响后续行为。
4. [turn.rs L1065](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/core/src/session/turn.rs#L1065) **读取新的工作状态**　是否完成要看钩子之后的状态，不能事先填好终态事件。

**回到源码**　在第 4094 行还能找到 end_turn 为 false 时设置继续标记的逻辑。工具调用是常见原因，实际代码还要处理其他来源。

<details>
<summary>想一想 · 第二次只返回了文本，这时用户又追加了「顺便告诉我日期」。为何可能还有第三次采样？</summary>

如果新输入被当前轮接收，has_pending_input 就可能为真。即使 model_needs_follow_up 为假，逻辑或的结果依然为真。

</details>

## 11 · 确认整轮的终态

从模型的一条完成事件，走到客户端可以核对的整轮结果。

[`codex-rs/core/src/tasks/mod.rs` · 第 957 行](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/core/src/tasks/mod.rs#L957)

```rust
            let error = turn_context.terminal_error.lock().await.clone();
            self.emit_turn_stop_lifecycle(turn_context.extension_data.as_ref())
                .await;
            EventMsg::TurnComplete(TurnCompleteEvent {
                root_turn_id: Some(turn_context.root_turn_id()),
                turn_id: turn_context.sub_id.clone(),
                client_turn_id: turn_context.client_turn_id.clone(),
                last_agent_message,
                error,
                started_at,
                completed_at,
                duration_ms,
                time_to_first_token_ms,
            })
```

run_turn 返回后，任务层通过 finish_attempt 尝试收尾。用户可能恰好在保存会话记录时发来补充输入。try_finish_turn 会在锁内再次检查当前轮和队列，符合继续条件就返回 ControlFlow::Continue，避免刚接收的输入被漏掉。

正常收尾路径构造 TurnComplete，带上轮次 ID、最后一条代理消息、可能的错误和耗时等信息。中断路径则可能生成 TurnAborted。客户端要核对事件属于哪个 turn，再看 error 和消息内容。

现在复盘 T1。第一条模型响应提出 C1，命令产生证据，第二条模型响应生成回答。在这个假设下有两次响应完成、一次工具调用、一个轮次终态。写自己的 harness 时，可以先用日志检查这三个数字。

读第 960 行时先分清内外两层括号。里面构造的是带字段的轮次结果，外面把它装进统一事件类型，便于接收方按事件种类匹配。第 961 至 963 行挨着三个编号，分别指向根轮次、本次轮次和客户端提供的标识。对这次直接提问，先用 `turn_id` 找到 T1，再沿 T1 的工具记录找 C1。结束事件没有逐条列出调用编号。如果把它同最近一次工具返回直接配对，当另一个任务也在运行时就可能引用错误的笔记。

再看最后四个时间字段。第 914 行读取的开始时间按秒表示，耗时却以毫秒计。跟到 `turn_timing.rs` 第 233 行，取得结束时刻后，代码用记录下来的计时点算时间差。假设 T1 在某一秒开始后的第 850 毫秒启动，下一秒的第 150 毫秒结束。两个整秒时间戳之差是一秒，实际经过的时间只有三百毫秒。若用前者推测 C1 很慢，就先在单位和精度上出了错。整轮耗时还包含采样等其他工作，分析命令本身需要它自己的计时记录。

最后给第 974 行和第 992 行各放一个断点。普通用户轮次先处理差异，再发送结束事件，随后还有清理活动状态、尝试刷新会话记录等工作。中间第 981 行那次单独发送针对私有审查任务，两条发送路径的条件相反。同一次调用走到这里，T1 不会因此给客户端发两份完成通知。假如运行时已经见到回答，重启后却找不到最后一条事件，值得检查后面的刷新警告。收到事件能证明消息到达，持久化是否完成还需要另外核实。

### 收到了 TurnComplete，还需要看 error 吗？

[`codex-rs/core/src/tasks/mod.rs` · 第 936 行](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/core/src/tasks/mod.rs#L936)

```rust
        let event = if let Some((reason, error)) = abort {
            if reason == TurnAbortReason::Interrupted {
                run_turn_interrupt_hooks(self, &turn_context, &turn_state).await;
            }
            self.emit_turn_abort_lifecycle(reason.clone(), turn_context.extension_data.as_ref())
                .await;
            EventMsg::TurnAborted(TurnAbortedEvent {
                root_turn_id: Some(turn_context.root_turn_id()),
                turn_id: Some(turn_context.sub_id.clone()),
                client_turn_id: turn_context.client_turn_id.clone(),
                reason,
                error,
                started_at,
                completed_at,
                duration_ms,
            })
        } else {
```

把用户端的成功条件写成一小张表。第一列标明事件属于哪一轮，第二列判断是被中止还是走到正常收尾分支，第三列记录附带的错误，最后一列放业务证据。假如用户要求真的改文件，即使前三列全都符合预期，也还需要文件差异和相应检查结果。反过来，用户在写完后按下中断，第四列可能已经有了真实修改。

比较两段代码使用的字段。中止路径保存原因，遇到用户中断还会运行对应钩子。另一条路径在造事件前读取任务结束时记录的错误，并把它与最后一条助手消息一起放进事件。一个只看最后文本的消费者，会漏掉中止与错误。一个只看事件名的消费者，会把带错误的收尾也报成成功。显示层应保留这些事实，是否允许继续部署再由验收逻辑单独判断。

#### 推演 · 收尾时携带错误

1. [mod.rs L957](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/core/src/tasks/mod.rs#L957) **读到任务结束时记录的错误**　假设本轮走到非中止分支，但 terminal_error 里有内容。
2. [mod.rs L960](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/core/src/tasks/mod.rs#L960) **构造 TurnComplete**　事件名说明走到了这一段收尾逻辑。
3. [mod.rs L965](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/core/src/tasks/mod.rs#L965) **error 仍有值**　界面需要展示错误，不能只显示最后一句助手消息。

#### 推演 · 用户手动中断

1. [mod.rs L936](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/core/src/tasks/mod.rs#L936) **存在 abort**　走向另一个分支。
2. [mod.rs L938](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/core/src/tasks/mod.rs#L938) **运行中断钩子**　这里假设原因确实是 Interrupted。
3. [mod.rs L942](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/core/src/tasks/mod.rs#L942) **构造 TurnAborted**　带上原因、错误和时间，后续可按轮次核实已经发生的副作用。

**回到源码**　把第 697 行的继续检查与第 960 行的 TurnComplete 对照着读。事件发出的位置更靠后，还要经过 finish_turn_diff。

<details>
<summary>想一想 · 收到 TurnComplete 就能直接在界面上显示「任务成功」吗？</summary>

不能只看事件名。TurnComplete 可以带 error，last_agent_message 也可能为空。即便系统没有报错，任务是否达成还需要用输出和证据判断。

</details>

## 12 · 发一句 Hi，怎样追踪它去了哪里？

终端里只敲两个字母，服务端却已经创建了一串编号。用这条最短的消息，找出提交回执、模型响应和任务结束分别发生在哪儿。

[`codex-rs/app-server/src/request_processors/turn_processor.rs` · 第 916 行](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/app-server/src/request_processors/turn_processor.rs#L916)

```rust
        self.outgoing
            .record_request_turn_id(&request_id, &turn_id)
            .await;
        let turn = Turn {
            id: turn_id,
            client_turn_id: None,
            root_turn_id: Some(root_turn_id),
            items: vec![],
            items_view: TurnItemsView::NotLoaded,
            error: None,
            status: TurnStatus::InProgress,
            started_at: None,
            completed_at: None,
            duration_ms: None,
        };
```

打开一个空闲线程，发出 `Hi`。假设这次只得到一句问候，没有工具、重试和其他输入。先做一个预测，客户端收到启动成功的回信时，回信里会有模型写出的第一句话吗？沿着下面这段构造返回值的代码，从最靠近用户的一层往回找。

先到 `tui/src/app/user_turn_submission.rs` 看 `try_submit_user_turn`。它把输入交给应用服务客户端。服务端在当前文件的 `turn_start` 校验请求，再进入 `turn_start_inner`。往上翻到第 847 行，`start_or_steer_turn` 把用户输入和设置、附加上下文、跟踪信息一起交给核心层。

把每个编号写在不同的纸条上。线程编号标识这段会话。请求编号用来回答客户端刚发来的那条请求。轮次编号标识这一次工作。这里的 `record_request_turn_id` 把后两者关联起来。即使下一条消息仍属于同一个线程，定位它时也不必靠正文或时间猜测。

注意 `items` 是空数组，旁边的 `items_view` 标明这份回执没有加载条目，状态仍为进行中。此处空数组不能证明模型没有输出。真正的问候要沿另一条路径找。从 `core/src/session/turn.rs` 的 `run_turn` 进入采样，在 `try_run_sampling_request` 中看文本增量和响应完成事件，再去 `core/src/tasks/mod.rs` 的 `try_finish_turn` 查轮次终态。

假设用户在回复过程中又发了一句「用中文」。回到本函数第 875 行，分清 `Started` 与 `Steered` 两个结果。后者意味着这次提交被接到已有轮次。于是两条客户端请求有可能指向同一轮工作。只数输入框按下回车的次数，会把这段执行轨迹看成两轮。

要追到内部调度，再去 `core/src/session/handlers.rs` 找 `submission_dispatch_span`。这段代码把提交编号和操作类型放进跟踪记录，还会尝试接上上游的跟踪上下文。若上游上下文无效，它可以记录警告。用标识串起各层事件，通常不需要把用户的整段输入复制进诊断信息。

排查一次没有回音的问候，可以按编号分段定位。没有启动回执，先查连接和提交结果。已有轮次编号，去追同一轮的事件。若有文字但没有正常终态，再查中断、错误或仍在处理的工作。断线时核心层可能已经接受了输入，重新提交之前先核对线程状态。

### 两个请求共用一个轮次，客户端该更新哪张卡？

[`codex-rs/app-server/src/request_processors/turn_processor.rs` · 第 875 行](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/app-server/src/request_processors/turn_processor.rs#L875)

```rust
        let (turn_id, root_turn_id, started) = match submission {
            TurnInputSubmission::Accepted => {
                return Err(internal_error(
                    "user input unexpectedly returned agent acceptance".to_string(),
                ));
            }
            TurnInputSubmission::Started {
                turn_id,
                root_turn_id,
                ..
            } => (turn_id, root_turn_id, true),
            TurnInputSubmission::Steered {
                turn_id,
                root_turn_id,
                ..
            } => (turn_id, root_turn_id, false),
```

准备两张便签，分别写 R1 和 R2。第一张是「Hi」，第二张是「请用中文」。假设 R1 得到了 T1。R2 到达时，若 T1 仍可接收输入，路由可能把新要求交给 T1。若 T1 已经结束，新要求可能启动 T2。两次都要给请求方回信，因此响应条数不等于新建轮次的数量。

看 `match` 的最后一个布尔值。它回答的是有没有新启动工作。往下追会发现，带输入且确实启动的情形还会检查环境配置，决定是否发起记忆启动任务。再往下，两条路径都能进入请求与轮次的关联记录。客户端若用请求号作为对话卡片的唯一主键，就会把同一轮的两个入口渲染成两份进度。

#### 推演 · R2 新开 T2

1. [turn_processor.rs L881](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/app-server/src/request_processors/turn_processor.rs#L881) **Started**　本次请求启动新轮次。
2. [turn_processor.rs L885](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/app-server/src/request_processors/turn_processor.rs#L885) **started = true**　解出轮次和根轮次，并记下新启动事实。
3. [turn_processor.rs L917](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/app-server/src/request_processors/turn_processor.rs#L917) **R2 → T2**　建立请求与轮次的联系。
4. [turn_processor.rs L926](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/app-server/src/request_processors/turn_processor.rs#L926) **InProgress**　返回的卡片仍处于执行中。

#### 推演 · R2 追加到 T1

1. [turn_processor.rs L886](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/app-server/src/request_processors/turn_processor.rs#L886) **Steered**　旧轮次接收了这条输入。
2. [turn_processor.rs L890](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/app-server/src/request_processors/turn_processor.rs#L890) **started = false**　这条路径不满足需要新启动的条件。
3. [turn_processor.rs L917](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/app-server/src/request_processors/turn_processor.rs#L917) **R2 → T1**　两个请求可以共同指向 T1。
4. [turn_processor.rs L924](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/app-server/src/request_processors/turn_processor.rs#L924) **项目尚未加载**　响应里的空列表无法证明先前没有任何消息。

**回到源码**　把第 917 行和第 926 行连起来读。前者提供后续追踪的线索，后者告诉你这份回信描述的是哪个阶段。

<details>
<summary>想一想 · 连续发两次相同的 Hi，怎么区分新开一轮和向当前轮补充输入？</summary>

对照两次请求各自的路由结果及返回的轮次编号。若第二次被接到原轮次，两条请求可以共享一个轮次编号。若第一次已经结束，第二次成功开启了新工作，就应观察到新的轮次编号。正文完全相同也不影响这项核对。

</details>

## 13 · 系统提示与项目指令怎样合到一起？

用户只输入「按惯例写摘要」。模型怎么知道团队要求注明回归状态？先把基础指令、项目约定和这次任务分开追踪。

[`codex-rs/core/src/session/mod.rs` · 第 1150 行](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/core/src/session/mod.rs#L1150)

```rust
        let base_instructions = config
            .base_instructions
            .clone()
            .or_else(|| conversation_history.get_base_instructions().map(|s| s.text))
            .unwrap_or_else(|| render_model_instructions(&model_info));
```

假设团队在仓库根目录写了一条约定「发布摘要必须标记回归状态」，客户端子目录还写了一条「写清测试覆盖的平台」。现在从客户端目录开始工作。你在输入框里看不到这两句，模型却有机会在第一步就考虑它们。先别急着去找一整段拼好的系统提示。

片段首先处理**基础指令的来源**。配置显式提供了内容就采用配置。没有时尝试取会话历史带来的基础指令，再缺少才根据模型信息渲染默认指令。这里几个候选经过选择后得到一份基础文本。项目文件的查找由另一段代码负责。

顺着 `core/src/agents_md.rs` 的 `load_project_instructions` 看。它先检查项目的信任状态和文档预算。按默认项目根标记找到仓库后，沿仓库根到当前目录逐层选择说明。某一层先看 `AGENTS.override.md`，再看 `AGENTS.md` 和配置的后备名称。同一层的两份说明不会因为都存在就一起拼入。

给根目录的说明加一大段过期变更记录，故意让它耗尽文档额度。`read_agents_md` 按字节扣减同一环境里的剩余预算。后面的文件可能只读到一部分，甚至被跳过。目录上有这份文档，模型这一步却未必能看到其中的关键句。排查时要找实际选中的路径和加载警告。

回到 `core/src/session/mod.rs` 第 5426 行附近，项目说明加载与工具准备会在这里汇合。再看 `top_level_instructions` 和 `core/src/session/turn.rs` 的 `build_prompt`。在使用增量工具的窗口里，指令和工具声明可以随历史携带。只查请求顶层的一个字段，容易低估实际输入。

试着做一次单变量对照。保留相同配置与模型，分别从仓库根和客户端子目录重新发现项目说明。先在纸上列出每层可能选中的文件，再比对 `LoadedAgentsMd` 的来源信息。比较最终措辞只能看到差异，比较来源才能指出多出来的约定从哪里进入。

最后把用户原话放回去。项目约定能告诉模型摘要要写哪些项目，却不能替代回归报告。假如模型知道必须注明状态，又没有证据说明测试通过，一份合格的草稿应写「状态待核实」。如果它直接写了「全部通过」，要分别排查约定是否送达、工具是否查询到结果、模型是否准确采用了证据。

### 恢复旧线程和派生新线程，会继承相同的一切吗？

[`codex-rs/core/src/session/mod.rs` · 第 1156 行](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/core/src/session/mod.rs#L1156)

```rust
        // A fork records its initial catalog in the new thread's creation metadata.
        let dynamic_tools = if dynamic_tools.is_empty()
            && matches!(conversation_history, InitialHistory::Forked(_))
        {
            conversation_history.get_dynamic_tools().unwrap_or_default()
        } else {
            dynamic_tools
        };
```

拿一张表分开填基础指令与动态工具。基础指令是一项具有候选来源的文本，`or_else` 只在前面的候选缺失时才需要求值。动态工具是一组能力描述，代码先看调用者这次有没有提供工具，再检查历史的种类。两项都从历史中取过值，不代表它们共享同一套继承规则。

做一次单变量实验。保持父线程中保存的工具列表为 A、B，子线程请求先不传工具，然后显式传入 C。阅读代码时留意有没有合并两份列表的语句。若界面到了子线程仍展示 A、B、C，先检查是不是前端把旧目录拼接在新目录后面，再追实际请求。历史里能回忆起一个工具也不能让它重新获得执行权限。

#### 推演 · 派生线程，未给工具

1. [mod.rs L1153](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/core/src/session/mod.rs#L1153) **读取历史基础指令**　假定配置未显式覆盖，历史中有可用文本。
2. [mod.rs L1157](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/core/src/session/mod.rs#L1157) **新列表为空**　还要确认历史种类。
3. [mod.rs L1158](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/core/src/session/mod.rs#L1158) **命中 Forked**　这是从已有对话派生的新线程。
4. [mod.rs L1160](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/core/src/session/mod.rs#L1160) **取得 A、B**　本例中父线程保存了这两项。取不到时才使用缺省列表。

#### 推演 · 派生线程，给了 C

1. [mod.rs L1153](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/core/src/session/mod.rs#L1153) **同一份历史指令**　保持文本来源不变。
2. [mod.rs L1157](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/core/src/session/mod.rs#L1157) **新列表非空**　不满足沿用目录的条件。
3. [mod.rs L1162](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/core/src/session/mod.rs#L1162) **保留 C**　本段看不到把 A、B 并入 C 的逻辑。

**回到源码**　第 1153 行的回退只在前一个候选缺失时执行。把「选择基础文本」和「另行加载目录约定」标在两条线上，再看它们在哪里参与请求。

<details>
<summary>想一想 · 恢复旧会话后修改了项目里的 AGENTS.md，为什么只看这里的五行答不出模型会收到什么？</summary>

这五行只选择基础指令。还要检查工作目录和项目文档的发现、预算、实际加载时机，以及当前窗口如何携带说明。恢复的历史、最新项目文件和这一步请求是三份需要分别核对的材料。

</details>

## 14 · 输入 @ 文件名，模型读到的是路径还是图片？

在终端的文件候选列表里选中 NOTES.md，再选中一张回归截图。两个动作看起来几乎一样，进入草稿的数据却有很大区别。

[`codex-rs/tui/src/bottom_pane/chat_composer.rs` · 第 2664 行](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/tui/src/bottom_pane/chat_composer.rs#L2664)

```rust
        if Self::is_image_path(selected_path) && full_path.is_file() {
            match image::image_dimensions(&full_path) {
                Ok((width, height)) => {
                    tracing::debug!("selected image dimensions={}x{}", width, height);
                    let start_idx = token_range.start;
                    self.draft.textarea.replace_range(token_range, "");
                    self.draft.textarea.set_cursor(start_idx);
                    self.attach_image(full_path);
                    self.advance_past_completion_separator();
                }
                Err(err) => {
                    tracing::trace!("image dimensions lookup failed: {err}");
                    self.insert_selected_path(token_range, selected_path);
                }
            }
```

请先限定入口。这里追的是终端界面里从文件候选列表完成选择的操作。手动敲一段带 `@` 的普通文字、选中某个插件或在其他客户端上传附件，可能走别的代码。只凭最终屏幕上出现了文件名，无法判断走了哪条路径。

先选 `NOTES.md`。普通文档会走片段之后的 `insert_selected_path`。去第 2951 行看，程序替换的是光标所在的那一小段输入，必要时为带空格的路径加引号。假设草稿里还放了一大段粘贴文字，其他位置的占位元素也得保留下来。这里做的是输入编辑，尚未读出笔记正文。

再选 `report.png`。先判断路径是否像图片，目标是否为文件。随后尝试获得图片尺寸。成功时清掉当前补全词，把光标移回插入点，再调用 `attach_image`。到这一步，图片有了附件身份。读取尺寸只能说明能辨认一部分图像信息，完整内容仍可能在后面加载失败。

沿 `user-input/src/resolved_user_input.rs` 的 `ResolvedUserInput::from_client` 看处理本地图片的一条路径。它尝试读取字节，成功或失败都带着原路径继续传递。到 `into_message`，文本和图像有不同的内容项，本地图片还可以根据准备策略立即处理或延后准备。最终请求还要考虑模型支持的输入类型。

做一个不需要真的损坏文件的反例推演。假设候选项名叫 `report.png`，实际内容却是一段普通文字。第 2665 行获取尺寸失败，就会执行下面的路径插入分支。用户看到了文件名，程序却没有通过这条路径添加图片附件。此时追查视觉识别能力还太早。

读源码时可以找同一模块里的 `attach_image_and_submit_includes_local_image_paths`。它关注提交后是否带上本地图片路径。再问自己，这个断言能否证明截图里的测试真的通过？界面级测试覆盖了附件交接，识别内容和核对版本还需要另一层证据。

给定同一项任务「依据笔记与截图说明是否能发布」，应当分别找两份证据。普通笔记要确认正文是否已经通过其他上下文或工具进入请求。图片要确认附件实际可用、包含要看的区域，并能对应本次构建。截图里的绿色标记也可能属于上一次运行。

### 选中一张 png 之后，为什么路径还留在输入框？

[`codex-rs/tui/src/bottom_pane/chat_composer.rs` · 第 2656 行](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/tui/src/bottom_pane/chat_composer.rs#L2656)

```rust
    fn insert_selected_file_path(
        &mut self,
        token_range: Range<usize>,
        selected_path: &str,
        full_path: PathBuf,
    ) {
        let started_edit = self.begin_direct_edit();
        let token_range = self.separate_completion_from_adjacent_element(token_range);
```

把输入框看成包含普通文本和附件的草稿。选中候选时先定位要替换的区间，同时持有展示路径与实际定位文件用的完整路径。相邻位置可能还有其他附件，修改区间前先处理边界。若在文本中简单搜索并删除第一次出现的文件名，用户在句首提到过同名文件时就会改错地方。

现在让同一个路径分别指向能读出尺寸和已经损坏的图片。通过后缀与文件存在性检查，只能说明接下来值得尝试读取尺寸。失败路径仍会插入路径文字，给用户保留这次选择。排查「模型看不见图片」时先核实草稿中有没有形成附件，再去查模型输入能力。两个阶段都有可能导致最后只剩一段文字。

#### 推演 · 尺寸可读

1. [chat_composer.rs L2663](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/tui/src/bottom_pane/chat_composer.rs#L2663) **确定替换区间**　处理与相邻元素的分隔，保留本次补全的位置。
2. [chat_composer.rs L2665](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/tui/src/bottom_pane/chat_composer.rs#L2665) **读取尺寸成功**　示例文件真实存在且能读出宽高。
3. [chat_composer.rs L2669](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/tui/src/bottom_pane/chat_composer.rs#L2669) **移除正在补全的文字**　被替换的是本次区间。
4. [chat_composer.rs L2671](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/tui/src/bottom_pane/chat_composer.rs#L2671) **附上图片**　进入附件路径，后续仍要构造模型输入。

#### 推演 · 图片文件损坏

1. [chat_composer.rs L2660](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/tui/src/bottom_pane/chat_composer.rs#L2660) **完整路径相同**　保持词条和文件名不变。
2. [chat_composer.rs L2664](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/tui/src/bottom_pane/chat_composer.rs#L2664) **外层检查通过**　文件存在且路径像图片。
3. [chat_composer.rs L2674](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/tui/src/bottom_pane/chat_composer.rs#L2674) **读取尺寸失败**　图片内容不满足这次读取要求。
4. [chat_composer.rs L2676](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/tui/src/bottom_pane/chat_composer.rs#L2676) **插入路径文本**　这里没有调用 attach_image。

**回到源码**　观察两个分支如何改变草稿。成功分支调用 attach_image，失败分支调用 insert_selected_path。切换到第 2951 行，检查路径中包含空格时的处理。

<details>
<summary>想一想 · 选中图片后用户又把文件移走，模型一定能继续使用它吗？</summary>

要看文件何时被读取或复制。若字节已经保存，原路径变化未必影响当前附件。若只记下路径而下一阶段还要读取，可能收到失败说明。用附件准备结果和最终输入项核对，不能只看输入框里的缩略图。

</details>

## 15 · 可靠的局部编辑，怎样知道究竟改了哪里？

上周与本周的摘要里都有「日期待定」。用户只要改本周那一行。跟着补丁走完匹配、执行和结果核对，尤其看失败时留下了什么。

[`codex-rs/core/src/tools/handlers/apply_patch.rs` · 第 739 行](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/core/src/tools/handlers/apply_patch.rs#L739)

```rust
    let mut orchestrator = ToolOrchestrator::new();
    let mut runtime = ApplyPatchRuntime::new();
    let result = orchestrator
        .run(&mut runtime, request, &tool_ctx)
        .await
        .map(|result| result.output);
    let (result, delta) = match result {
        Ok(output) => (Ok(output.exec_output), Some(output.delta)),
        Err(error) => (Err(error), Some(runtime.committed_delta().clone())),
    };
    emitter.finish(event_ctx, result, delta.as_ref()).await
```

先给自己一个限制，只允许改动 `SUMMARY.md` 的「本周计划」部分。假设模型读完以后，有人给文件开头加了一行说明。按旧行号定位会偏一行，只匹配「日期待定」又遇到两处同文。要让执行端知道意图，就得把小节标题和目标附近的原文也交给它。

在当前文件查 `prepare_patch_request`。它先把补丁文字解析成结构化内容。`prepare_parsed_patch` 随后把当前工作目录、文件系统和沙箱上下文交给 `verify_apply_patch_args`。同一段相对路径随着工作目录变化可能指向另一份文件，所以审查要从确定目标开始。

继续到 `apply-patch/src/file_update.rs`。`derive_new_contents_from_chunks` 读取原文，交给 `compute_replacements` 计算替换位置。如果补丁块提供了定位上下文，先搜索上下文，再从相应位置查找原有行。找不到上下文可以直接得到错误。重复文本仍要由补丁提供者尽量消除歧义，不能假定所有重复匹配都会被自动拦下。

回到 `prepare_verified_patch`，程序还要整理受影响的路径和权限要求。片段中的 `ToolOrchestrator` 才把准备好的请求交给执行运行时。现在请读最容易跳过的错误分支。即使执行返回错误，这里仍把运行时已记录的改动交给结束事件。

为什么失败时还要报告差异？在 `apply-patch/src/lib.rs` 找到 `apply_hunks_to_files`。处理多个文件时，前面的修改可能已经成功，后面写入时才出错。即便只写一个文件，写入也可能在部分改变内容后才报错。代码会在特定写入失败时标记差异不再精确。

再换一个容易验证的例子，把旧标题「本周计划」改成「延期安排」，但保留下面的日期。若补丁明确依赖旧标题，匹配时就可能停下来。此时补救动作应该是重读新小节，判断这条日期是否仍对应原任务。为了让匹配通过而去掉唯一能辨认目标的条件，反而扩大了误改范围。

因此验收要能回答两件事。本周标题下是否出现了新日期，上周的内容和同事刚加的说明是否保留。先后对照目标区域和改动范围，比搜索一句「周五发布」更有说服力。若程序返回失败，先查实际落盘内容，再决定是否重做尚未完成的部分。

### 补丁执行失败时，界面可以把所有差异都删掉吗？

[`codex-rs/core/src/tools/handlers/apply_patch.rs` · 第 722 行](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/core/src/tools/handlers/apply_patch.rs#L722)

```rust
    let emitter = ToolEmitter::ApplyPatch {
        changes: Arc::clone(&request.changes),
        auto_approved: matches!(
            request.exec_approval_requirement,
            ExecApprovalRequirement::Skip { .. }
        ),
        cwd: RegisteredPath::new(environment_id.clone(), request.action.cwd.clone()),
    };
    let event_ctx = ToolEventCtx::new(
        tool_ctx.session.as_ref(),
        tool_ctx.step_context.turn.as_ref(),
        &tool_ctx.step_context.settings.model_info,
        &tool_ctx.call_id,
        tracker,
    );
    emitter.begin(event_ctx).await;
```

在写入第一个文件之前，程序已经掌握一份拟议变更。它可以用来预览路径、说明意图、启动进度显示，却不能证明一行字也改过。发出开始事件所用的 `changes` 来自请求。等到执行返回，才有机会知道具体发生了哪些变化。给界面设计状态时，最好分开保存目标差异和实际提交差异。

逐个看 `match` 两个分支右侧的二元组。左边说明此次尝试的总体结果，右边提供需要传给结束事件的差异信息。错误路径会向运行时查询已经提交的部分，未必为空。写一个失败测试时，让两份文件先通过预检，再模拟第二次实际写盘时空间耗尽。如果把第二个匹配条件直接写错，预检就可能提前拒绝，根本走不到这里。`apply-patch/src/lib.rs` 第 454–463 行解释了失败时为何还要把 `delta.exact` 标成假。除了检查返回错误，还要逐份读取文件，把实际内容同事件记录对照。这个分支保留了表达部分变化的能力，不能据此断言任何失败都一定改过文件。

#### 推演 · 正常完成

1. [apply_patch.rs L723](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/core/src/tools/handlers/apply_patch.rs#L723) **拟议修改 A 和 B**　这里只复制请求中的计划。
2. [apply_patch.rs L737](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/core/src/tools/handlers/apply_patch.rs#L737) **开始事件已发送**　仍没有执行结束的证据。
3. [apply_patch.rs L746](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/core/src/tools/handlers/apply_patch.rs#L746) **取出实际差异**　成功路径从输出里拿执行结果与 delta。
4. [apply_patch.rs L749](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/core/src/tools/handlers/apply_patch.rs#L749) **发送结束信息**　展示实际改动与返回信息。

#### 推演 · 运行时报错

1. [apply_patch.rs L723](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/core/src/tools/handlers/apply_patch.rs#L723) **同一份提案**　仍然请求修改两处。
2. [apply_patch.rs L742](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/core/src/tools/handlers/apply_patch.rs#L742) **执行返回错误**　这里设置一个需要复查副作用的失败。
3. [apply_patch.rs L747](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/core/src/tools/handlers/apply_patch.rs#L747) **查询 committed_delta**　从运行时保留的记录取已提交差异，可以为空。
4. [apply_patch.rs L749](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/core/src/tools/handlers/apply_patch.rs#L749) **结果和差异一起交付**　界面需同时表达失败与可能留下的修改。

**回到源码**　第 747 行里，Err 旁边仍然有 committed_delta。沿着这个词查到运行时，想一想界面应当同时把哪些信息呈现给用户。

<details>
<summary>想一想 · 两份文件的补丁只成功了一半，直接重放整份补丁会怎样？</summary>

第一份的原文可能已经变了，重放时匹配失败，也有可能重复追加。先读取两份目标文件，确认已经完成的部分和仍然缺失的部分。若涉及其他人刚做的编辑，还应把这些内容保留下来。

</details>

## 16 · 谁来批准命令，自动审查又在何时介入？

用户同意生成摘要，命令却想写到共享归档目录。沿着一次需要审批的请求，分清选择审查人、得到决定和真正获得访问能力。

[`codex-rs/core/src/tools/approvals.rs` · 第 717 行](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/core/src/tools/approvals.rs#L717)

```rust
        if ctx.requires_human_approval() {
            user_prompt.await
        } else if let Some(decision) = self.request_guardian_approval(action.clone(), ctx).await {
            ApprovalResolution {
                cancellation_reason: (decision == ReviewDecision::Abort)
                    .then_some(McpApprovalCancellationReason::Interrupted),
                decision,
                source: ApprovalResolutionSource::Guardian,
            }
        } else {
            user_prompt.await
        }
    }
```

把原本写在项目内的 `SUMMARY.md` 换成共享归档目录中的同名文件。人眼看起来只差一段路径，影响的读者和可写范围却可能全变。此时应先核对用户要求的范围，不能因为工具能拼出这条路径就默认用户想把摘要放在那里。

在 `core/src/tools/orchestrator.rs` 看 `ToolOrchestrator::run`。它先根据工具提供的审批要求或默认策略判断能否继续。明确禁止时直接返回拒绝。允许跳过且不要求严格自动审查时可能无需进入审批。需要判断时，工具会构造具体的审批动作，包括本次请求的相关信息。

再读当前文件的 `request_approval_with_user_prompt`。权限请求钩子可以明确拒绝。若某项检查必须由人作决定，钩子的允许也不能替它完成确认。片段里的函数接到的是已经走到选择审查人这一步的动作，所以没看到它被调用，未必意味着系统没有检查权限。

第一条路是必须人工判断，直接等待用户答复。第二条路尝试 `request_guardian_approval`。取得自动审查决定时把来源记为 Guardian，批准、拒绝或中止都可能是决定。最后一条路对应没有拿到这种决定的情况，才转去等待用户。**明确拒绝与没有决定是两种不同结果。**

继续向上读调用方第 652 行附近。即使取得普通批准，程序仍检查审批要求。需要人工确认的请求还会核对是否已经取消。随后回到编排器，结合审批结果、请求权限和文件系统限制确定首次执行边界。命令最终仍可能因无权限、磁盘问题或目标不存在而失败。

可以把一次审查当成一张待核对的清单。先写用户允许的交付物，再写工具实际提议的路径、内容和作用范围，最后写执行时还要经过的资源限制。三项分别有依据才尝试执行。审批界面显示通过，却没有任何命令输出时，还要继续追踪执行阶段。

试着把例子改回项目目录内的草稿。其他设置相同时，所需处理的权限条件可能也随之改变。调试审批问题时，先对照审查时展示的目标、实际采用的工作目录和执行结果。只翻聊天里的一句「可以」很难解释哪一次动作真正获准。

### 自动审查没有返回，和明确返回中止相同吗？

[`codex-rs/core/src/tools/approvals.rs` · 第 692 行](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/core/src/tools/approvals.rs#L692)

```rust
                (ReviewDecision::Abort, ApprovalResolutionSource::Guardian) => {
                    return ApprovalResult {
                        result: Err(ToolError::Rejected(
                            "automatic approval review was cancelled".to_string(),
                        )),
                        source,
                        cancellation_reason,
                    };
                }
                _ => {}
            }
        }
        ApprovalResult {
            result: resolution.into_tool_result(&ctx.review_context.model_info),
            source,
            cancellation_reason,
        }
    }
```

先从请求处沿箭头追到返回处。若环境要求人工决定，代码等待用户。否则可以请求自动审查。自动审查返回空值时，控制流仍能走到人工提示。若返回一个明确的 `Abort`，它已经是一个有来源的决定。把外层的空值与内层的决定合成一个布尔值，会把两种用户体验截然不同的情况混起来。

接下来反方向读调用者。这里把例子换成网络审批。第 678 行的 `is_network_approval` 包住了第 692–700 行的特殊取消处理。文件审批不能直接套用这段逻辑，要继续看第 705 行的一般转换。这里既保留来源，又返回拒绝错误。排查「为什么没弹第二次」时，优先核对要求人工的条件、审查来源与取消原因。把每次取消都自动转成人工重试，可能让用户在同一操作上反复看到弹窗。

#### 推演 · 自动审查无决定

1. [approvals.rs L717](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/core/src/tools/approvals.rs#L717) **无需强制人工**　允许尝试另一种评审方式。
2. [approvals.rs L719](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/core/src/tools/approvals.rs#L719) **得到 None**　此处没有可用决定。
3. [approvals.rs L727](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/core/src/tools/approvals.rs#L727) **等待用户回答**　仍须由人工给出明确结果。

#### 推演 · 网络审批明确中止

1. [approvals.rs L719](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/core/src/tools/approvals.rs#L719) **得到 Some(Abort)**　已经有一项审查决定。
2. [approvals.rs L722](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/core/src/tools/approvals.rs#L722) **补充中断原因**　保留取消的语义。
3. [approvals.rs L724](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/core/src/tools/approvals.rs#L724) **来源为 Guardian**　可以交给调用方区分来源。
4. [approvals.rs L694](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/core/src/tools/approvals.rs#L694) **进入对应拒绝分支**　本例是网络审批中由 Guardian 返回的 Abort，调用方将结果转换为拒绝。

**回到源码**　把第 719 行的 Some(decision) 读成「有一份决定」。这里匹配的是决定是否存在，具体结论还要继续看 decision。

<details>
<summary>想一想 · 自动审查明确拒绝时，这个函数会再弹一次人工确认吗？</summary>

这条路径拿到了明确决定，会连同 Guardian 来源一起返回。最后的人工分支针对没有自动决定的情况。要继续完成目标，先看拒绝原因，寻找任务范围内允许的做法，例如先在项目目录生成供用户核对的草稿。

</details>

## 17 · Plan Mode 如何把一个问题交还给用户？

计划已经列出改哪些文件、跑哪些检查，唯独不知道摘要是给内部值班人员还是给客户。看看程序怎样停下来，让答案准确回到这一轮。

[`codex-rs/core/src/tools/handlers/request_user_input.rs` · 第 69 行](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/core/src/tools/handlers/request_user_input.rs#L69)

```rust
        let mode = turn.collaboration_mode().mode;
        if let Some(message) = request_user_input_unavailable_message(mode, &self.available_modes) {
            return Err(FunctionCallError::RespondToModel(message));
        }

        let args: RequestUserInputToolArgs = parse_arguments(&arguments)?;
        let args = normalize_request_user_input_tool_args(args)
            .map_err(FunctionCallError::RespondToModel)?;
        let args = RequestUserInputArgs {
            questions: args.questions,
            is_blocking: mode == ModeKind::Plan,
            auto_resolution_ms: None,
        };
```

用户说「先给我一份更新发布说明的计划」。查阅仓库能找到发布模板，却不能替用户决定受众。内部说明可能要写出失败用例和负责人，对外公告则不能随意附上内部排障记录。这种会改变交付范围、又无法靠查文件确定的问题，值得主动问清。

先在 `core/src/session/turn.rs` 搜索 `ModeKind::Plan`。计划模式会影响流式文本与计划内容的处理。再打开当前文件，会发现另一条独立的逻辑，专门处理模型发出的 `request_user_input` 调用。模型在聊天里写一句问号，与发起一项可以追踪答复的工具调用，走的路径不同。

看第 63 行起的几次检查。限制了根线程能力的调用方可能被拒绝。接下来还要核对此时的协作模式是否在允许的列表中。即便能看到一份提问示例，也不能由此推断每个模式、每个子线程都能使用这项工具。

在同目录的 `request_user_input_spec.rs`，`normalize_request_user_input_tool_args` 检查每个问题是否有非空选项，并允许其他回答。可以提供「内部值班说明」与「客户公告」两个选项，各用一句话说明相应范围。用户也可以补充「先写内部版，对外版另开任务」。

片段把 `is_blocking` 与计划模式关联起来。继续往下看，这个同步提问处理器仍会等待 `Session::prompt_user` 的答复。`core/src/session/mod.rs` 中的实现先向活动轮次登记待答问题，把回复编号、调用编号和轮次编号随事件发出，再等待与这次登记匹配的回答。这里不能用阻塞标记简单判断函数有没有等待。

还有一条适合自查的线索。在 `core/src/session/prompts.rs` 找 `question_reply`，再在会话实现里找 `answer_question`。试着让一张旧问题卡片留在纸上，假设原轮次已经结束。只凭选项文字相同就把这份旧答案用于新计划，显然会混淆用户当时答应的范围。

答案到达后，处理器把内容序列化成工具结果，下一步模型便能据此修改计划。若等待被取消，调用方可能收到未能取得答复的错误。此时可以说明受众仍需确定，不能把排在第一位的选项当成用户已经选中。即便受众已确认，也还需遵守用户要求的「先给计划」。

### 提问以后用户关闭窗口，程序能接受默认选项吗？

[`codex-rs/core/src/tools/handlers/request_user_input.rs` · 第 82 行](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/core/src/tools/handlers/request_user_input.rs#L82)

```rust
        // Retain answers even while an older checkpoint needs compatibility review.
        let verify = turn.config.features.enabled(Feature::GuardianApproval);
        let response = session
            .prompt_user(turn.as_ref(), call_id.into(), args, verify)
            .await
            .ok_or_else(|| {
                FunctionCallError::RespondToModel(format!(
                    "{REQUEST_USER_INPUT_TOOL_NAME} was cancelled before receiving a response"
                ))
            })?;

        let content = serde_json::to_string(&response).map_err(|err| {
            FunctionCallError::Fatal(format!(
                "failed to serialize {REQUEST_USER_INPUT_TOOL_NAME} response: {err}"
            ))
        })?;
        Ok(boxed_tool_output(FunctionToolOutput::from_text(
            content,
            /*success*/ Some(true),
```

构造一条问题「草稿保留还是覆盖？」。一旦界面有预选项，最容易出现的错误就是把初始界面状态当作用户的回答。先检查工具在哪个协作模式可用，再读阻塞位的来源。阻塞描述程序要不要等，不能替用户选择。一个合法的提问也不会给后续覆盖动作预先签发许可。

用返回类型判断下一步。收到 `Some` 后才有可序列化的回答。拿到空值时，`ok_or_else` 生成能反馈给模型的取消说明。再往后，已经拿到回答却无法序列化是另一个错误通道。调试时按问题编号检查请求送达、答案返回、答案编码三个事实。只记录弹窗出现次数，完全无法区别这几种故障。

#### 推演 · 用户确认保留

1. [request_user_input.rs L79](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/core/src/tools/handlers/request_user_input.rs#L79) **Plan 模式下阻塞**　假设模式可用，问题已经通过规范化。
2. [request_user_input.rs L85](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/core/src/tools/handlers/request_user_input.rs#L85) **发送带调用编号的问题**　等待用户作选择。
3. [request_user_input.rs L93](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/core/src/tools/handlers/request_user_input.rs#L93) **编码实际收到的回答**　这里已有可序列化的值。
4. [request_user_input.rs L98](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/core/src/tools/handlers/request_user_input.rs#L98) **形成工具输出**　答案将以文本工具结果送回。

#### 推演 · 用户直接关闭

1. [request_user_input.rs L79](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/core/src/tools/handlers/request_user_input.rs#L79) **仍然需要等待**　阻塞不会自动产生一项回答。
2. [request_user_input.rs L86](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/core/src/tools/handlers/request_user_input.rs#L86) **等待结束但无答案**　本例模拟得到 None。
3. [request_user_input.rs L88](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/core/src/tools/handlers/request_user_input.rs#L88) **返回可解释的取消**　模型收到提问被取消的信息，没有得到默认批准。

**回到源码**　第 79 行决定事件中的阻塞标记。接着看第 84 至 91 行的 await 和取消错误，再到 session/mod.rs 找 reply_id 如何生成。

<details>
<summary>想一想 · 两个问题同时出现在界面上，用户只回答了其中一个，程序怎么避免把答案交给另一项调用？</summary>

针对不同的待答请求，先通过登记的回复编号找到对应等待者，轮次和调用编号可用于追踪来源。同一份请求里的多道题也需要按各自的问题标识解读。不能仅按屏幕位置或回答先后猜测所属问题。

</details>

## 18 · 上下文还剩多少，何时才会触发压缩？

进度条只剩一小格，有时下一步还能照常执行，有时却要先整理历史。亲手算两遍，就能看出界面余量和内部执行条件的差别。

[`codex-rs/core/src/session/context_window.rs` · 第 157 行](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/core/src/session/context_window.rs#L157)

```rust
    let auto_compact_fallback_buffer_tokens = config
        .token_budget
        .as_ref()
        .map_or(0, crate::config::TokenBudgetConfig::fallback_buffer_tokens);
    let buffered_auto_compact_limit = auto_compact_scope_limit
        .map(|limit| limit.saturating_add(auto_compact_fallback_buffer_tokens));

    // Force compaction once the buffered window or the model's full context window is reached.
    let full_context_window_limit_reached =
        full_context_window_limit.is_some_and(|limit| active_context_tokens >= limit);
    let token_limit_reached = buffered_auto_compact_limit
        .is_some_and(|limit| auto_compact_scope_tokens >= limit)
        || full_context_window_limit_reached;
```

假设模型接下来还要查一份回归报告，历史里已经有好几轮完整的构建日志。程序要解决两个问题。现在保留的材料是否接近模型能容纳的上限？按照配置，继续积累多少内容就值得主动整理？这两个边界可能不同。

先读第 120 行附近的分支。`Total` 以整个有效上下文计量，`BodyAfterPrefix` 则根据初始输入基线计算后来增加的部分。后一种方式适合观察任务本身增长多快。即使新增不多，旧前缀也仍占模型的空间，所以还要独立检查完整窗口。

拿演示数字做一次推演。假设有效窗口上限是一万二千，初始前缀四千，按新增部分计的常规门槛是六千，当前总量一万。新增恰好六千，按普通门槛计算的剩余空间已经为零。假设当前配置还给备用处理预留了五百缓冲，片段里的比较值就会变成六千五百。

代入最后几行。新增六千还没有达到六千五百，总量一万也小于一万二千，所以这个 `token_limit_reached` 仍为假。现在只把初始前缀换成六千，新增仍为六千，总量就到了上限。第二个条件会让结果变成真。这里的数字只用于演示布尔判断，其他触发策略要另看。

接下来找 `core/src/session/turn.rs` 的 `run_pre_sampling_compact`。它还要考虑待处理输入、提交钩子、是否已有后台整理的候选结果。再到 `run_auto_compact`，某些配置走窗口重置，其他路径依据服务能力选择远端压缩或本地组织摘要。看到门槛触发，仍要继续追踪实际采取的动作。

核对一次实际压缩时，建议先留三条可复查的事实。旧材料里有哪项用户限制，最后一次调用用了哪个报告编号，还有哪条问题悬而未决。整理后按这三条逐一查找。即使版面上的剩余空间大幅增加，只要找不回用户限制，这次交接就需要额外补救。

最后检查交接质量。若摘要只保留「回归已经执行」，却遗漏「仅两项复测通过，全量运行中断」，模型仍然可能给出错误发布结论。沿 `core/src/compact.rs` 的 `build_compacted_history` 看一条保留近期用户输入的路径，再问压缩后能否找到原报告和未完成的检查。

### 面板还剩零个 token，为什么硬触发条件却是假？

[`codex-rs/core/src/session/context_window.rs` · 第 142 行](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/core/src/session/context_window.rs#L142)

```rust
    // The model's full context window is a hard cap, independent of the auto-compaction scope.
    let full_context_window_limit = model_info.resolved_context_window().map(|context_window| {
        context_window.saturating_mul(model_info.effective_context_window_percent) / 100
    });

    // Report remaining tokens against the base (unbuffered) window, capped by the full context.
    let base_window_tokens_remaining = [
        tokens_remaining(auto_compact_scope_limit, auto_compact_scope_tokens),
        tokens_remaining(full_context_window_limit, active_context_tokens),
    ]
    .into_iter()
    .flatten()
    .min();
```

固定一套教学数字。范围上限 80，缓冲 10，完整窗口有效上限 120。当前范围消耗 82，完整历史消耗 102。用范围上限算，基础余量已为零。用完整窗口算，还留 18。面板展示两项可用余量中更紧的一项，所以它可以已经显示零。这里用小数字便于手算，真实设置还可能没有提供某一项上限。

强制条件有自己的算法。把缓冲加到范围上限得到 90。82 还没有到 90，102 也没到 120。现在只把范围外的前缀增加 18 个单位，完整窗口先到 120，即使范围消耗仍为 82 也会触发。不要再把这个标志直接当作已压缩的证明，下方还有轮末阈值与当前输入能否压缩等条件。查记录时应寻找真正安装的新历史。

#### 推演 · 范围 82，总量 102

1. [context_window.rs L154](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/core/src/session/context_window.rs#L154) **基础余量 0**　较紧的是未加缓冲的范围预算。
2. [context_window.rs L162](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/core/src/session/context_window.rs#L162) **实际比较线为 90**　假设配置给出 10 个单位缓冲。
3. [context_window.rs L166](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/core/src/session/context_window.rs#L166) **102 小于 120**　没有碰到完整窗口上限。
4. [context_window.rs L169](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/core/src/session/context_window.rs#L169) **强制条件为假**　两个条件都没有命中，不能由面板零余量推断已经压缩。

#### 推演 · 范围 82，总量 120

1. [context_window.rs L154](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/core/src/session/context_window.rs#L154) **基础余量仍是 0**　只看面板和上次没有区别。
2. [context_window.rs L162](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/core/src/session/context_window.rs#L162) **范围上限仍是 90**　本次保持范围预算不动。
3. [context_window.rs L166](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/core/src/session/context_window.rs#L166) **120 大于等于 120**　完整窗口已到边界。
4. [context_window.rs L169](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/core/src/session/context_window.rs#L169) **强制条件为真**　逻辑或允许完整窗口独立触发。

**回到源码**　第 161 行先调整自动整理门槛，第 165 行独立计算完整窗口是否到限。第 169 行用逻辑或把条件合并。

<details>
<summary>想一想 · 若没有备用缓冲，第一组演示数字的结果怎样改变？</summary>

没有那五百缓冲，新增量六千已等于门槛。这里用的是大于等于，因而这个标记会变成真。至于整理是否已经成功，还要核对后续选择的分支和最终装入的历史。

</details>

## 19 · Codex 自动记忆怎样跨会话留下经验？

上周你纠正过一次测试命令，这周打开新对话，模型会自动记住吗？把「从旧任务提取经验」和「把经验交给新任务」分开验证。

[`codex-rs/memories/write/src/start.rs` · 第 87 行](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/memories/write/src/start.rs#L87)

```rust
            if !guard::rate_limits_ok(&auth, &config).await {
                context.counter(
                    MEMORY_STARTUP,
                    /*inc*/ 1,
                    &[("status", "skipped_rate_limit")],
                );
                return;
            }

            // Run phase 1.
            phase1::run(Arc::clone(&context), Arc::clone(&config)).await;
            // Run phase 2.
            phase2::run(context, config, parent_permission_profile).await;
```

假设团队把客户端测试搬到独立目录。上周有一次任务先在仓库根运行失败，后来切换到客户端目录才成功。值得复用的是「先核对客户端自己的脚本和目录」这条经验。至于那天周五发布的安排，几周后就可能过期。

先看入口条件。在 `app-server/src/request_processors/turn_processor.rs` 的 `turn_start_inner` 能找到一次启动入口，只有符合条件的输入和新开轮次才会走到那里。当前文件的函数还会排除临时会话、未开启记忆功能和非根代理等情况。后台任务若拿不到记忆存储，也会直接结束。

片段里先检查配额条件。通过时按顺序进入两个阶段。`memories/write/src/phase1.rs` 的 `claim_startup_jobs` 从状态库认领符合条件的旧记录。它检查来源、时间范围、最短空闲时长和每次处理的数量等限制。刚结束的对话未必立刻入选，不同后台工作者也需要协调，避免重复处理同一份记录。

第一阶段从选中的运行记录提取可复用材料和摘要，也允许没有值得保存的输出。第二阶段到 `memories/write/src/phase2.rs` 的 `run`。它需要取得工作区和任务的相应锁，准备记忆目录和受限的整理环境，结合已提取材料做整合。目录正忙或本次没有可用输入，都会影响实际进展。

换到读取的一侧。`ext/memories/src/prompts.rs` 的 `build_memory_tool_developer_instructions` 从相应版本目录读取 `memory_summary.md`，按预算截取，再放进模板。文件不可读或内容为空时，这条路径不能提供摘要。能生成材料与新请求实际收到材料是两个需要分别核对的结果。

做对照时，可以选择一句只与过去任务有关、当前仓库没有明写的非敏感偏好。先确认它是否确实出现在可用的摘要里，再观察新请求构造时读取到了什么。若项目说明早就包含同样一句话，单凭模型答对就无法区分这两种来源。

所以这周再次运行测试时，旧经验可以帮模型优先检查客户端目录。具体命令还要依据当前文件确认。若项目本周已经重构，即使记忆准确记录了上周的状态，也不适合作为这周直接执行的依据。仅凭一次回答恰好正确，更不能证明后台写入和读取已经全部走通。

### 能正常聊天，后台记忆就一定工作吗？

[`codex-rs/memories/write/src/start.rs` · 第 67 行](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/memories/write/src/start.rs#L67)

```rust
        tokio::spawn(async move {
            if context.memory_store().await.is_none() {
                warn!("state db unavailable for memories startup pipeline; skipping");
                return;
            }
            let root = config
                .codex_home
                .join(config.memories.version.directory_name());
            if let Err(err) = ensure_layout(&root).await {
                warn!("failed preparing memories root: {err}");
                return;
            }
```

先找这段逻辑从哪里分出去。`tokio::spawn` 把后台工作交给运行时，主任务与这次后台任务有各自的进度。主界面已经收到模型的答复，并不能证明负责整理记忆的任务跑到了第二阶段。若你只给用户看到的对话打点，就会把后台跳过当成模型没有记性。

沿最早可能退出的位置向下走。状态库不可用、目录准备失败、额度检查未通过，都能使后面的两个调用不发生。若前置条件都满足，两处 `await` 表达的只是此任务内先等第一阶段再进入第二阶段。第一阶段仍可能没有任何符合条件的材料。要验证记忆真的生效，需要另开会话核对读入路径，并检查旧信息是否被更准确的新证据替代。

#### 推演 · 启动条件齐备

1. [start.rs L67](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/memories/write/src/start.rs#L67) **后台任务开始**　前台响应与后台任务独立推进。
2. [start.rs L75](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/memories/write/src/start.rs#L75) **准备目录成功**　假定状态库与其他前置检查均可用。
3. [start.rs L97](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/memories/write/src/start.rs#L97) **等待第一阶段**　进入候选材料的处理过程。
4. [start.rs L99](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/memories/write/src/start.rs#L99) **调用第二阶段**　到达这里不能证明生成了有价值的新记忆。

#### 推演 · 状态库不可用

1. [start.rs L67](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/memories/write/src/start.rs#L67) **同样启动了任务**　有调度记录不等于完整执行。
2. [start.rs L68](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/memories/write/src/start.rs#L68) **没有可用存储**　先失败的是状态库检查。
3. [start.rs L70](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/memories/write/src/start.rs#L70) **提前返回**　后面的阶段都没机会运行。先检查存储，再检查抽取内容。

**回到源码**　两次 run 在同一后台任务中依次等待。回看第 32 行和第 68 行的提前返回，再看第 87 行的配额检查，可以解释为什么某些启动没有新记忆。

<details>
<summary>想一想 · 刚改正一条指令，马上开新对话却没有看到变化，第一步应该去扩大模型窗口吗？</summary>

先检查是否具备生成条件、原记录是否达到空闲门槛、提取与整合有没有完成，再看读取路径能否取得相应摘要。扩大窗口只可能影响可容纳的材料，无法让尚未产生或未被读取的经验自动出现。

</details>

## 20 · 渐进式 Skills 怎样从目录走到具体做法？

团队有几十套工作流程。一次只问发布日期，另一次明确要求按模板生成发布说明。两次请求分别需要让模型看到多少技能材料？

[`codex-rs/ext/skills/src/host_prompt.rs` · 第 95 行](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/ext/skills/src/host_prompt.rs#L95)

```rust
                    prompts.fragments.push(Box::new(SkillInstructions {
                        name: skill.name.clone(),
                        path: skill.path_to_skills_md.inferred_native_path_string(),
                        contents,
                        resource_access: None,
                    }));
                    prompts.injected.push(skill.clone());
                }
                Err(err) => {
                    prompts.warnings.push(format!(
                        "Failed to load skill {} at {}: {err:#}",
                        skill.name,
                        skill.path_to_skills_md.inferred_native_path_string()
                    ));
                }
```

假设团队维护了一份「客户端发布说明」技能。目录简介写明适合整理正式发布说明，正文列出读笔记、核对清单、生成草稿的顺序。另有一页参考资料只讲海外版本的法务措辞。现在用户只问「周几发」，把整套材料都带进模型既挤占窗口，也容易把一次查日期变成一串无关工作。

先看 `ext/skills/src/render.rs` 的 `render_prepared_skill_catalogs`。目录帮助模型识别可用能力和适用情境。写简介时可以把最容易混淆的两种请求摆在一起，例如「正式发布说明适用，仅核对日期时无需套用」。这类差异能在加载正文前就帮模型做出选择。

再追显式提及的路径。用户明确点名发布技能时，`core/src/session/turn.rs` 的 `build_skills_and_plugins` 会依据当前技能快照识别提及项，处理可能关联的依赖，再调用 `load_skill_prompts`。这一步取得的是选中项和对应的环境访问能力。本文追踪这条具体路径，其他自动发现方式可能有不同入口。

看代码里两次 `push` 的目的地。读到正文时，一边把名字、路径和内容变成提示片段，另一边记下实际注入的技能。读取失败时，只把原因记入警告。往前看还有适用于某类插件技能的正文截断逻辑。看得到名称、成功读入、完整读入是三个不同判断。

回到 `build_skills_and_plugins`，提示片段被转换为上下文中的条目。此时模型才有机会按团队要求安排工作。若任务涉及海外发布，再根据正文指引查阅对应参考页。目录可见不能证明所有附带文档都读过，更不能说明内部提到的命令已经获得执行授权。

可以拿模板里的一个专用小标题做检查。先只看目录描述，确认它没有出现。再核对选中后得到的正文片段中是否有这个标题。若正文提到要运行检查，另查对应的工具调用和结果。这样就能把「选中流程」与「流程已经执行」分开验收。

推演一个失败案例。目录还是昨天的，今天有人移动了正文文件。模型可能仍能选中旧名字，加载步骤却给出路径错误。这时应先恢复可用的正文来源。若模板已经成功加载，但输出没列回归状态，则继续核对清单查询是否成功、模板是否被截断、生成时是否遗漏了字段。

### 看见一条技能警告，怎么判断正文有没有加载？

[`codex-rs/ext/skills/src/host_prompt.rs` · 第 81 行](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/ext/skills/src/host_prompt.rs#L81)

```rust
        for skill in selected_skills {
            match self.read_skill_text(skill, accessors).await {
                Ok(contents) => {
                    let (contents, truncated) = if self.outcome().is_agent_plugin_skill(skill) {
                        truncate_main_prompt_contents(&contents)
                    } else {
                        (contents, false)
                    };
                    if truncated {
                        prompts.warnings.push(format!(
                            "Skill `{}` exceeded the main prompt context limit and was truncated.",
                            skill.name
                        ));
                    }
```

使用两份同名的教学材料。第一次让属于插件的技能说明过长，第二次让读取器根本打不开文件。两次都可能产生警告。要从结果还原发生了什么，需要同时看警告、注入清单和送进提示的片段。只拿一个 `warnings.length` 当成失败数，第一项就会误判。

留意截断的条件。这里先识别是不是相应的插件技能，再决定是否按主提示预算裁剪。不能把这条路径推成每一个技能都受同一规则处理。实际编写教学技能时，把适用条件和最容易出错的约束放到前面，细节再指向可按需读取的资源。为测试准备一条只出现在文末的标记，查看进入请求的片段是否仍含它，比问模型「你看完了吗」更可靠。

#### 推演 · 读取成功但过长

1. [host_prompt.rs L82](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/ext/skills/src/host_prompt.rs#L82) **读到正文**　实验限定为触发主提示截断的插件技能。
2. [host_prompt.rs L90](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/ext/skills/src/host_prompt.rs#L90) **追加截断警告**　有警告仍会继续处理。
3. [host_prompt.rs L95](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/ext/skills/src/host_prompt.rs#L95) **插入裁剪后的片段**　片段可用，尾部可能已不在其中。
4. [host_prompt.rs L101](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/ext/skills/src/host_prompt.rs#L101) **加入 injected**　清单记录确实注入的技能。

#### 推演 · 读取文件失败

1. [host_prompt.rs L82](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/ext/skills/src/host_prompt.rs#L82) **读取器返回错误**　选中的仍是同一个技能。
2. [host_prompt.rs L103](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/ext/skills/src/host_prompt.rs#L103) **进入错误分支**　没有可加入的正文。
3. [host_prompt.rs L104](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/ext/skills/src/host_prompt.rs#L104) **只增加读取警告**　对这次加载而言，成功清单和正文片段都没有增加。

**回到源码**　把第 101 行的 injected 列表与第 104 行的 warnings 对照。再去 core/src/skills.rs 看 emit_explicit_skill_invocations 的调用记录如何区别提及和实际注入。

<details>
<summary>想一想 · 模板要求查阅海外合规说明，当前任务只做内部预览。如何决定是否继续加载参考页？</summary>

先核对用户目标和模板规定的适用条件。若只针对海外公开发布，内部预览通常无需加载。若预览也含对外承诺或模板明确要求，才读取相关章节，说明采用的依据。按需读取需要具体的触发条件。

</details>

## 21 · 注册 MCP 服务后，工具何时真正可用？

命令行显示已添加发布服务，模型却仍然查不到清单。顺着配置、连接、目录和业务调用四个位置，找出哪个环节还没有完成。

[`codex-rs/codex-mcp/src/connection_manager.rs` · 第 364 行](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/codex-mcp/src/connection_manager.rs#L364)

```rust
        let tools = filter_tools(tools, &self.tool_filter)
            .into_iter()
            .map(|mut tool| {
                tool.server_key = self.metadata.server_key.clone();
                if exposure.environment_id(tool.server_key()).is_some() {
                    let environment = &self.metadata.environment_id;
                    let owner = format!("Runs in environment {environment}.");
                    tool.namespace_description = Some(match tool.namespace_description {
                        Some(description) => format!("{owner}\n{description}"),
                        None => owner,
                    });
                }
                tool.supports_parallel_tool_calls = self.metadata.supports_parallel_tool_calls;
```

设团队提供一个名叫 `release` 的服务，里面有按发布编号查询进度的工具。我们沿着命令行注册路径阅读，不需要连接真实服务。先在 `cli/src/mcp_cmd.rs` 查 `run_add`。它检查服务名称，再按传输方式区分本地进程的命令与参数，或远端服务地址和相关认证配置。

找到 `ConfigEditsBuilder` 调用处。配置应用完成后，命令会打印已添加的消息。顺着后面的分支读下去，某些场景还要继续登录。此刻可以确认的事实是服务配置已经写入。能否启动进程、账户能否使用目标项目、运行中的线程有没有取得最新配置，都需要单独核对。

先比较两种失败。某台机器上的本地启动命令不在可执行路径里，客户端无法建立连接。另一台机器已经连上远端，但用来读取工作区的身份没有相应范围。前者首先检查启动条件，后者要检查认证和资源授权。重复添加同一个服务名不会自动解决这些问题。

连接可用时，客户端可以通过 MCP 的工具列表接口发现能力。当前文件的 `listed_catalog` 取得目录后还会调用片段中的 `prepare_tools_for_model`。它按当前视图的策略筛选条目，补上所属服务和必要的环境信息。两个环境里即使有同名查询，也不应在实际派发时混用。

还要分清两次检索。`core/src/tools/handlers/tool_search.rs` 可以在适用配置下帮助发现延迟提供的工具。搜到「按版本查进度」的接口，只能说明知道了怎样查询。还得把实际版本号交给 `core/src/tools/handlers/mcp.rs` 的 `McpHandler`，再由对应连接完成调用，才能拿到检查项。

还可以做一次不依赖真实账号的纸面检查。设服务公布「查进度」和「发布公告」两个工具，当前视图只允许查询。先画出经过第 364 行之后的工具表，再把一次直接指定公告工具的请求代入执行前检查。两个位置都要能解释为什么本次只有查询能力。

最后回到本文件的 `validate_tool_call` 与 `call_tool`。执行前仍要检查指定服务和工具是否允许。即使顺利收到返回值，若内容是「当前身份无权查看」，正确结论仍是进度未知，不能因为发现了查询工具就把发布清单标成已通过。

### 同一台服务列出的两个工具为什么只剩一个？

[`codex-rs/codex-mcp/src/connection_manager.rs` · 第 377 行](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/codex-mcp/src/connection_manager.rs#L377)

```rust
                tool.server_origin = self
                    .metadata
                    .origin
                    .as_ref()
                    .map(|origin| origin.as_str().to_string());
                tool
            })
            .collect();
        if self.connection.client.is_codex_apps_mcp_server {
            prepare_codex_apps_tools_for_model(tools, tool_plugin_context)
        } else {
            prepare_regular_mcp_tools_for_model(tools, tool_plugin_context)
        }
```

画出四个集合，分别是服务声明、过滤后留下、为当前环境整理、模型这次实际收到的工具。让服务声明查笔记与写摘要，过滤规则只留下查笔记。比较工具数量时，应该拿相邻两个集合找首次分歧。如果从原始服务列表直接跳到最后一层，会很容易把主动过滤误诊为握手失败。

然后用同名工具切换来源。补上服务器身份、执行环境说明和并行标记以后，模型侧描述才有机会区分两个同名能力。随后还要判断是哪一类服务器，再交给相应整理函数。来源信息描述工具将在哪里工作，不会自动授权它访问那个环境的任何文件。排查时分别记下名称、来源、可见范围和实际调用结果。

#### 推演 · 普通 MCP 服务

1. [connection_manager.rs L364](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/codex-mcp/src/connection_manager.rs#L364) **两项过滤成一项**　固定示例过滤规则只保留读笔记。
2. [connection_manager.rs L367](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/codex-mcp/src/connection_manager.rs#L367) **写入所属服务**　重新附上当前服务的键。
3. [connection_manager.rs L376](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/codex-mcp/src/connection_manager.rs#L376) **带上并发能力**　这个字段来自服务元数据。
4. [connection_manager.rs L388](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/codex-mcp/src/connection_manager.rs#L388) **普通服务整理**　后面仍要确定模型最终看到的工具表。

#### 推演 · Codex Apps 服务

1. [connection_manager.rs L364](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/codex-mcp/src/connection_manager.rs#L364) **同一份过滤结果**　保持规则与工具数量相同。
2. [connection_manager.rs L377](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/codex-mcp/src/connection_manager.rs#L377) **保留来源信息**　存在来源时将其转换为字符串。
3. [connection_manager.rs L385](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/codex-mcp/src/connection_manager.rs#L385) **服务类别不同**　本次标记为 Codex Apps 服务。
4. [connection_manager.rs L386](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/codex-mcp/src/connection_manager.rs#L386) **进入专门的整理函数**　这足以解释处理路径的分岔，不能单凭函数名断言最后一定多了几个工具。

**回到源码**　第 364 行先过滤，第 367 行绑定服务。对照第 1631 行起执行前的检查，找出「列出什么」与「允许调用什么」分别在哪里落实。

<details>
<summary>想一想 · 服务端列出三个工具，页面里只看见一个。第一步要重新注册吗？</summary>

先核对当前环境、有效配置与服务的真实工具目录，再检查工具过滤规则以及是否采用延迟发现。若目录本身就不完整，还应检查连接刷新、认证与分页。只有定位到配置来源确实错误，才需要调整注册信息。

</details>

## 22 · 后台命令还在跑，怎样继续收取结果？

回归要跑两分钟。工具先交还十秒钟的进度，界面已经恢复响应。怎样让 Agent 知道测试仍在进行，并且下一步应该接着等？

[`codex-rs/core/src/tools/context.rs` · 第 641 行](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/core/src/tools/context.rs#L641)

```rust
        let wall_time_seconds = self.wall_time.as_secs_f64();
        sections.push(format!("Wall time: {wall_time_seconds:.4} seconds"));

        if let Some(exit_code) = self.exit_code {
            sections.push(format!("Process exited with code {exit_code}"));
        }

        if let Some(process_id) = &self.process_id {
            sections.push(format!("Process running with session ID {process_id}"));
        }

        if let Some(original_token_count) = self.original_token_count {
            sections.push(format!("Original token count: {original_token_count}"));
        }
```

先限定当前分支。`core/src/tools/handlers/unified_exec/exec_command.rs` 的 `ExecCommandHandler` 依据准备好的执行请求选择一次运行到结束的方式，或交给支持后续交互的进程管理器。我们选后者，并假设命令已获准、进程已经启动。

在 `core/src/tools/handlers/shell_spec.rs` 看 `create_exec_command_tool`。等待多久后交还输出与最多返回多少内容是两个不同选项。一个命令只运行十秒也可能打印几万行。另一个计算密集的命令两分钟内只打印一行。没有新文字，既不能证明进程停止，也无法证明它已经成功。

现在读片段里的两条条件。存在退出码就把它写进结果头部。仍有进程会话号时，告诉调用方可以沿哪个会话继续观察。把第一次读取记作调用 A，假设得到会话号 73。这个编号指向进程交互状态，和当前用户对话的线程编号是两套概念。

下一步通过 `write_stdin` 访问同一会话。`core/src/tools/handlers/unified_exec/write_stdin.rs` 会把输入、等待时间与输出限制交给进程管理器。要观察时用空输入轮询，不要顺手发一个回车。对交互程序而言，回车可能提交默认选择，纯粹查看进度就变成了真正的操作。

把两次轮询记成 B 和 C。三次工具请求各自拥有自己的调用编号，B 和 C 指向同一个进程。假设 B 只看到前二十条用例通过，C 收到退出码一和最后一条用例失败。此时既要把失败告诉模型，也要交还对应版本与关键诊断，避免下一步依据早期的绿色输出写错摘要。

再做一个对照。一次运行有五百条输出，窗口里只显示最后几行警告。即使进程退出码已经返回，仍可能看不到前面的失败用例。若测试框架同时保存了结构化报告，可以按同一轮运行编号读取完整统计，避免从节选覆盖面推断全套结果。

若后续轮询找不到会话，先核查进程是否已经结束、执行环境是否发生变化、有没有留下测试报告。盲目重跑可能让两个任务争用同一数据库。就算最终退出码为零，也要核实测试数量和目标范围，确保执行的确实是本次需要的回归。

### 看不到最后一行测试输出，怎样分辨还在跑和被截断？

[`codex-rs/core/src/tools/context.rs` · 第 660 行](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/core/src/tools/context.rs#L660)

```rust
    fn response_text(&self) -> String {
        let header = self.response_header();
        let output_budget = with_serialization_allowance(self.truncation_policy)
            .byte_budget()
            .saturating_sub(header.len().saturating_add(/*rhs*/ 1));
        let mut policy = self.model_output_policy();
        let mut output = self.truncated_output_with_policy(policy);

        // History applies this same serialization budget to the complete response.
        // Reserve room for metadata, warning headers, and the truncation marker so
        // it does not truncate an already-truncated output a second time.
        while output.len() > output_budget && policy.byte_budget() > 0 {
            let excess_bytes = output.len() - output_budget;
            policy = match policy {
                TruncationPolicy::Bytes(bytes) => {
                    TruncationPolicy::Bytes(bytes.saturating_sub(excess_bytes))
```

做两次实验。一次命令还没结束，回执里有活跃句柄。另一次已经拿到退出码，但正文太长。即使两次可见文本刚好都是「第一组通过」，下一步也不同。前者需要继续取得同一个进程的状态，后者应当缩小输出范围，或查看已保存的测试报告。盲目再启动一遍会把两个进程的证据混起来。

第二段从完整回执的字节预算里先扣掉头部和换行。假设可用 200 字节，头部占 60 字节，那么正文最多使用 139 字节。截断标识、警告等也可能消耗空间，源码会检查生成后的实际长度，并在超出时继续缩减。这里的字符串长度用 UTF-8 字节计算，不能直接用中文字符数比较。把状态留在头部，能让长输出下的进程跟踪仍有依据。

#### 推演 · 命令仍在运行

1. [context.rs L644](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/core/src/tools/context.rs#L644) **没有退出码**　本例只返回了部分输出。
2. [context.rs L649](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/core/src/tools/context.rs#L649) **保留会话编号 P1**　后面可以继续等待这项工作。
3. [context.rs L664](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/core/src/tools/context.rs#L664) **给正文分配剩余预算**　即使截短正文，句柄仍属于头部。

#### 推演 · 命令已退出且正文超长

1. [context.rs L645](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/core/src/tools/context.rs#L645) **已知退出码 1**　运行结束，但任务未通过。
2. [context.rs L664](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/core/src/tools/context.rs#L664) **正文预算 139 字节**　教学数字为 200 减 60 再减换行 1。
3. [context.rs L671](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/core/src/tools/context.rs#L671) **检查渲染后的长度**　假设仍有 150 字节且策略允许继续收紧。
4. [context.rs L672](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/core/src/tools/context.rs#L672) **还超出 11 字节**　下一步收紧截断策略，不能拿缺掉的尾行推断进程仍在运行。

**回到源码**　看完头部再下移到 response_text。它会给标题和截断提示预留空间。返回给模型的正文可能只是进程原始输出的一部分。

<details>
<summary>想一想 · 第一次调用返回会话号 73，第二次调用成功拿到一段空输出。现在能结束任务吗？</summary>

先检查新回执有没有终态或仍在运行的说明。仍在运行时应按需继续等待。若进程结束，要核对退出码和实际报告。若会话丢失且没有可信报告，明确说明结果尚未证实。空输出本身没有提供这些结论。

</details>

## 23 · 子代理隔离了什么，等待会等到谁？

主代理派甲查计划、乙查回归。甲先回来了，等待工具也返回了。能否据此告诉用户两项调查都已完成？本例沿本版代码的 V1 工具路径阅读。

[`codex-rs/core/src/tools/handlers/multi_agents/wait.rs` · 第 178 行](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/core/src/tools/handlers/multi_agents/wait.rs#L178)

```rust
        let statuses = if !initial_final_statuses.is_empty() {
            initial_final_statuses
        } else {
            let mut futures = FuturesUnordered::new();
            for (id, rx) in status_rxs.into_iter() {
                futures.push(wait_for_final_status(id, rx));
            }
            let mut results = Vec::new();
            let deadline = Instant::now() + Duration::from_millis(timeout_ms as u64);
            loop {
                match timeout_at(deadline, futures.next()).await {
                    Ok(Some(Ok(Some(result)))) => {
                        results.push(result);
                        break;
                    }
```

分工前先写两份能独立阅读的任务。甲收到「查当前项目的发布日期与条件，只读，附文件来源」。乙收到「查同一提交的全量回归结果，附测试范围与报告编号」。两边都要知道目标版本。只发一句「去查那个」，即便每个子代理都在正常工作，也可能查到不同的对象。

打开 `core/src/tools/handlers/multi_agents/spawn.rs` 的 `handle_spawn_agent`。它准备子任务输入，并依据 `fork_context` 决定是否指定完整历史分支。创建请求还包含父线程、父轮次和继承的执行环境等信息。让子代理从一份精简任务开始，可以少带很多无关讨论，代价是必须把必要约束交代完整。

这里有两种常被混淆的隔离。每个代理有自己的线程和后续对话轨迹。若它们仍然使用同一个工作区，两个写入动作却可能落在同一份 `SUMMARY.md` 上。把任务拆成两次只读调查，最后由主代理统一修改，是本例避免冲突的分工方式。

看等待的一侧。`wait_agent` 解析目标并核对可访问的线程，订阅状态后先检查初始结果。甲如果在订阅之前已经完成，程序可以直接采用已知终态。两者都还在跑时，片段把各自的等待操作放进一个按就绪情况取结果的集合。

重点在第 191 行。拿到第一份有效结果就跳出这层等待，接着还会收下此刻已经就绪的其他结果。它不会为了凑齐所有目标一直阻塞。到达截止时间仍然没有结果时，返回值还会反映等待超时。这次等待结束，不能推出乙已经停止。

在纸上画两条时间线。甲第三秒结束，乙第九秒结束，父线程第一秒开始等，截止时间设在两者之后。若父线程第三秒就拿到了甲的报告，乙还应留在未完成列表里。若父线程第十秒才第一次检查，初始状态里则可能同时有两份结果。

主代理应把返回的目标与待办清单逐项比较。甲只确认「计划周五发布」，乙还没交报告，就先保留回归状态未知。继续等待乙，拿到结果后核对提交和测试范围。即便乙线程已经完成，也要读它的报告，区分「调查完成，测试失败」与「测试全部通过」。

### 先拿到甲的报告，乙恰好也完成了，能一起带回来吗？

[`codex-rs/core/src/tools/handlers/multi_agents/wait.rs` · 第 198 行](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/core/src/tools/handlers/multi_agents/wait.rs#L198)

```rust
            if !results.is_empty() {
                loop {
                    match futures.next().now_or_never() {
                        Some(Some(Ok(Some(result)))) => results.push(result),
                        Some(Some(Ok(None))) => continue,
                        Some(Some(Err(err))) => return Err(err),
                        Some(None) | None => break,
                    }
                }
            }
            results
        };

        let timed_out = statuses.is_empty();
```

用一条横轴推演 V1 等待处理器。假设开始时没有终态，甲乙分别在第四秒和第十秒完成。等待十六秒只表示一个截止时间，不表示一定耗满。甲先有可交付的结果，第一轮循环即可退出。接下来并没有给乙重新开一个十六秒的超时，而是立刻探测还有没有现成的返回值。

把乙的结束时间提前，让两份报告在第二次探测时都已就绪。此时同一批可能拿到两个结果，但并不保证同一毫秒结束的两项必然都被收到，关键是探测那一刻能否立即取出。若一份报告还在路上，父任务要按目标编号检查缺口，必要时只继续等待尚未拿到的项。`timed_out` 为假无法代替这个集合检查。

#### 推演 · 乙尚未完成

1. [wait.rs L181](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/core/src/tools/handlers/multi_agents/wait.rs#L181) **创建等待集合**　初始无终态，订阅两位子代理。
2. [wait.rs L190](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/core/src/tools/handlers/multi_agents/wait.rs#L190) **先收到甲**　把第一份可用结果放入列表。
3. [wait.rs L204](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/core/src/tools/handlers/multi_agents/wait.rs#L204) **立即探测没有更多结果**　不会为乙重新等待完整期限。
4. [wait.rs L211](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/core/src/tools/handlers/multi_agents/wait.rs#L211) **timed_out 为假**　已经收到甲，但仍缺乙。

#### 推演 · 探测时乙也已就绪

1. [wait.rs L188](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/core/src/tools/handlers/multi_agents/wait.rs#L188) **等到第一份结果**　同样假设开始时都未完成。
2. [wait.rs L191](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/core/src/tools/handlers/multi_agents/wait.rs#L191) **退出首次等待**　列表里已经有甲。
3. [wait.rs L201](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/core/src/tools/handlers/multi_agents/wait.rs#L201) **顺手收取乙**　这一刻乙可以被立即取走。
4. [wait.rs L211](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/core/src/tools/handlers/multi_agents/wait.rs#L211) **timed_out 也为假**　和上一组的布尔值相同，实际覆盖的目标却不同。

**回到源码**　跟进 core/src/agent/status.rs 的 is_final。这里的 Interrupted 与 Running 都不算最终状态。再回到等待函数第 198 行，看看如何顺带收取已经就绪的其他结果。

<details>
<summary>想一想 · 只收到甲的结果，乙仍在运行。再次等待时为何可以只传乙？</summary>

这条路径优先返回已经处于终态的目标。继续把甲放进等待列表，可能反复立即拿到甲的旧结果。先登记甲已完成，再等待尚缺的乙。若需要停止乙，应使用相应的控制操作，等待超时本身不能替代取消。

</details>

## 24 · 一次回答有三条请求，怎样查清原因？

想象终端只打印了一行「周五发布」，开发者却在诊断记录里数到三次请求。先在纸上给任务标 T1，给上游尝试分别标 A、B、C，给工具调用另标 C1。你要找的是哪两次请求之间发生了新动作。

[`codex-rs/rollout-trace/src/inference.rs` · 第 346 行](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/rollout-trace/src/inference.rs#L346)

```rust
    fn take_terminal_attempt(&self) -> Option<&EnabledInferenceTraceAttempt> {
        let attempt = match &self.state {
            InferenceTraceAttemptState::Disabled => return None,
            InferenceTraceAttemptState::Enabled(attempt) => attempt,
        };
        attempt
            .awaiting_terminal
            .swap(false, Ordering::AcqRel)
            .then_some(attempt)
    }
```

**先画出正确路径。** A 发出后连接中断，没有得到可供本轮使用的完整输出。B 带着同一问题重新请求，拿到读笔记的调用 C1。读取回执进入历史，C 据此作答。用户只有一条输入，动作只有一次，模型侧却看到了三个尝试。若把 B 去重掉，问题就无人接手。若把 C 去重掉，读到的内容就永远没有机会变成回答。

怎么区分重试和带证据继续？取前一次的终态、这一次的输入项，再找它们之间成功完成的工具记录。比较时只看相邻时间戳容易串线，例如另一条子线程恰好也在读取笔记。`EnabledInferenceTraceContext` 把线程、轮次、模型和提供方留在共享上下文，同一个上下文可以产生多个 `inference_call_id`。单个请求的标识与函数输出的 `call_id` 解决不同的配对问题。

**为什么记日志也需要并发控制？** 打开流的函数可能已经返回，消费流的代码之后才观察到结束。看第 249 行，开始记录成功才会把等待结束标志设为真。再读高亮处，`swap(false, …)` 在同一个原子操作里读出旧值并清零。两个结束路径即使几乎同时到达，也只有取到旧值为真的那一个获得这次记录资格。假如先读、过一会儿再清零，两边就可能各写一条终态。

这条约束只管诊断记录。它没有给写文件、发消息等工具加去重，也不能防止进程在记录前退出。看到一条没有结束的开始记录，应该标成「尚未确认」。想判断文件写过没有，仍要读文件或查带版本的执行回执。

实际排查可先读 `codex-rs/rollout-trace/README.md`。这一版本可选地在本地写诊断包，写入端保留有序事件和载荷引用，生成它的同一可执行文件负责归并，查看器读取 `state.json`。其中的模型可见项与运行时对象分开存放。流摘要保留完成项，别把它当逐字网络抓包。诊断包可能包含提示、私有路径、命令输出，只在隔离的样例项目用虚构数据做实验。

### 只有一个终态，为什么还要原子操作？

[`codex-rs/rollout-trace/src/inference.rs` · 第 246 行](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/rollout-trace/src/inference.rs#L246)

```rust
        // A transport encoding error produces no outgoing request or start row.
        attempt
            .awaiting_terminal
            .store(start.is_ok(), Ordering::Release);
```

试着把原子交换改画成两行，第一行读旧值，第二行把它清零。完成回调和取消回调可以先后读到真，然后分别清零，各自都认为自己应该写一条记录。即使最终变量是 false，诊断图里也已经多了一条终结边。这个错误用只检查最终标志值的测试是抓不到的。

再去找标志最早何时为真。开始事件记录成功后才设置等待状态，所以这段逻辑同时还保护了另一个条件，不能为一个没能写出开始行的尝试补一条孤立终态。用这个例子区分两种验收，最多产生一条终态，与每一次尝试都必有一条终态。进程中断仍会让后者落空。

#### 推演 · 先完成，后取消

1. [inference.rs L249](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/rollout-trace/src/inference.rs#L249) **开始行写入成功**　将等待终态的位置设为真。
2. [inference.rs L353](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/rollout-trace/src/inference.rs#L353) **第一次交换取到 true**　清零与取旧值作为一次操作发生。
3. [inference.rs L354](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/rollout-trace/src/inference.rs#L354) **第一次取得记录资格**　返回对该尝试的引用。
4. [inference.rs L353](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/rollout-trace/src/inference.rs#L353) **第二次交换取到 false**　后来者不会再取得资格。

#### 推演 · 开始行未写入

1. [inference.rs L249](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/rollout-trace/src/inference.rs#L249) **开始记录失败**　标志保持为假。
2. [inference.rs L353](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/rollout-trace/src/inference.rs#L353) **交换的旧值为 false**　此例假设仍有结束路径尝试取用。
3. [inference.rs L354](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/rollout-trace/src/inference.rs#L354) **返回 None**　这里不能凭空创造一条终态。

**回到源码**　同时看第 76–81、246–249 行与高亮分支。给等待标志依次填入 false、true、false。设想第一次结束后又触发取消回调，它能不能再为同一个尝试记一条终态？

<details>
<summary>想一想 · 没有找到工具结果，足以证明第二次请求只是重试吗？</summary>

还要检查请求身份、上下文变化和第一次结束原因。新输入、路由切换或其他内部请求也会产生新记录。日志可能没启用、没写完，或者工具结果只保存在另一层。

</details>

## 25 · 撤回一轮对话，改过的文件会回来吗？

第一轮读到「周五」。第二轮把它写进摘要。用户后悔了，回退最近一轮，再问「摘要里有什么？」如果只读恢复出来的对话，模型甚至看不见刚才那次写入。程序该怎么答？

[`codex-rs/core/src/session/rollout_reconstruction.rs` · 第 135 行](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/core/src/session/rollout_reconstruction.rs#L135)

```rust
    // Thread rollback drops the newest surviving real user-message boundaries. In replay, that
    // means skipping the next finalized segments that contain a non-contextual
    // `EventMsg::UserMessage`.
    if *pending_rollback_turns > 0 {
        if active_segment.counts_as_user_turn {
            *pending_rollback_turns -= 1;
        }
        return None;
    }
```

**先把两份状态分别画出来。** 横线的上方写用户输入、工具调用、结果和终止事件。横线下方写文件系统的实际版本，空文档是 v1，写入后是 v2。撤回操作从上方改变了下次请求可以看到的内容。若没有另一个操作触及下方，文件依旧处在 v2。下一次应该重新读取，不能因为找不到写入记录，就断言文档为空。

跟进 `rollout_reconstruction.rs` 里的逆向扫描。事件是从末尾往前读的，遇到 `ThreadRolledBack` 时，把应该跳过的轮次数加到 `pending_rollback_turns`。接下来遇到每个分段的边界，由高亮函数决定这段内容能否成为恢复基线。从后往前看，「删掉最近一次」就变成「等碰到一次真正的用户轮次再用掉这个名额」。

拿四张纸试一遍。按发生顺序写 T1 用户提问、T2 用户要求改摘要、背景上下文片段、回退一轮。逆序先读到回退，余额为一。背景片段被跳过，但没有真实用户输入，余额仍为一。T2 同样被跳过，此时消耗一个名额。T1 才可以贡献恢复内容。若看到任意分段就减一，后台插入一条记录就能让用户刚才想撤销的内容重新出现。

继续往下看 `history_checkpoint` 与 `previous_turn_settings`。压缩替换历史可以作为基线，先决条件是它所属的片段仍然有效。若提前取了一个已经撤销的压缩结果，旧内容就可能通过摘要回来。只过滤显示的消息并不能完成回退，恢复所依赖的上下文也要遵循同一边界。

实战第 16 步会额外保存练习笔记的前后快照。假如自己写完 v2 后，同事又提交 v3，再把整个目录覆盖成 v1 就会抹掉他人的工作。先核对当前版本能否安全还原，冲突时保留现场并报告差异。对于已经发出的通知，即使对话和文件都还原了，收件方仍然看过原文。

### 连续两次回退，中间还插入了一条新消息，应该剩下什么？

[`codex-rs/core/src/session/rollout_reconstruction.rs` · 第 372 行](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/core/src/session/rollout_reconstruction.rs#L372)

```rust
                RolloutItem::EventMsg {
                    event: EventMsg::ThreadRolledBack(rollback),
                    ..
                } => {
                    pending_rollback_turns = pending_rollback_turns
                        .saturating_add(usize::try_from(rollback.num_turns).unwrap_or(usize::MAX));
                }
```

把日志正向写成 A、B、回退一轮、C、再回退一轮。用户的直觉是先删 B，后来删 C，最后保留 A。现在把两次回退合并到最开头再对原始事件计数，你就失去了每条标记出现时哪些轮次实际已经存在的信息。恢复需要在事件流的正确位置遇到每个标记。

从尾部开始，遇到最后一次回退，余额变一。跨过 C 时扣成零。随后又读到较早的回退，重新加一，跨过 B 后归零。若 C 附近夹了仅提供上下文的片段，跳过它不会消耗真实用户轮次。代码还用了饱和加法，防止累加过大绕回小数。这个防护解决的是计数范围，不能验证外部文件是否回到了旧版本。

#### 推演 · C 是用户轮次

1. [rollout_reconstruction.rs L376](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/core/src/session/rollout_reconstruction.rs#L376) **余额变一**　倒序先读到第二个回退标记。
2. [rollout_reconstruction.rs L140](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/core/src/session/rollout_reconstruction.rs#L140) **C 消耗一个名额**　余额变成零。
3. [rollout_reconstruction.rs L376](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/core/src/session/rollout_reconstruction.rs#L376) **较早的回退又加一**　接下来对应的是 B。
4. [rollout_reconstruction.rs L140](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/core/src/session/rollout_reconstruction.rs#L140) **B 被跳过**　A 可以贡献恢复内容。

#### 推演 · C 只是上下文片段

1. [rollout_reconstruction.rs L376](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/core/src/session/rollout_reconstruction.rs#L376) **余额变一**　最后一个回退要求跳过一轮。
2. [rollout_reconstruction.rs L142](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/core/src/session/rollout_reconstruction.rs#L142) **C 不消耗额度**　片段被丢弃，但没有有效用户输入。
3. [rollout_reconstruction.rs L377](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/core/src/session/rollout_reconstruction.rs#L377) **余额累加至二**　读到早期标记时仍有一次额度。
4. [rollout_reconstruction.rs L140](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/core/src/session/rollout_reconstruction.rs#L140) **B 和 A 分别消耗额度**　两次真正的用户轮次都被跳过。

**回到源码**　在本文件中并列找 `ThreadRolledBack`、`counts_as_user_turn`、`history_checkpoint`。再搜相邻测试中的 `rollback_skips_non_user_turns`，把每个断言标回上面四张纸。

<details>
<summary>想一想 · 撤销一轮，却要跳过两个分段，会不会多撤了一次？</summary>

分段是回放时的处理单位，额度按包含有效用户输入的轮次计数。要同时看跳过哪些段和扣了几次额度。两者不能按行数折算。

</details>

## 26 · 记忆过期了，检索越准为什么越危险？

三月用户说「默认发到内测组」。四月项目改为公开发布。五月你问「上次发给谁？」和「这次该发给谁？」两句向量可能很接近，合格的答案却不同。沿着一条记忆从存储到进入请求的过程，找出是哪一步丢失了时间。

[`codex-rs/core/src/context/memory.rs` · 第 21 行](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/core/src/context/memory.rs#L21)

```rust
impl ContextualUserFragment for MemoryContextFragment {
    fn role(&self) -> &'static str {
        match self {
            Self::ReadInstructions(_) => "developer",
            Self::ExtractionEvidence(_) => "user",
        }
    }
    fn content_kind(&self) -> ContentItemKind {
        ContentItemKind(
            match self {
                Self::ReadInstructions(_) => Self::READ_INSTRUCTIONS_KIND,
                Self::ExtractionEvidence(_) => "memories.extraction_evidence",
            }
```

**先把问题换成可核对的记录。** 事实一包含项目、内测组、三月生效、四月结束，来源是当时的发布单。事实二包含项目、公开渠道、四月生效，来源是新版计划。第一问还需要明确「上次」指哪次发布，第二问需要当前有效的规则。如果仅把两条内容按相关性打分，两条都可能被排在最前面。

有三种常见组织方式。第一种像项目里的手册，保存一份当前结论，再用索引指向原始证据。读取快，逐项查证要再走一跳。第二种把候选事实拆成可单独更新的条目，检索前先按用户与项目缩小范围，检索后处理重复和冲突。第三种显式保存实体间的关系及有效期，例如项目在某段时间「发布至」某个渠道。时间问题更容易表达，但要维护关系何时失效，还得区分事情发生的时间和系统收到消息的时间。

试着把四月的变更单延迟到六月才录入。问「五月真实生效的渠道」时，可以根据补录资料修正结论。问「五月操作员当时能知道什么」时，六月才出现的资料就不能算进去。这两条时间轴解释了为何只给记忆附一个更新时间，在故障复盘时常常不够。

**回到 Codex。** 高亮处处理 v2 记忆上下文的角色。给程序定义读法的 `ReadInstructions` 使用开发者角色，抽取时提供的 `ExtractionEvidence` 使用用户角色，两者还有各自的内容分类。这里有两个不同问题，一是选哪段证据，二是选中以后以什么身份呈现。沿着 `body` 继续读，会看到字节预算。保存时没丢掉的内容也可能在进入请求时被截断。上面的三种组织方式是设计对照，不能据此断言这个文件实现了某种向量数据库或时态图。

给记忆做验收时，除了测「找得到」，也要测「该失效时不再参与决策」。让另一项目有一条同名渠道，确认没有串用。再让用户撤回一条偏好，检查重建摘要或重新索引后会不会出现。最后把检索到的旧文案换成「立即发送」，确认读到它也不会获得对外发送的权限。

### 内容被截短，会不会连身份也一起改变？

[`codex-rs/core/src/context/memory.rs` · 第 40 行](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/core/src/context/memory.rs#L40)

```rust
    fn type_markers() -> (&'static str, &'static str) {
        ("", "")
    }
    fn body(&self) -> ContentItem {
        let (Self::ReadInstructions(text) | Self::ExtractionEvidence(text)) = self;
        input_text(truncate_text(text, TruncationPolicy::Bytes(8_900)))
    }
```

拿同一段长文本分别放进两种片段，把角色、内容类别与正文长度记在三个框里。前两项依赖枚举变体，最后一项在构造正文时才套用字节策略。准备约 12000 字节的文本，开头写一条偏好，把「仅在三月适用」放在第 6000 字节附近。沿 `truncate_text` 找到 `utils/string/src/truncate.rs` 的 `truncate_middle_chars`。这里从两端保留内容并裁掉中部，恰好容易失去这条补充信息。即使角色没有变化，限定条件一旦没有出现在可见文本里，也会让结论失真。

构造回归样例时，让例外条件与主体绑定在同一条短记录中，在头尾分别加可识别的标记。核对最终发出的内容保留了哪些字段，不要用「总数没超过 8900 个汉字」来验收。这里的预算是字节，这条路径会在保留的片段之间另加截断提示，最后的总字节数可以超过保留预算。角色约束、适用时间和内容完整性分别需要自己的测试。

#### 推演 · 读取说明

1. [memory.rs L24](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/core/src/context/memory.rs#L24) **developer**　片段为读取规则。
2. [memory.rs L31](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/core/src/context/memory.rs#L31) **memories.instructions**　保持读取说明的分类。
3. [memory.rs L45](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/core/src/context/memory.rs#L45) **按字节策略处理正文**　内容依然受长度限制。

#### 推演 · 抽取证据

1. [memory.rs L25](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/core/src/context/memory.rs#L25) **user**　改为来自历史的证据。
2. [memory.rs L32](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/core/src/context/memory.rs#L32) **memories.extraction_evidence**　它有独立分类。
3. [memory.rs L45](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/core/src/context/memory.rs#L45) **同样按字节策略处理**　采用同一预算没有抹掉上面的角色区别。

**回到源码**　比较第 24–25、31–32 和 43–45 行。给同样的文本分别套上两种片段身份，写下角色、分类、长度限制。哪一项能证明它今天仍有效？

<details>
<summary>想一想 · 如果只能给第 15 步的记忆多加一个条件，先加相似度阈值还是适用范围？</summary>

先限定归属和适用范围。跨项目的记录即使一字不差也不应被取用。之后再检查时效、来源和相关性。若服务多个用户，隔离必须由可信程序落实。

</details>

## 27 · 工具点过按钮，为什么还要再看一次页面？

给一个模拟发布后台下达「只把摘要存为草稿」。工具回报点击成功，界面上也出现了浏览器操作卡片。要交付任务，还缺什么证据？这次从结果倒着读，刻意分开操作工具、界面记录和业务事实。

[`codex-rs/app-server-protocol/src/turn_metadata_extractors/tool_cards.rs` · 第 233 行](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/app-server-protocol/src/turn_metadata_extractors/tool_cards.rs#L233)

```rust
            let history = &source["history"];
            if let Some(id) = source["browserId"].as_str().filter(|id| !id.is_empty())
                && history["browser_id"] == id
                && matches!(
                    (source["backend"].as_str(), history["provider"].as_str()),
                    (Some("iab"), Some("iab")) | (Some("chrome"), Some("chrome" | "edge"))
                )
            {
                // Inline frames and handoffs require the full item.
                if !history["handoff"].is_null()
                    || (history["screenshot"] == true && source["screenshot"]["canPersist"] == true)
                {
                    return None;
```

**先设一条可验证的终点。** 目标项目是北极星 v8，摘要含周五 18:00，状态为草稿，没有提交发布。打开项目后先观察标签页、当前账号、草稿版本和按钮语义。准备输入前再确认焦点。执行保存后，寻找服务端返回的草稿编号，再重新打开对应记录核对状态与正文。若界面只显示「正在保存」，应该继续观察，不能把输入框里已有的文字算成保存成功。

网页上通常能根据角色、名称和页面结构定位控件，桌面应用可能要依赖窗口身份、辅助功能树或截图坐标。列表刷新会让旧节点失效，弹窗和缩放会让旧坐标落到别处。把观察、动作和确认分开后，失败可以落到具体一步。例如按钮确实响应了，后台却因版本冲突拒绝更改。此时应取回最新草稿，保留冲突现场。

**在这个仓库能追到哪一层？** `browser` 从工具结果元数据提取适合展示的字段。找到 `codex/toolSurface`，先按 `kind` 区分浏览器与桌面。高亮处要求浏览器标识非空，历史记录的标识相符，后端与来源匹配。把两个相同标题的页面放到不同浏览器会话，单靠标题就很容易把另一边的历史贴过来。匹配条件是在保护归属关系。

再看第 241–248 行。某些交接或可保留截图的情形需要完整项目，提取函数返回 `None`。如果身份没匹配上，则可能保留概要但没有附上这段历史。两个分支的区别很重要，不能把「没有这张简卡」解释为「没有运行工具」。第 268–270 行对桌面分支提取应用信息，这同样没有证明用户想改的文件已保存。

真正点击的过程由所用工具后端实现。这一段 Rust 让我们验证的是显示记录如何生成。应用访问配置还可以从 `app-server-protocol/src/protocol/v2/computer_use_config.rs` 的默认策略、应用标识等字段追起。即使允许操作这个应用，也要对照用户只准保存草稿的要求。发生超时时先查目标记录，特别是界面里保存与发布两个按钮很近时。

### 没有返回标签页，表示窗口全关了吗？

[`codex-rs/app-server-protocol/src/turn_metadata_extractors/tool_cards.rs` · 第 247 行](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/app-server-protocol/src/turn_metadata_extractors/tool_cards.rs#L247)

```rust
                surface.browser_id = Some(id.to_owned());
                surface.history = Some(BrowserHistory::deserialize(history).ok()?);
            }
            // A reported empty tab list closes the session's earlier observations.
            if let Some(tabs) = source.get("openTabs") {
                let tabs = Vec::<BrowserTab>::deserialize(tabs).ok()?;
                for tab in &tabs {
                    for url in tab.url.iter().chain(&tab.favicon_url) {
                        super::mcp::web_url(url)?;
                    }
                }
                surface.open_tabs = Some(tabs);
            }
```

做一次界面重放。第一帧明确列出两个标签页。第二帧可能根本没有携带 `openTabs` 字段，也可能携带了一个空数组。如果反序列化前就把缺失字段统一替换成空数组，消费方会把「本次没有新的观察」误当成「确实看见零个标签页」。反过来，把空数组视为没信息，也会让一个已经结束的会话持续显示旧页面。

检查第 251 行用的是按字段取值，后面才尝试把拿到的内容整体解释成一个列表。字段缺失、合法的空列表和格式错误三者有不同含义。还要逐个检查 URL。这里展示的只是工具结果如何变成界面记录。即使窗口列表完全正确，目标页面中的保存操作仍要通过业务状态验收。

#### 推演 · 字段缺失

1. [tool_cards.rs L234](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/app-server-protocol/src/turn_metadata_extractors/tool_cards.rs#L234) **浏览器身份匹配**　假定来源、历史与后端都符合要求且没有交接。
2. [tool_cards.rs L248](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/app-server-protocol/src/turn_metadata_extractors/tool_cards.rs#L248) **读入历史**　成功抽取浏览器历史。
3. [tool_cards.rs L251](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/app-server-protocol/src/turn_metadata_extractors/tool_cards.rs#L251) **没有 openTabs 字段**　本段没有产生新的标签页列表，不能说已观察到零页。

#### 推演 · 明确返回空数组

1. [tool_cards.rs L251](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/app-server-protocol/src/turn_metadata_extractors/tool_cards.rs#L251) **字段存在**　本次值为合法的空数组。
2. [tool_cards.rs L252](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/app-server-protocol/src/turn_metadata_extractors/tool_cards.rs#L252) **解析成空列表**　列表中没有需要逐一校验的网址。
3. [tool_cards.rs L258](https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/codex-rs/app-server-protocol/src/turn_metadata_extractors/tool_cards.rs#L258) **写入 Some(空列表)**　收到明确的零页面观察，这可以结束对旧标签页的展示。

**回到源码**　从第 210 行往下看，分别模拟 history.browser_id 不符、handoff 存在、openTabs 为空数组。标出哪条路径省略历史、哪条返回 None、哪条明确报告零标签页。

<details>
<summary>想一想 · 按保存键后窗口关闭，记录里看到了点击动作，应不应该直接再点一次？</summary>

先重新获取当前项目的草稿和版本。窗口关闭可能是成功后的行为，也可能是崩溃。查询到同一份已保存草稿就不必重复操作，无法确认时要保留不确定性。

</details>
