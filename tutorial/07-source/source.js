// Codex cfbdbdcc4a6308425c91e70d30fca332f1bdd530 · see README.md for excerpt verification.
window.sourceTour = [
  {
    title: "提交输入，等待回执",
    path: "codex-rs/core/src/session/mod.rs",
    start: 1496,
    code: "        let id = new_submission_id();\n        let (reply_tx, reply_rx) = oneshot::channel();\n        let WithTurnExtensionData {\n            mut request,\n            turn_extension_init,\n        } = request.into();\n        let trace = request.trace.take();\n        self.submit_with_id(Box::new(Submission {\n            id,\n            op: SubmissionOp::TurnInput {\n                request: Box::new(request),\n                mode,\n                reply: reply_tx,\n            },",
    symbol: "SessionIo::submit_turn_input",
    lead: "输入「读 NOTES.md，告诉我下个里程碑」。按下回车后，第一条回信会是什么？",
    explain: [
      "从 CodexThread::start_turn_if_idle 进来，假设线程空闲。先给这次提交分配 id，再建一对只能回信一次的通道。把请求、提交模式 mode 和回信端 reply_tx 装进 Submission，交给会话的提交队列。",
      "session/handlers.rs 的 submission_loop 收到它，转给 turn_input::admit。StartIfIdle 检查能否开新轮，Steer 则要核对目标轮次。这里的 reply_rx 等的是路由结果，例如 Started 或 NotSubmitted。模型的回答随后通过事件通道送出。",
      "把这次成功开启的轮次记为 T1。后续所有模型请求都可以归在 T1 下。例子中的编号和笔记内容是教学假设，代码取自实际仓库。",
      "先停在第 1498 行，把这一条 `let` 拆开读。等号右边的 `request.into()` 把调用者传入的对象转成函数约定的形状。左边的大括号按字段名拆开它，取出请求本身和本轮扩展的初始化数据。拆出来的新变量也叫 `request`，从这里开始，这个名字指向里面那层请求。`mut` 允许下一行从中取走一项数据。假如你在调试器里展开请求，发现进函数时有跟踪信息，走了五行却空了，先别判断数据丢了。",
      "第 1502 行的 `take()` 从可选字段中移出原值，在原处留下 `None`。跳到第 1510 行，刚取出的值已经装到外层提交对象。再往前翻到第 1477 行，只有外层仍然为空时，发送函数才会尝试从当前跟踪范围补上。可以用两份相同的读笔记请求验证这件事。一份由调用方提供跟踪上下文，另一份留空。分别在入队前观察外层字段，就能分清哪一份沿用了上游信息，哪一份走了补充路径。跟踪信息用于串联日志，轮次归属还要另找依据。",
      "第 1503 行有两层 `Box`，分别把提交对象和具体请求放进各自拥有的堆空间。发送时移动这些对象的所有权，调用方手中还留着接收端。沿 `id` 跟到 `session/turn_input.rs` 第 203 行附近，新建轮次时提交编号被传入创建函数，我们把这个编号简写为 T1。若稍后补交「只看下个里程碑」，新提交也有自己的编号。沿追加分支看第 1223 行，实际目标取自正在运行的轮次，仍可能是 T1。统计用户开了几轮时，数提交编号会多算。因此界面可以先显示这句话处于待处理状态，等收到路由结果再核对它最终落在哪一轮。",
    ],
    watch:
      "对读上下文的第 1480 行和 1518 行。tx_sub 送出任务，reply_rx 收到路由回执，两处 await 等待的对象不同。",
    question: "提交已经入队，调用方却不再等待回执，T1 会自动取消吗？",
    answer:
      "不会。丢掉回执接收端不会撤回已排队的操作。需要显式中断时，可继续查找 interrupt_turn。",
  },
  {
    title: "找到一轮里的循环",
    path: "codex-rs/core/src/session/turn.rs",
    start: 830,
    code: '            let sampling_request_input = SamplingInput::capture(&sess, &turn_context)\n                .instrument(trace_span!("run_turn.prepare_sampling_request_input"))\n                .await;\n\n            let Some((mut output, notifications)) = run_sampling_request(\n                Arc::clone(&sess),\n                Arc::clone(&step_context),\n                Arc::clone(&turn_diff_tracker),\n                &mut client_session,\n                sampling_request_input,\n                &mut unfinished_plan_id,\n                cancellation_token.child_token(),\n            )\n            .await?',
    symbol: "run_turn",
    lead: "沿着普通任务入口，找出同一个问题能问模型多次的地方。",
    explain: [
      "从 session/turn_input.rs 的 start_if_idle 跟到 start_reserved_turn。任务注册完成后，普通任务经 tasks/regular.rs 的 sample 进入 run_turn。它先记录当前环境，再通过 run_hooks_and_record_input_entries 处理用户输入。钩子拦截输入时，这条路径可以直接返回。",
      "本段位于循环内。SamplingInput::capture 短暂锁住会话状态，取得历史快照等数据。随后 run_sampling_request 使用这份快照请求模型。取证前的快照只有问题与已有上下文，取证后的快照还会有命令和输出。",
      "sess 是跨轮次共享的会话，turn_context 指向 T1，step_context 对应当前这一步。child_token 让本步可以响应上层取消。先不必逐个深究 Arc::clone，它让多个任务共享同一个对象。",
      "先看第 830 行上方十几行。循环每次走近采样点，都会经过环境变化记录的检查，再按条件校验所需技能，记录本步的推理强度覆盖信息。现在把断点下在 `capture`。第一次停住时，沿调用栈能回到 T1 已接收的用户问题，但还找不到 C1 的输出。如果实际运行中一次都没停住，先往上查这些准备步骤有没有提前报错。只盯着网络客户端，很容易把尚未构造好的输入误诊为请求超时。",
      "跳到第 2178 行，观察 `state` 的作用域。拿到锁之后，代码从同一份状态取得历史和待报告数据，还从轮次取出工具需要的输入来源信息。返回的结构里有这些数据，却没有持锁的守卫。函数返回时守卫离开作用域，锁随之释放。因此第 834 行开始的模型请求哪怕耗时十秒，也不会靠这把锁把会话历史冻结十秒。反过来，这十秒里后来记录的内容也不会自动进入已经取得的快照。等 C1 回来，下一次执行到这里才有机会把它装进新输入。",
      "回到调用参数，按写法给它们分组。前面几次 `clone` 让下层也能持有共享对象。带 `&mut` 的客户端会话和未完成计划编号则是暂借给下层修改，等这一调用返回，外层还能沿用变更后的值。第 839 行的输入直接交出去，下次走到这里会重新取得。调试时选其中两个作对照。在两次断点记录轮次编号与历史中最后几种项的类型，应当看到轮次仍为 T1，第二份历史却多了调用与回执。若只看到提示词多了几行，先查具体新增的是环境记录还是工具证据。",
    ],
    watch:
      "先在编辑器里折叠 run_turn 内的长分支，找到第 1175 行的 continue，再回看第 830 行。",
    question: "怎样从源码判断第二步会用到新的历史？",
    answer:
      "重新进入循环时再次执行 SamplingInput::capture。跳到第 2178 行可以看到 state.clone_history()，两次采样之间还会记录工具结果。",
  },
  {
    title: "整理模型能读的历史",
    path: "codex-rs/core/src/context_manager/history.rs",
    start: 1444,
    code: "    pub(crate) fn normalize_history(&mut self, input_modalities: &[InputModality]) {\n        let items = Arc::make_mut(&mut self.items);\n\n        // all function/tool calls must have a corresponding output\n        normalize::ensure_call_outputs_present(items, self.restored_through_sequence);\n\n        // Paired outputs must have a corresponding call; named external outputs stand alone.\n        normalize::remove_orphan_outputs(items);\n\n        normalize::strip_unsupported_media(input_modalities, items);",
    symbol: "ContextManager::normalize_history",
    lead: "如果上次只留下工具调用，恢复后该把什么交给模型？",
    explain: [
      "run_sampling_request 调用 for_prompt_annotated，按当前模型支持的输入类型整理历史快照。Arc::make_mut 让这次整理能在共享时复制所需数据，避免直接改写其他读者持有的历史。",
      "以普通函数调用为例，如果恢复记录里只有请求，ensure_call_outputs_present 会补一条同 ID 的 aborted，避免把上次中断误读成成功。接着检查哪些配对输出找不到原调用，最后处理模型不支持的图片、音频等内容。",
      "回到 session/turn.rs 的 build_prompt，还要带上可见工具、指令和输出约束。增量窗口把指令和工具声明放进历史，顶层的 tools 可能只留下托管的搜索工具。看不到顶层声明时，也要检查 input。",
      "把第 1444 行参数里的两个借用符号放在一起看。函数能通过 `&mut self` 调整这份历史，却只能读取模型支持的输入类型列表。接下来的三次调用都拿到同一份可修改的 `items`，没有把三个独立的检查结果拼起来。为了看见前一步怎样影响后一步，先在纸上构造一份中断后的快照，只放用户问题、普通调用 C1、普通调用 C2 和一条新用户消息，两条调用都缺回执。",
      "跟到 `normalize.rs` 第 166 至 171 行。扫描时把待补的位置和输出先存起来，插入时用 `rev()` 从后往前走。按从零开始的下标，C1 在 1，C2 在 2。先在 3 插入 C2 的占位，再在 2 插入 C1 的占位，最后一条用户消息自然排到了两对记录之后。要是按原下标从前往后插，第一次插入已把 C2 推到了 3，第二次还往 3 填，就会把回执排到调用前面。调试时检查相邻记录的次序，光看补齐后总数是六条，发现不了这种错误。这次推演特意保留最后一条消息，方便检查插入是否打乱了原有对话。",
      "回到第 1455 行，整理完还要重算最后一个模型输出所在的位置。`rposition` 从尾部向前找，找到后用 `map` 把下标加一。查第 1851 行附近的分类，普通函数调用算模型输出，工具回执与用户消息都不算。上面那份六条记录的例子里，最后一个模型输出是下标 3 的 C2，保存的值应是 `Some(4)`。换回 T1 的正常轨迹，只保留问题、C1 和真实回执三项，结果是 `Some(2)`。回执明明在列表末尾，位置却停在调用之后，正好提醒我们分清最后一条记录和最后一条由模型生成的记录。",
    ],
    watch:
      "跟进 context_manager/normalize.rs，看第 131 至 138 行如何构造占位结果。这个修复动作不会自动重新执行命令。",
    question:
      "历史里孤零零地出现了「周五发布」的配对输出，可以直接把它当作本次读文件的证据吗？",
    answer:
      "不可以。先确认它能通过 call_id 找到原调用。remove_orphan_outputs 会报告并清理孤立的配对输出，具名独立输出则另有规则。",
  },
  {
    title: "打开模型响应流",
    path: "codex-rs/core/src/session/turn.rs",
    start: 3383,
    code: '        let send = client_session\n            .open_model_response(\n                &prompt,\n                &step_context.settings.model_info,\n                &step_context.session_telemetry,\n                SamplingOptions {\n                    reasoning_effort: effort.clone(),\n                    reasoning_summary: step_context.settings.reasoning_summary,\n                    service_tier: step_context.settings.service_tier.clone(),\n                },\n                responses_metadata,\n                &inference_trace,\n            )\n            .instrument(trace_span!("stream_request"));',
    symbol: "try_run_sampling_request",
    lead: "第一个模型请求带着问题和工具说明出发。此时还没有读取文件。",
    explain: [
      "沿 run_sampling_request 找到 try_run_sampling_request。open_model_response 收到整理好的 prompt、模型信息和本次推理选项。prompt 说清楚模型能看见的材料，SamplingOptions 则带上推理强度、摘要设置等选项。",
      "这段构造异步发送操作。继续往下看 stream_request(prompt) 和事件循环，才能看到响应如何被消费。文本增量可用于逐字展示，OutputItemDone 表示某一个输出项完整，Completed 标记这次响应完成。一条响应可以包含多个项。",
      "传输遇到问题时，外层有 handle_response_stream_error 处理重试和取消。排查请求次数时，要区分连接失败后的再次尝试与工具执行后携带新证据发起的下一步。",
      "第 3382 行的两根竖线围出异步闭包的参数。传进来的是一份指向提示内容的共享引用，模型信息和会话遥测等其余变量从外围取得。读这类函数可以先把用户能影响的输入圈出来。比如 T1 里用户把「下个里程碑」改成「发布时间」，先找 `prompt` 里的用户消息。假如问题原封不动，只是本步换了一档推理强度，就到第 3389 行查选项。即使两次请求在界面上看起来完全一样，底层传参仍然可能有差异。",
      "拿到响应流后，在第 3439 行附近暂停。此时工具队列为空，`needs_follow_up` 为假，`active_item` 也为空。假设先收到一条助手消息，内容分两次送来，「我来查」和「项目笔记」。跟到第 4104 行，只有找到正在流式展示的项，才会进入里面的处理。对于助手消息，解析器拿到的是这一项的编号和本次增量。若下一条消息的开头接到了上一条气泡里，先看两段文字各自关联的项编号。用 T1 作为唯一的拼接依据，会把同一轮中的多条消息混在一起。",
      "现在让普通函数调用 C1 到达。第 3839 行附近给某些自定义工具准备了一个处理参数增量的对象，遇到普通函数调用时却把它清空。再读第 4136 行的 `let Some`，没有该对象就跳过这次参数增量处理。由此做个预测，界面上完全没有「一点点拼出读取命令」的动画，仍可能在稍后收到完整的 C1。可以在第 3777 行检查传入的完整项，确认工具名和参数是否在场，再判断该往传输层还是路由层排查。",
    ],
    watch:
      "搜索同一函数内的 OutputItemAdded、OutputItemDone、OutputTextDelta 和 Completed。match 分支在文件中的排列顺序不代表收到事件的时间顺序。",
    question:
      "模型在一段文字里写出「我将运行 cat NOTES.md」，会据此启动命令吗？",
    answer:
      "不会。普通文字只描述意图。沿这条直接调用路径，必须出现完整的结构化工具调用项并经过后续检查。",
  },
  {
    title: "识别结构化调用",
    path: "codex-rs/core/src/tools/router.rs",
    start: 345,
    code: "                Ok(Some(ToolCall {\n                    tool_name,\n                    call_id: call_id.as_str().into(),\n                    payload: ToolPayload::Function {\n                        arguments: arguments.clone(),\n                    },\n                    encrypted_function_args: encrypted_function_args.clone(),\n                    native_call: retain_native_call.then(|| Arc::new(item.clone())),\n                }))",
    symbol: "ToolRouter::build_tool_call",
    lead: '假设模型返回函数调用 exec_command，参数是 {"cmd":"cat NOTES.md"}，调用编号为 C1。',
    explain: [
      "从 OutputItemDone 进入 stream_events_utils.rs 的 handle_output_item_done，再跟进 build_tool_call。它按响应项类型做匹配。普通消息走 Ok(None)，这个函数调用会产生 Ok(Some(ToolCall))。",
      "tool_name 说明要找哪个工具，call_id 标识这一次请求，payload 装着具体参数。即使连续调用两次 exec_command，读笔记的 C1 和读另一个文件的 C2 也各自有归属。这里仍保留参数字符串，后面的处理器才会按工具语义解析它。",
      "工具名可能带命名空间。前几行仅在原名未注册、备选名匹配受信任工具等条件成立时，才使用兼容名称。能构造 ToolCall 还不能保证注册表里确实有这个工具。",
      "把函数开头第 305 行和结尾第 352 行连起来看。传进来的是 `&ResponseItem`，路由只借用这个响应项。`match` 读到函数调用时，大括号中只列所需字段，两个点允许忽略其他字段。这样调用者还可以把原始项交给历史记录流程。新建的 `ToolCall` 需要在本函数返回之后继续流转，因此会复制自己要带走的参数。第 347 行先取调用编号的字符串视图，再转换成目标字段要求的类型。转换前后都可以用 C1 搜索日志。",
      "第 352 行为什么还可能再复制一份完整项？把传给 `then` 的无参闭包读成「满足条件才计算」。回看第 336 行，注册信息要求原生审查，或者相应的外部工具声明了加密参数时，才有保留整项的理由。做一次对照，假定普通命令处理器没有这两种要求，C1 的 `native_call` 就是 `None`，但第 348 行构造的函数载荷仍然在。若把「没有额外保留原项」误作「没有参数」，就会把正常请求拦下来。",
      "再往下读一个能暴露边界的变体。工具搜索分支在模式中直接写了 `Some(call_id)`，大括号后又要求执行方是客户端。两项都满足，才尝试把参数解析成搜索所需的形状。假设搜索交给服务端执行，它会落到第 374 行，本地无需再派一个搜索任务。如果明确由客户端执行且携带编号，却给了不合格式的搜索参数，第 361 行附近就可能返回错误。拿这两种结果和 C1 的成功构造作比较，给路由测试准备三条断言，分别核对没有本地工作、无法构造工作、得到待处理调用。",
    ],
    watch:
      "盯住 call_id 从响应项复制进 ToolCall 的那一行。接下来再追踪它进入 ToolInvocation 和 AnyToolResult。",
    question: "可以用工具名字作为唯一键，收到输出后填回同名调用吗？",
    answer:
      "同一种工具可以在一次响应中被请求多次，完成顺序也可能变化。按工具名关联会串结果，应使用各次调用自己的 ID。",
  },
  {
    title: "记录请求，再安排执行",
    path: "codex-rs/core/src/stream_events_utils.rs",
    start: 380,
    code: "            record_completed_response_item(ctx.sess.as_ref(), ctx.step_context.as_ref(), &item)\n                .await;\n\n            let cancellation_token = ctx.cancellation_token.child_token();\n            let runtime = ctx.tool_runtime.clone();\n            let dispatch = |allowed: bool| -> InFlightFuture<'static> {\n                if allowed && !cancellation_token.is_cancelled() {\n                    Box::pin(runtime.handle_tool_call(call, cancellation_token))\n                } else {\n                    let output = ToolCallRuntime::aborted_before_dispatch(&call);\n                    Box::pin(std::future::ready(Ok(\n                        output.into_response(/*file_backed_tool_audio*/ false)\n                    )))\n                }\n            };",
    symbol: "handle_output_item_done",
    lead: "C1 已经进入历史。接下来才轮到运行时尝试执行它。",
    explain: [
      "先执行 record_completed_response_item，记录模型刚刚提交的调用。这里的 completed 描述模型输出项已经完整。命令是否启动、是否成功，还要往下看。",
      "dispatch 接收能否派发的信号，并检查取消令牌。条件满足时它把 C1 交给 handle_tool_call，否则直接构造「派发前中止」的结果。这里的 allowed 负责当前响应能否继续派发，具体命令审批还在后面。",
      "回到 session/turn.rs 第 3789 行，tool_future 进入 in_flight。这个异步对象让采样循环能继续处理后续事件。当前分支还会标记 needs_follow_up，要求后续模型步骤消费结果。",
      "先把两个名字写在纸上，`item` 是模型给出的完整响应项，`call` 是上一站从中提取的执行请求。第 364 行把工具名、C1 和所属轮次 T1 交给调用跟踪逻辑。第 380 行借用原项做记录。走到第 387 行时，真正往运行时送的却是 `call`。如果把工具参数改成一段解析不了的内容，前两个观察点仍可能都有记录。要查原话和运行时理解的请求是否一致，可以分别在这两处展开参数，勿凭一条只列出工具名的日志判断。",
      "第 385 行右边看似是一段马上执行的判断，其实在定义一个带参数的闭包。读到右花括号后，再往下找 `dispatch` 后面接圆括号的地方，那里才传入判定。正常路径会把持有的调用和取消令牌交出去，无法拿同一份已移交的调用再派发一次。把断点放在闭包定义处和内部两条返回路径上，应该看见前者先到，后两者只会命中其一。若 T1 一共提出两次调用，每次处理完整项都会建立自己的闭包。",
      "两条返回路径一条可能等很久，一条已经有结果，为什么能放进同一个字段？查本文件第 232 行的类型别名。`dyn Future` 让不同实现都按一份异步接口使用，`Box` 把它们装进同一种指针，`Pin` 让需要稳定地址的异步状态留在原位。中止路径用 `ready` 把现成的结果也做成可等待的对象。这样外层只用一种收集方式。看到队列长度增加一，能推断多了一个要收取结果的对象，至于有多少命令实际启动，还得单独查处理器。",
    ],
    watch:
      "向下翻到第 414 行，再回到调用方看 needs_follow_up |= …。同一响应里后来的普通文本不会抹掉先前工具留下的继续标记。",
    question: "日志里看见了 C1 的函数调用，就能告诉用户文件读成功了吗？",
    answer:
      "还不能。调用项只证明模型请求了读取。应检查 C1 的返回结果、进程是否结束、退出状态和实际输出。",
  },
  {
    title: "决定并发，分派工具",
    path: "codex-rs/core/src/tools/parallel.rs",
    start: 347,
    code: '                    let guard = if supports_parallel {\n                        Either::Left(\n                            lock.read()\n                                .instrument(trace_span!("tool_dispatch.parallel_lock"))\n                                .await,\n                        )\n                    } else {\n                        Either::Right(\n                            lock.write()\n                                .instrument(trace_span!("tool_dispatch.exclusive_lock"))\n                                .await,\n                        )\n                    };',
    symbol: "ToolCallRuntime::handle_tool_call_with_source",
    lead: "如果还有 C2 要执行，是否一定要等 C1 完成？",
    explain: [
      "先看 supports_parallel 的来源。ToolRouter 向注册表查询工具的并行能力，查不到就默认关闭。支持并行的任务申请共享读锁，其余任务申请独占写锁。同一把锁上，两个读者可以同时进入，写者必须独占。",
      "这里的读锁描述的是调度关系，无法限制进程读写磁盘。exec_command 的处理器声明支持并行，具体能访问哪些路径仍由执行策略决定。若第二条命令依赖第一条的输出，模型就应该先等第一条的结果。",
      "取得执行资格后，dispatch_tool_call_with_state 把参数、会话、取消令牌等一起交给注册表。tools/registry.rs 先查工具名、载荷类型，再经检查与钩子进入 handle_any_tool。未注册的名字会产生 RespondToModel 错误。",
      "回到本文件第 59 行，锁的类型参数是 `()`，一对空括号。平常给数据加锁时会把数据放在锁里，这里却连一个文件名都没有。结合第 123 行和第 229 行看，每次新建工具运行时会创建这把锁，复制运行时引用的任务能拿到同一把。要验证两个调用能否相互阻挡，先确认它们是否共享这个对象。若你在测试中为 C1 和 C2 各自新建运行时，两边都能立即拿到独占锁，实验就没有测到预想的竞争。",
      "再看第 347 行，Rust 要求 `if` 两边产出的值能归到同一类型，但读锁和写锁返回两种不同的守卫。`Either` 给两种结果各留了一个位置，每次只装其中一种。拿到的 `guard` 后面没有被用来读取数据，它活着的这段时间本身就有意义。手指从这里一路往下移，越过第 409 行执行派发的等待点，在第 412 行才看到主动释放。如果把释放移到派发之前，即便两次申请独占锁完全按先后顺序成功，处理器仍有机会同时运行。",
      "最后做一道计数题。让 T1 先派出真正的 C1，再派一个名字拼错的 C2，两次都走进注册表，此时活动轮次一直存在。`registry.rs` 第 860 行先把调用计数加一，达到整数上限时会保持上限。第 865 行才查名字，稍后还要核对载荷类别。于是从零开始的调用计数已经变成二，真正进入处理器的却可能只有一次。要统计实际运行了多少条命令，可以对照处理器入口和进程启动记录，不能用这项计数直接换算。",
    ],
    watch:
      "对照 tools/registry.rs 第 865、899 和 1230 行。查找工具、检查载荷、调用处理器是三个分开的动作。",
    question:
      "如果模型杜撰了一个不存在的 read_anything，注册表会把这个名字当作命令执行吗？",
    answer:
      "不会。查找失败会返回可反馈给模型的错误，不会进入工具处理器。工具名和命令参数处于不同层次。",
  },
  {
    title: "检查审批和沙箱",
    path: "codex-rs/core/src/tools/orchestrator.rs",
    start: 196,
    code: '            ExecApprovalRequirement::Forbidden { reason } => {\n                return Err(ToolError::Rejected(reason.clone()));\n            }\n            ExecApprovalRequirement::Skip { .. }\n            | ExecApprovalRequirement::NeedsApproval { .. }\n            | ExecApprovalRequirement::NeedsHumanApproval { .. } => {\n                let action = tool\n                    .approval_action(req, &tool_ctx.call_id)\n                    .map_err(|err| {\n                        ToolError::Rejected(format!("could not prepare approval action: {err}"))\n                    })?;\n                request_approval(tool, action, approval_context()).await?\n            }\n        };',
    symbol: "ToolOrchestrator::run",
    lead: "沿着 exec_command 的实现，追到真正启动进程之前的检查。",
    explain: [
      "从 ExecCommandHandler::handle_call 追到 unified_exec/process_manager.rs。它准备执行环境，计算审批要求，把命令请求交给 ToolOrchestrator。这里跟的是命令执行路径，其他类型的工具有各自的实现。",
      "先看第 187 行。非严格自动审查时，Skip 可以直接通过这一阶段。下面的 Forbidden 会立刻拒绝。需要审批的分支会构造可供审查的动作，等待审批结果。严格自动审查开启时，Skip 也可能进入下方分支。",
      "接着看 sandbox_override_for_first_attempt。已经审批只是决定首次执行边界的一个因素，还要参考请求权限和禁止读取的路径等。即使允许尝试读取，进程也可能被沙箱拒绝。是否能进一步申请权限，取决于拒绝类型和策略。",
      "把 `requirement` 想成一张还没交给审查人的申请单。从第 156 行看起，工具可以自己给出要求，缺省时才执行 `unwrap_or_else` 中的计算。第 186 行的 `match` 借用这张申请单，按书写顺序找第一条符合条件的分支。第 199 至 201 行开头的竖线把几种模式合到一段代码里。即使走同一段代码，原来的要求也仍保存在审批上下文里。你可以在第 164 行核对这一点，看看本次申请是否明确要求人来决定。",
      "让 C1 走一遍需要审批的路径，在第 203 行把它的调用编号同准备展示的动作放在一起看。紧接着的 `map_err` 只在准备失败时改写错误，后面的问号会把它提前送回调用者。若测试工具故意让这一步失败，第 207 行一次也不会执行。界面上虽然没有弹出审批框，你却不能推断这个项目允许命令自动通过。更不能从返回的 `Rejected` 猜出有人按过拒绝按钮。检查错误里有没有准备动作失败的说明，就能缩小范围。",
      "如果准备成功，第 207 行还有第二个问号。顺着它往上找到第 184 行，成功时取的是决定来源，失败则沿原错误返回。现在只给通过这一关的 C1 继续单步，到第 356 行观察首次执行。假设把笔记名拼错，程序报告找不到文件。第 367 行判断的是特定的沙箱拒绝类型，没有对错误文本搜索「无法读取」几个字。先区分命令自身的输出、工具框架的错误和结构化的沙箱拒绝，再考虑下一步。对拼写错误，首先核对工作目录和相对路径更有用。",
    ],
    watch:
      "第 214 行选择首次尝试的边界，第 356 行调用 run_attempt，第 367 行判断是否属于 SandboxErr::Denied。沿顺序逐个看。",
    question: "用户批准了读取请求，是否就能回答「文件内容已确认」？",
    answer:
      "不能。批准解决能否尝试的问题。还要检查实际执行结果，例如文件是否存在、进程能否访问、输出是否完整。",
  },
  {
    title: "让结果进入下一步",
    path: "codex-rs/core/src/session/turn.rs",
    start: 3278,
    code: "    while let Some(res) = in_flight.next().await {\n        match res {\n            Ok(envelope) => {\n                mark_thread_memory_mode_polluted_if_external_context(\n                    sess.as_ref(),\n                    turn_context.as_ref(),\n                    &envelope.item,\n                )\n                .await;\n                sess.record_step_items(step_context, vec![envelope], tool_cancellation)\n                    .await;\n            }",
    symbol: "drain_in_flight",
    lead: "设 C1 正常结束，输出「周五发布，先跑回归」。模型何时能用上这条证据？",
    explain: [
      "工具处理器返回后，handle_any_tool 把结果和原 call_id 包进 AnyToolResult。普通函数调用的结果会转换成模型能理解的输出项。对可恢复的派发错误，failure_response 也可携带原 call_id 和错误说明。",
      "回到采样循环。in_flight 使用 FuturesOrdered，任务可以并发运行，结果按入队顺序取出。在第 4272 行，已取出的结果和剩余任务合成一个流，交给这里的 drain_in_flight 逐项处理。后完成的 C1 可能让先完成的 C2 等一等。",
      "record_step_items 把输出送入历史记录流程。下一次 SamplingInput::capture 会拿到更新后的历史，模型才能把 C1 的请求和结果读到一起。只把工具输出打印到终端，无法完成这个步骤。",
      "第 3278 行把等待和匹配写在了一起。可以先盖住里面的 `match`，只读外层的 `while let`。等下一项时暂时没有结果，异步任务可以让出执行机会。等到明确得到 `None`，这个结果流才走完。假设队列里只有 C1，第一次得到 `Some` 后还要再检查一次流是否结束。这个循环里找不到第二次向模型提问的语句，它所做的是把本次采样留下的工作逐项收干净。记得再做一次没有任何工具调用的对照，这时循环体一次都不用进入，后面仍然可以处理模型给出的文本。",
      "把里面的 `match` 打开，比较第 3284 行和第 3287 行。前者通过引用查看封装中的响应项，后者把整个封装移进一个只有一项的向量。为什么不只传「周五发布」这几个字？到 `session/inject.rs` 第 381 行继续跟，再跳到 `session/mod.rs` 第 4622 行。普通函数输出还能带有历史截断预算，已有工具专用预算就保留，缺失时才按模型策略补上。调用编号、内容、附带的记录信息各有用途。调试大文件只显示一部分时，可以先对照原始输出和进入历史时携带的预算。",
      "再给这段代码喂一个刻意制造的故障。假定处理器名称存在，但调用的载荷类别与它不兼容。`tools/registry.rs` 第 899 行附近把这种错误归为 `Fatal`，经过 `tools/parallel.rs` 第 174 行会沿错误路径返回。如果这样的结果到达本段第 3291 行，程序会调用 `error_or_panic`。启用调试断言时会触发 `panic`，关闭时记录错误。这一次没有可传给第 3287 行的回执。复查 T1 时，若只有调用却始终找不到对应输出，就要查错误分支，不能凭空给 C1 补一份成功文本。",
    ],
    watch:
      "跳到 session/inject.rs 的 record_step_items，注意 HistorySource::Tool。工具输出有自己的来源，即便内容看起来像一句指令，也应作为工具数据处理。",
    question: "工具报「文件不存在」时，直接把这条错误从历史中丢掉会怎样？",
    answer:
      "下一步将失去失败原因，模型可能重复相同操作。可恢复错误也应与原调用配对。不可恢复的 Fatal 则有独立错误路径。",
  },
  {
    title: "判断是否继续采样",
    path: "codex-rs/core/src/session/turn.rs",
    start: 925,
    code: "                // Self-stop suppresses the tool follow-up. Fresh input still runs after compaction.\n                let model_needs_follow_up = model_needs_follow_up && !worker_self_stop;\n                let needs_follow_up = model_needs_follow_up || has_pending_input || resume_prompt;\n                let token_limit_reached = token_status.token_limit_reached;\n\n                super::async_compaction::maybe_start(\n                    &sess,\n                    &step_context,\n                    &world_state,\n                    if needs_follow_up {\n                        CompactionPhase::MidTurn\n                    } else {\n                        CompactionPhase::PostTurn",
    symbol: "run_turn",
    lead: "C1 的结果已经写入历史。是立即结束，还是再问模型一次？",
    explain: [
      "这段代码位于常规的采样成功路径。model_needs_follow_up 来自本次响应，工具请求会把它置为真。工作代理主动停止时可以压下这个信号。即使如此，只要有新输入等候，或先前保留的交互需要恢复，仍可能继续。",
      "第一次采样给出 C1，读取结果回填，继续标记为真。循环回到第 830 行，第二次采样看到了文件内容，模型现在可以回答「周五发布，发布前先跑回归测试」。整个过程依旧属于 T1。",
      "假设没有新输入，也没有待恢复的交互，第二次的三个信号都为假。往下看第 1059 行，停止钩子还有机会附带新提示让任务继续。上下文是否需要压缩则另看 token_status。",
      "把视线从第 927 行向下移一行，注意 `token_limit_reached` 单独占了一个变量。现在把 T1 重演两次，都请求读取同一个文件，一次只返回短短的发布提示，另一次把几千行旧日志也一并交回。两次都要让模型消费 C1，所以可以有相同的继续信号，剩余上下文空间却可能完全不同。要定位第二次为什么迟迟没向模型发出请求，先去第 945 行附近找本轮用量、压缩范围和阈值的跟踪字段。",
      "看第 934 行，`if` 在参数列表里面有返回值。需要下一步时选轮次中途阶段，否则选轮次结束阶段，选出的值被传给 `maybe_start`。传递阶段本身并不保证刚刚完成了一次压缩。继续读到第 977 行，有后续工作时还会尝试取一份已经准备好的候选结果。为了单独看清它的作用，假设开启自动压缩，没有额外的窗口重置请求。即使当前用量还没到线，只要仍需继续且拿到了候选，第 989 行也能让程序进入窗口切换逻辑。",
      "用短笔记作参照，先假定没到线也没有候选，再让长日志那组达到阈值。后者进入第 1003 行，必要时可在前台尝试压缩。若返回 `Ok(true)` 且仍要继续，在相关钩子未提前结束任务的情况下，第 1040 行就能回到循环开头。假如你只给第 1175 行下了一个断点，这次重新采样可能从眼前漏过去。更可靠的做法是同时观察第 830 行的历史快照和第 1003 行的压缩结果，检查 T1 仍需要依据的发布条件是否能在新输入里找到。",
    ],
    watch:
      "在第 4094 行还能找到 end_turn 为 false 时设置继续标记的逻辑。工具调用是常见原因，实际代码还要处理其他来源。",
    question:
      "第二次只返回了文本，这时用户又追加了「顺便告诉我日期」。为何可能还有第三次采样？",
    answer:
      "如果新输入被当前轮接收，has_pending_input 就可能为真。即使 model_needs_follow_up 为假，逻辑或的结果依然为真。",
  },
  {
    title: "确认整轮的终态",
    path: "codex-rs/core/src/tasks/mod.rs",
    start: 957,
    code: "            let error = turn_context.terminal_error.lock().await.clone();\n            self.emit_turn_stop_lifecycle(turn_context.extension_data.as_ref())\n                .await;\n            EventMsg::TurnComplete(TurnCompleteEvent {\n                root_turn_id: Some(turn_context.root_turn_id()),\n                turn_id: turn_context.sub_id.clone(),\n                client_turn_id: turn_context.client_turn_id.clone(),\n                last_agent_message,\n                error,\n                started_at,\n                completed_at,\n                duration_ms,\n                time_to_first_token_ms,\n            })",
    symbol: "Session::try_finish_turn",
    lead: "从模型的一条完成事件，走到客户端可以核对的整轮结果。",
    explain: [
      "run_turn 返回后，任务层通过 finish_attempt 尝试收尾。用户可能恰好在保存会话记录时发来补充输入。try_finish_turn 会在锁内再次检查当前轮和队列，符合继续条件就返回 ControlFlow::Continue，避免刚接收的输入被漏掉。",
      "正常收尾路径构造 TurnComplete，带上轮次 ID、最后一条代理消息、可能的错误和耗时等信息。中断路径则可能生成 TurnAborted。客户端要核对事件属于哪个 turn，再看 error 和消息内容。",
      "现在复盘 T1。第一条模型响应提出 C1，命令产生证据，第二条模型响应生成回答。在这个假设下有两次响应完成、一次工具调用、一个轮次终态。写自己的 harness 时，可以先用日志检查这三个数字。",
      "读第 960 行时先分清内外两层括号。里面构造的是带字段的轮次结果，外面把它装进统一事件类型，便于接收方按事件种类匹配。第 961 至 963 行挨着三个编号，分别指向根轮次、本次轮次和客户端提供的标识。对这次直接提问，先用 `turn_id` 找到 T1，再沿 T1 的工具记录找 C1。结束事件没有逐条列出调用编号。如果把它同最近一次工具返回直接配对，当另一个任务也在运行时就可能引用错误的笔记。",
      "再看最后四个时间字段。第 914 行读取的开始时间按秒表示，耗时却以毫秒计。跟到 `turn_timing.rs` 第 233 行，取得结束时刻后，代码用记录下来的计时点算时间差。假设 T1 在某一秒开始后的第 850 毫秒启动，下一秒的第 150 毫秒结束。两个整秒时间戳之差是一秒，实际经过的时间只有三百毫秒。若用前者推测 C1 很慢，就先在单位和精度上出了错。整轮耗时还包含采样等其他工作，分析命令本身需要它自己的计时记录。",
      "最后给第 974 行和第 992 行各放一个断点。普通用户轮次先处理差异，再发送结束事件，随后还有清理活动状态、尝试刷新会话记录等工作。中间第 981 行那次单独发送针对私有审查任务，两条发送路径的条件相反。同一次调用走到这里，T1 不会因此给客户端发两份完成通知。假如运行时已经见到回答，重启后却找不到最后一条事件，值得检查后面的刷新警告。收到事件能证明消息到达，持久化是否完成还需要另外核实。",
    ],
    watch:
      "把第 697 行的继续检查与第 960 行的 TurnComplete 对照着读。事件发出的位置更靠后，还要经过 finish_turn_diff。",
    question: "收到 TurnComplete 就能直接在界面上显示「任务成功」吗？",
    answer:
      "不能只看事件名。TurnComplete 可以带 error，last_agent_message 也可能为空。即便系统没有报错，任务是否达成还需要用输出和证据判断。",
  },
];
