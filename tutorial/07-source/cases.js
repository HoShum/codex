// 按功能走读 Codex cfbdbdcc4a6308425c91e70d30fca332f1bdd530。focus 使用原文件行号。
window.sourceCases = [
  {
    title: "发一句 Hi，怎样追踪它去了哪里？",
    lead: "终端里只敲两个字母，服务端却已经创建了一串编号。用这条最短的消息，找出提交回执、模型响应和任务结束分别发生在哪儿。",
    path: "codex-rs/app-server/src/request_processors/turn_processor.rs",
    symbol: "TurnRequestProcessor::turn_start_inner",
    start: 916,
    code: "        self.outgoing\n            .record_request_turn_id(&request_id, &turn_id)\n            .await;\n        let turn = Turn {\n            id: turn_id,\n            client_turn_id: None,\n            root_turn_id: Some(root_turn_id),\n            items: vec![],\n            items_view: TurnItemsView::NotLoaded,\n            error: None,\n            status: TurnStatus::InProgress,\n            started_at: None,\n            completed_at: None,\n            duration_ms: None,\n        };",
    focus: [917, 920, 924, 926],
    explain: [
      "打开一个空闲线程，发出 `Hi`。假设这次只得到一句问候，没有工具、重试和其他输入。先做一个预测，客户端收到启动成功的回信时，回信里会有模型写出的第一句话吗？沿着下面这段构造返回值的代码，从最靠近用户的一层往回找。",
      "先到 `tui/src/app/user_turn_submission.rs` 看 `try_submit_user_turn`。它把输入交给应用服务客户端。服务端在当前文件的 `turn_start` 校验请求，再进入 `turn_start_inner`。往上翻到第 847 行，`start_or_steer_turn` 把用户输入和设置、附加上下文、跟踪信息一起交给核心层。",
      "把每个编号写在不同的纸条上。线程编号标识这段会话。请求编号用来回答客户端刚发来的那条请求。轮次编号标识这一次工作。这里的 `record_request_turn_id` 把后两者关联起来。即使下一条消息仍属于同一个线程，定位它时也不必靠正文或时间猜测。",
      "注意 `items` 是空数组，旁边的 `items_view` 标明这份回执没有加载条目，状态仍为进行中。此处空数组不能证明模型没有输出。真正的问候要沿另一条路径找。从 `core/src/session/turn.rs` 的 `run_turn` 进入采样，在 `try_run_sampling_request` 中看文本增量和响应完成事件，再去 `core/src/tasks/mod.rs` 的 `try_finish_turn` 查轮次终态。",
      "假设用户在回复过程中又发了一句「用中文」。回到本函数第 875 行，分清 `Started` 与 `Steered` 两个结果。后者意味着这次提交被接到已有轮次。于是两条客户端请求有可能指向同一轮工作。只数输入框按下回车的次数，会把这段执行轨迹看成两轮。",
      "要追到内部调度，再去 `core/src/session/handlers.rs` 找 `submission_dispatch_span`。这段代码把提交编号和操作类型放进跟踪记录，还会尝试接上上游的跟踪上下文。若上游上下文无效，它可以记录警告。用标识串起各层事件，通常不需要把用户的整段输入复制进诊断信息。",
      "排查一次没有回音的问候，可以按编号分段定位。没有启动回执，先查连接和提交结果。已有轮次编号，去追同一轮的事件。若有文字但没有正常终态，再查中断、错误或仍在处理的工作。断线时核心层可能已经接受了输入，重新提交之前先核对线程状态。",
    ],
    watch:
      "把第 917 行和第 926 行连起来读。前者提供后续追踪的线索，后者告诉你这份回信描述的是哪个阶段。",
    question: "连续发两次相同的 Hi，怎么区分新开一轮和向当前轮补充输入？",
    answer:
      "对照两次请求各自的路由结果及返回的轮次编号。若第二次被接到原轮次，两条请求可以共享一个轮次编号。若第一次已经结束，第二次成功开启了新工作，就应观察到新的轮次编号。正文完全相同也不影响这项核对。",
  },
  {
    title: "系统提示与项目指令怎样合到一起？",
    lead: "用户只输入「按惯例写摘要」。模型怎么知道团队要求注明回归状态？先把基础指令、项目约定和这次任务分开追踪。",
    path: "codex-rs/core/src/session/mod.rs",
    symbol: "Session::initialize",
    start: 1150,
    code: "        let base_instructions = config\n            .base_instructions\n            .clone()\n            .or_else(|| conversation_history.get_base_instructions().map(|s| s.text))\n            .unwrap_or_else(|| render_model_instructions(&model_info));",
    focus: [1150, 1153, 1154],
    explain: [
      "假设团队在仓库根目录写了一条约定「发布摘要必须标记回归状态」，客户端子目录还写了一条「写清测试覆盖的平台」。现在从客户端目录开始工作。你在输入框里看不到这两句，模型却有机会在第一步就考虑它们。先别急着去找一整段拼好的系统提示。",
      "片段首先处理**基础指令的来源**。配置显式提供了内容就采用配置。没有时尝试取会话历史带来的基础指令，再缺少才根据模型信息渲染默认指令。这里几个候选经过选择后得到一份基础文本。项目文件的查找由另一段代码负责。",
      "顺着 `core/src/agents_md.rs` 的 `load_project_instructions` 看。它先检查项目的信任状态和文档预算。按默认项目根标记找到仓库后，沿仓库根到当前目录逐层选择说明。某一层先看 `AGENTS.override.md`，再看 `AGENTS.md` 和配置的后备名称。同一层的两份说明不会因为都存在就一起拼入。",
      "给根目录的说明加一大段过期变更记录，故意让它耗尽文档额度。`read_agents_md` 按字节扣减同一环境里的剩余预算。后面的文件可能只读到一部分，甚至被跳过。目录上有这份文档，模型这一步却未必能看到其中的关键句。排查时要找实际选中的路径和加载警告。",
      "回到 `core/src/session/mod.rs` 第 5426 行附近，项目说明加载与工具准备会在这里汇合。再看 `top_level_instructions` 和 `core/src/session/turn.rs` 的 `build_prompt`。在使用增量工具的窗口里，指令和工具声明可以随历史携带。只查请求顶层的一个字段，容易低估实际输入。",
      "试着做一次单变量对照。保留相同配置与模型，分别从仓库根和客户端子目录重新发现项目说明。先在纸上列出每层可能选中的文件，再比对 `LoadedAgentsMd` 的来源信息。比较最终措辞只能看到差异，比较来源才能指出多出来的约定从哪里进入。",
      "最后把用户原话放回去。项目约定能告诉模型摘要要写哪些项目，却不能替代回归报告。假如模型知道必须注明状态，又没有证据说明测试通过，一份合格的草稿应写「状态待核实」。如果它直接写了「全部通过」，要分别排查约定是否送达、工具是否查询到结果、模型是否准确采用了证据。",
    ],
    watch:
      "第 1153 行的回退只在前一个候选缺失时执行。把「选择基础文本」和「另行加载目录约定」标在两条线上，再看它们在哪里参与请求。",
    question:
      "恢复旧会话后修改了项目里的 AGENTS.md，为什么只看这里的五行答不出模型会收到什么？",
    answer:
      "这五行只选择基础指令。还要检查工作目录和项目文档的发现、预算、实际加载时机，以及当前窗口如何携带说明。恢复的历史、最新项目文件和这一步请求是三份需要分别核对的材料。",
  },
  {
    title: "输入 @ 文件名，模型读到的是路径还是图片？",
    lead: "在终端的文件候选列表里选中 NOTES.md，再选中一张回归截图。两个动作看起来几乎一样，进入草稿的数据却有很大区别。",
    path: "codex-rs/tui/src/bottom_pane/chat_composer.rs",
    symbol: "ChatComposer::insert_selected_file_path",
    start: 2664,
    code: '        if Self::is_image_path(selected_path) && full_path.is_file() {\n            match image::image_dimensions(&full_path) {\n                Ok((width, height)) => {\n                    tracing::debug!("selected image dimensions={}x{}", width, height);\n                    let start_idx = token_range.start;\n                    self.draft.textarea.replace_range(token_range, "");\n                    self.draft.textarea.set_cursor(start_idx);\n                    self.attach_image(full_path);\n                    self.advance_past_completion_separator();\n                }\n                Err(err) => {\n                    tracing::trace!("image dimensions lookup failed: {err}");\n                    self.insert_selected_path(token_range, selected_path);\n                }\n            }',
    focus: [2664, 2665, 2671, 2676],
    explain: [
      "请先限定入口。这里追的是终端界面里从文件候选列表完成选择的操作。手动敲一段带 `@` 的普通文字、选中某个插件或在其他客户端上传附件，可能走别的代码。只凭最终屏幕上出现了文件名，无法判断走了哪条路径。",
      "先选 `NOTES.md`。普通文档会走片段之后的 `insert_selected_path`。去第 2951 行看，程序替换的是光标所在的那一小段输入，必要时为带空格的路径加引号。假设草稿里还放了一大段粘贴文字，其他位置的占位元素也得保留下来。这里做的是输入编辑，尚未读出笔记正文。",
      "再选 `report.png`。先判断路径是否像图片，目标是否为文件。随后尝试获得图片尺寸。成功时清掉当前补全词，把光标移回插入点，再调用 `attach_image`。到这一步，图片有了附件身份。读取尺寸只能说明能辨认一部分图像信息，完整内容仍可能在后面加载失败。",
      "沿 `user-input/src/resolved_user_input.rs` 的 `ResolvedUserInput::from_client` 看处理本地图片的一条路径。它尝试读取字节，成功或失败都带着原路径继续传递。到 `into_message`，文本和图像有不同的内容项，本地图片还可以根据准备策略立即处理或延后准备。最终请求还要考虑模型支持的输入类型。",
      "做一个不需要真的损坏文件的反例推演。假设候选项名叫 `report.png`，实际内容却是一段普通文字。第 2665 行获取尺寸失败，就会执行下面的路径插入分支。用户看到了文件名，程序却没有通过这条路径添加图片附件。此时追查视觉识别能力还太早。",
      "读源码时可以找同一模块里的 `attach_image_and_submit_includes_local_image_paths`。它关注提交后是否带上本地图片路径。再问自己，这个断言能否证明截图里的测试真的通过？界面级测试覆盖了附件交接，识别内容和核对版本还需要另一层证据。",
      "给定同一项任务「依据笔记与截图说明是否能发布」，应当分别找两份证据。普通笔记要确认正文是否已经通过其他上下文或工具进入请求。图片要确认附件实际可用、包含要看的区域，并能对应本次构建。截图里的绿色标记也可能属于上一次运行。",
    ],
    watch:
      "观察两个分支如何改变草稿。成功分支调用 attach_image，失败分支调用 insert_selected_path。切换到第 2951 行，检查路径中包含空格时的处理。",
    question: "选中图片后用户又把文件移走，模型一定能继续使用它吗？",
    answer:
      "要看文件何时被读取或复制。若字节已经保存，原路径变化未必影响当前附件。若只记下路径而下一阶段还要读取，可能收到失败说明。用附件准备结果和最终输入项核对，不能只看输入框里的缩略图。",
  },
  {
    title: "可靠的局部编辑，怎样知道究竟改了哪里？",
    lead: "上周与本周的摘要里都有「日期待定」。用户只要改本周那一行。跟着补丁走完匹配、执行和结果核对，尤其看失败时留下了什么。",
    path: "codex-rs/core/src/tools/handlers/apply_patch.rs",
    symbol: "execute_prepared_patch",
    start: 739,
    code: "    let mut orchestrator = ToolOrchestrator::new();\n    let mut runtime = ApplyPatchRuntime::new();\n    let result = orchestrator\n        .run(&mut runtime, request, &tool_ctx)\n        .await\n        .map(|result| result.output);\n    let (result, delta) = match result {\n        Ok(output) => (Ok(output.exec_output), Some(output.delta)),\n        Err(error) => (Err(error), Some(runtime.committed_delta().clone())),\n    };\n    emitter.finish(event_ctx, result, delta.as_ref()).await",
    focus: [742, 745, 747, 749],
    explain: [
      "先给自己一个限制，只允许改动 `SUMMARY.md` 的「本周计划」部分。假设模型读完以后，有人给文件开头加了一行说明。按旧行号定位会偏一行，只匹配「日期待定」又遇到两处同文。要让执行端知道意图，就得把小节标题和目标附近的原文也交给它。",
      "在当前文件查 `prepare_patch_request`。它先把补丁文字解析成结构化内容。`prepare_parsed_patch` 随后把当前工作目录、文件系统和沙箱上下文交给 `verify_apply_patch_args`。同一段相对路径随着工作目录变化可能指向另一份文件，所以审查要从确定目标开始。",
      "继续到 `apply-patch/src/file_update.rs`。`derive_new_contents_from_chunks` 读取原文，交给 `compute_replacements` 计算替换位置。如果补丁块提供了定位上下文，先搜索上下文，再从相应位置查找原有行。找不到上下文可以直接得到错误。重复文本仍要由补丁提供者尽量消除歧义，不能假定所有重复匹配都会被自动拦下。",
      "回到 `prepare_verified_patch`，程序还要整理受影响的路径和权限要求。片段中的 `ToolOrchestrator` 才把准备好的请求交给执行运行时。现在请读最容易跳过的错误分支。即使执行返回错误，这里仍把运行时已记录的改动交给结束事件。",
      "为什么失败时还要报告差异？在 `apply-patch/src/lib.rs` 找到 `apply_hunks_to_files`。处理多个文件时，前面的修改可能已经成功，后面写入时才出错。即便只写一个文件，写入也可能在部分改变内容后才报错。代码会在特定写入失败时标记差异不再精确。",
      "再换一个容易验证的例子，把旧标题「本周计划」改成「延期安排」，但保留下面的日期。若补丁明确依赖旧标题，匹配时就可能停下来。此时补救动作应该是重读新小节，判断这条日期是否仍对应原任务。为了让匹配通过而去掉唯一能辨认目标的条件，反而扩大了误改范围。",
      "因此验收要能回答两件事。本周标题下是否出现了新日期，上周的内容和同事刚加的说明是否保留。先后对照目标区域和改动范围，比搜索一句「周五发布」更有说服力。若程序返回失败，先查实际落盘内容，再决定是否重做尚未完成的部分。",
    ],
    watch:
      "第 747 行里，Err 旁边仍然有 committed_delta。沿着这个词查到运行时，想一想界面应当同时把哪些信息呈现给用户。",
    question: "两份文件的补丁只成功了一半，直接重放整份补丁会怎样？",
    answer:
      "第一份的原文可能已经变了，重放时匹配失败，也有可能重复追加。先读取两份目标文件，确认已经完成的部分和仍然缺失的部分。若涉及其他人刚做的编辑，还应把这些内容保留下来。",
  },
  {
    title: "谁来批准命令，自动审查又在何时介入？",
    lead: "用户同意生成摘要，命令却想写到共享归档目录。沿着一次需要审批的请求，分清选择审查人、得到决定和真正获得访问能力。",
    path: "codex-rs/core/src/tools/approvals.rs",
    symbol: "Session::request_reviewer_approval",
    start: 717,
    code: "        if ctx.requires_human_approval() {\n            user_prompt.await\n        } else if let Some(decision) = self.request_guardian_approval(action.clone(), ctx).await {\n            ApprovalResolution {\n                cancellation_reason: (decision == ReviewDecision::Abort)\n                    .then_some(McpApprovalCancellationReason::Interrupted),\n                decision,\n                source: ApprovalResolutionSource::Guardian,\n            }\n        } else {\n            user_prompt.await\n        }\n    }",
    focus: [717, 719, 724, 727],
    explain: [
      "把原本写在项目内的 `SUMMARY.md` 换成共享归档目录中的同名文件。人眼看起来只差一段路径，影响的读者和可写范围却可能全变。此时应先核对用户要求的范围，不能因为工具能拼出这条路径就默认用户想把摘要放在那里。",
      "在 `core/src/tools/orchestrator.rs` 看 `ToolOrchestrator::run`。它先根据工具提供的审批要求或默认策略判断能否继续。明确禁止时直接返回拒绝。允许跳过且不要求严格自动审查时可能无需进入审批。需要判断时，工具会构造具体的审批动作，包括本次请求的相关信息。",
      "再读当前文件的 `request_approval_with_user_prompt`。权限请求钩子可以明确拒绝。若某项检查必须由人作决定，钩子的允许也不能替它完成确认。片段里的函数接到的是已经走到选择审查人这一步的动作，所以没看到它被调用，未必意味着系统没有检查权限。",
      "第一条路是必须人工判断，直接等待用户答复。第二条路尝试 `request_guardian_approval`。取得自动审查决定时把来源记为 Guardian，批准、拒绝或中止都可能是决定。最后一条路对应没有拿到这种决定的情况，才转去等待用户。**明确拒绝与没有决定是两种不同结果。**",
      "继续向上读调用方第 652 行附近。即使取得普通批准，程序仍检查审批要求。需要人工确认的请求还会核对是否已经取消。随后回到编排器，结合审批结果、请求权限和文件系统限制确定首次执行边界。命令最终仍可能因无权限、磁盘问题或目标不存在而失败。",
      "可以把一次审查当成一张待核对的清单。先写用户允许的交付物，再写工具实际提议的路径、内容和作用范围，最后写执行时还要经过的资源限制。三项分别有依据才尝试执行。审批界面显示通过，却没有任何命令输出时，还要继续追踪执行阶段。",
      "试着把例子改回项目目录内的草稿。其他设置相同时，所需处理的权限条件可能也随之改变。调试审批问题时，先对照审查时展示的目标、实际采用的工作目录和执行结果。只翻聊天里的一句「可以」很难解释哪一次动作真正获准。",
    ],
    watch:
      "把第 719 行的 Some(decision) 读成「有一份决定」。这里匹配的是决定是否存在，具体结论还要继续看 decision。",
    question: "自动审查明确拒绝时，这个函数会再弹一次人工确认吗？",
    answer:
      "这条路径拿到了明确决定，会连同 Guardian 来源一起返回。最后的人工分支针对没有自动决定的情况。要继续完成目标，先看拒绝原因，寻找任务范围内允许的做法，例如先在项目目录生成供用户核对的草稿。",
  },
  {
    title: "Plan Mode 如何把一个问题交还给用户？",
    lead: "计划已经列出改哪些文件、跑哪些检查，唯独不知道摘要是给内部值班人员还是给客户。看看程序怎样停下来，让答案准确回到这一轮。",
    path: "codex-rs/core/src/tools/handlers/request_user_input.rs",
    symbol: "RequestUserInputHandler::handle_call",
    start: 69,
    code: "        let mode = turn.collaboration_mode().mode;\n        if let Some(message) = request_user_input_unavailable_message(mode, &self.available_modes) {\n            return Err(FunctionCallError::RespondToModel(message));\n        }\n\n        let args: RequestUserInputToolArgs = parse_arguments(&arguments)?;\n        let args = normalize_request_user_input_tool_args(args)\n            .map_err(FunctionCallError::RespondToModel)?;\n        let args = RequestUserInputArgs {\n            questions: args.questions,\n            is_blocking: mode == ModeKind::Plan,\n            auto_resolution_ms: None,\n        };",
    focus: [70, 75, 79, 80],
    explain: [
      "用户说「先给我一份更新发布说明的计划」。查阅仓库能找到发布模板，却不能替用户决定受众。内部说明可能要写出失败用例和负责人，对外公告则不能随意附上内部排障记录。这种会改变交付范围、又无法靠查文件确定的问题，值得主动问清。",
      "先在 `core/src/session/turn.rs` 搜索 `ModeKind::Plan`。计划模式会影响流式文本与计划内容的处理。再打开当前文件，会发现另一条独立的逻辑，专门处理模型发出的 `request_user_input` 调用。模型在聊天里写一句问号，与发起一项可以追踪答复的工具调用，走的路径不同。",
      "看第 63 行起的几次检查。限制了根线程能力的调用方可能被拒绝。接下来还要核对此时的协作模式是否在允许的列表中。即便能看到一份提问示例，也不能由此推断每个模式、每个子线程都能使用这项工具。",
      "在同目录的 `request_user_input_spec.rs`，`normalize_request_user_input_tool_args` 检查每个问题是否有非空选项，并允许其他回答。可以提供「内部值班说明」与「客户公告」两个选项，各用一句话说明相应范围。用户也可以补充「先写内部版，对外版另开任务」。",
      "片段把 `is_blocking` 与计划模式关联起来。继续往下看，这个同步提问处理器仍会等待 `Session::prompt_user` 的答复。`core/src/session/mod.rs` 中的实现先向活动轮次登记待答问题，把回复编号、调用编号和轮次编号随事件发出，再等待与这次登记匹配的回答。这里不能用阻塞标记简单判断函数有没有等待。",
      "还有一条适合自查的线索。在 `core/src/session/prompts.rs` 找 `question_reply`，再在会话实现里找 `answer_question`。试着让一张旧问题卡片留在纸上，假设原轮次已经结束。只凭选项文字相同就把这份旧答案用于新计划，显然会混淆用户当时答应的范围。",
      "答案到达后，处理器把内容序列化成工具结果，下一步模型便能据此修改计划。若等待被取消，调用方可能收到未能取得答复的错误。此时可以说明受众仍需确定，不能把排在第一位的选项当成用户已经选中。即便受众已确认，也还需遵守用户要求的「先给计划」。",
    ],
    watch:
      "第 79 行决定事件中的阻塞标记。接着看第 84 至 91 行的 await 和取消错误，再到 session/mod.rs 找 reply_id 如何生成。",
    question:
      "两个问题同时出现在界面上，用户只回答了其中一个，程序怎么避免把答案交给另一项调用？",
    answer:
      "针对不同的待答请求，先通过登记的回复编号找到对应等待者，轮次和调用编号可用于追踪来源。同一份请求里的多道题也需要按各自的问题标识解读。不能仅按屏幕位置或回答先后猜测所属问题。",
  },
  {
    title: "上下文还剩多少，何时才会触发压缩？",
    lead: "进度条只剩一小格，有时下一步还能照常执行，有时却要先整理历史。亲手算两遍，就能看出界面余量和内部执行条件的差别。",
    path: "codex-rs/core/src/session/context_window.rs",
    symbol: "context_window_token_status_with_config",
    start: 157,
    code: "    let auto_compact_fallback_buffer_tokens = config\n        .token_budget\n        .as_ref()\n        .map_or(0, crate::config::TokenBudgetConfig::fallback_buffer_tokens);\n    let buffered_auto_compact_limit = auto_compact_scope_limit\n        .map(|limit| limit.saturating_add(auto_compact_fallback_buffer_tokens));\n\n    // Force compaction once the buffered window or the model's full context window is reached.\n    let full_context_window_limit_reached =\n        full_context_window_limit.is_some_and(|limit| active_context_tokens >= limit);\n    let token_limit_reached = buffered_auto_compact_limit\n        .is_some_and(|limit| auto_compact_scope_tokens >= limit)\n        || full_context_window_limit_reached;",
    focus: [161, 165, 167, 169],
    explain: [
      "假设模型接下来还要查一份回归报告，历史里已经有好几轮完整的构建日志。程序要解决两个问题。现在保留的材料是否接近模型能容纳的上限？按照配置，继续积累多少内容就值得主动整理？这两个边界可能不同。",
      "先读第 120 行附近的分支。`Total` 以整个有效上下文计量，`BodyAfterPrefix` 则根据初始输入基线计算后来增加的部分。后一种方式适合观察任务本身增长多快。即使新增不多，旧前缀也仍占模型的空间，所以还要独立检查完整窗口。",
      "拿演示数字做一次推演。假设有效窗口上限是一万二千，初始前缀四千，按新增部分计的常规门槛是六千，当前总量一万。新增恰好六千，按普通门槛计算的剩余空间已经为零。假设当前配置还给备用处理预留了五百缓冲，片段里的比较值就会变成六千五百。",
      "代入最后几行。新增六千还没有达到六千五百，总量一万也小于一万二千，所以这个 `token_limit_reached` 仍为假。现在只把初始前缀换成六千，新增仍为六千，总量就到了上限。第二个条件会让结果变成真。这里的数字只用于演示布尔判断，其他触发策略要另看。",
      "接下来找 `core/src/session/turn.rs` 的 `run_pre_sampling_compact`。它还要考虑待处理输入、提交钩子、是否已有后台整理的候选结果。再到 `run_auto_compact`，某些配置走窗口重置，其他路径依据服务能力选择远端压缩或本地组织摘要。看到门槛触发，仍要继续追踪实际采取的动作。",
      "核对一次实际压缩时，建议先留三条可复查的事实。旧材料里有哪项用户限制，最后一次调用用了哪个报告编号，还有哪条问题悬而未决。整理后按这三条逐一查找。即使版面上的剩余空间大幅增加，只要找不回用户限制，这次交接就需要额外补救。",
      "最后检查交接质量。若摘要只保留「回归已经执行」，却遗漏「仅两项复测通过，全量运行中断」，模型仍然可能给出错误发布结论。沿 `core/src/compact.rs` 的 `build_compacted_history` 看一条保留近期用户输入的路径，再问压缩后能否找到原报告和未完成的检查。",
    ],
    watch:
      "第 161 行先调整自动整理门槛，第 165 行独立计算完整窗口是否到限。第 169 行用逻辑或把条件合并。",
    question: "若没有备用缓冲，第一组演示数字的结果怎样改变？",
    answer:
      "没有那五百缓冲，新增量六千已等于门槛。这里用的是大于等于，因而这个标记会变成真。至于整理是否已经成功，还要核对后续选择的分支和最终装入的历史。",
  },
  {
    title: "Codex 自动记忆怎样跨会话留下经验？",
    lead: "上周你纠正过一次测试命令，这周打开新对话，模型会自动记住吗？把「从旧任务提取经验」和「把经验交给新任务」分开验证。",
    path: "codex-rs/memories/write/src/start.rs",
    symbol: "start_memories_startup_task",
    start: 87,
    code: '            if !guard::rate_limits_ok(&auth, &config).await {\n                context.counter(\n                    MEMORY_STARTUP,\n                    /*inc*/ 1,\n                    &[("status", "skipped_rate_limit")],\n                );\n                return;\n            }\n\n            // Run phase 1.\n            phase1::run(Arc::clone(&context), Arc::clone(&config)).await;\n            // Run phase 2.\n            phase2::run(context, config, parent_permission_profile).await;',
    focus: [87, 93, 97, 99],
    explain: [
      "假设团队把客户端测试搬到独立目录。上周有一次任务先在仓库根运行失败，后来切换到客户端目录才成功。值得复用的是「先核对客户端自己的脚本和目录」这条经验。至于那天周五发布的安排，几周后就可能过期。",
      "先看入口条件。在 `app-server/src/request_processors/turn_processor.rs` 的 `turn_start_inner` 能找到一次启动入口，只有符合条件的输入和新开轮次才会走到那里。当前文件的函数还会排除临时会话、未开启记忆功能和非根代理等情况。后台任务若拿不到记忆存储，也会直接结束。",
      "片段里先检查配额条件。通过时按顺序进入两个阶段。`memories/write/src/phase1.rs` 的 `claim_startup_jobs` 从状态库认领符合条件的旧记录。它检查来源、时间范围、最短空闲时长和每次处理的数量等限制。刚结束的对话未必立刻入选，不同后台工作者也需要协调，避免重复处理同一份记录。",
      "第一阶段从选中的运行记录提取可复用材料和摘要，也允许没有值得保存的输出。第二阶段到 `memories/write/src/phase2.rs` 的 `run`。它需要取得工作区和任务的相应锁，准备记忆目录和受限的整理环境，结合已提取材料做整合。目录正忙或本次没有可用输入，都会影响实际进展。",
      "换到读取的一侧。`ext/memories/src/prompts.rs` 的 `build_memory_tool_developer_instructions` 从相应版本目录读取 `memory_summary.md`，按预算截取，再放进模板。文件不可读或内容为空时，这条路径不能提供摘要。能生成材料与新请求实际收到材料是两个需要分别核对的结果。",
      "做对照时，可以选择一句只与过去任务有关、当前仓库没有明写的非敏感偏好。先确认它是否确实出现在可用的摘要里，再观察新请求构造时读取到了什么。若项目说明早就包含同样一句话，单凭模型答对就无法区分这两种来源。",
      "所以这周再次运行测试时，旧经验可以帮模型优先检查客户端目录。具体命令还要依据当前文件确认。若项目本周已经重构，即使记忆准确记录了上周的状态，也不适合作为这周直接执行的依据。仅凭一次回答恰好正确，更不能证明后台写入和读取已经全部走通。",
    ],
    watch:
      "两次 run 在同一后台任务中依次等待。回看第 32 行和第 68 行的提前返回，再看第 87 行的配额检查，可以解释为什么某些启动没有新记忆。",
    question:
      "刚改正一条指令，马上开新对话却没有看到变化，第一步应该去扩大模型窗口吗？",
    answer:
      "先检查是否具备生成条件、原记录是否达到空闲门槛、提取与整合有没有完成，再看读取路径能否取得相应摘要。扩大窗口只可能影响可容纳的材料，无法让尚未产生或未被读取的经验自动出现。",
  },
  {
    title: "渐进式 Skills 怎样从目录走到具体做法？",
    lead: "团队有几十套工作流程。一次只问发布日期，另一次明确要求按模板生成发布说明。两次请求分别需要让模型看到多少技能材料？",
    path: "codex-rs/ext/skills/src/host_prompt.rs",
    symbol: "HostSkillsSnapshot::load_skill_prompts",
    start: 95,
    code: '                    prompts.fragments.push(Box::new(SkillInstructions {\n                        name: skill.name.clone(),\n                        path: skill.path_to_skills_md.inferred_native_path_string(),\n                        contents,\n                        resource_access: None,\n                    }));\n                    prompts.injected.push(skill.clone());\n                }\n                Err(err) => {\n                    prompts.warnings.push(format!(\n                        "Failed to load skill {} at {}: {err:#}",\n                        skill.name,\n                        skill.path_to_skills_md.inferred_native_path_string()\n                    ));\n                }',
    focus: [95, 101, 103, 105],
    explain: [
      "假设团队维护了一份「客户端发布说明」技能。目录简介写明适合整理正式发布说明，正文列出读笔记、核对清单、生成草稿的顺序。另有一页参考资料只讲海外版本的法务措辞。现在用户只问「周几发」，把整套材料都带进模型既挤占窗口，也容易把一次查日期变成一串无关工作。",
      "先看 `ext/skills/src/render.rs` 的 `render_prepared_skill_catalogs`。目录帮助模型识别可用能力和适用情境。写简介时可以把最容易混淆的两种请求摆在一起，例如「正式发布说明适用，仅核对日期时无需套用」。这类差异能在加载正文前就帮模型做出选择。",
      "再追显式提及的路径。用户明确点名发布技能时，`core/src/session/turn.rs` 的 `build_skills_and_plugins` 会依据当前技能快照识别提及项，处理可能关联的依赖，再调用 `load_skill_prompts`。这一步取得的是选中项和对应的环境访问能力。本文追踪这条具体路径，其他自动发现方式可能有不同入口。",
      "看代码里两次 `push` 的目的地。读到正文时，一边把名字、路径和内容变成提示片段，另一边记下实际注入的技能。读取失败时，只把原因记入警告。往前看还有适用于某类插件技能的正文截断逻辑。看得到名称、成功读入、完整读入是三个不同判断。",
      "回到 `build_skills_and_plugins`，提示片段被转换为上下文中的条目。此时模型才有机会按团队要求安排工作。若任务涉及海外发布，再根据正文指引查阅对应参考页。目录可见不能证明所有附带文档都读过，更不能说明内部提到的命令已经获得执行授权。",
      "可以拿模板里的一个专用小标题做检查。先只看目录描述，确认它没有出现。再核对选中后得到的正文片段中是否有这个标题。若正文提到要运行检查，另查对应的工具调用和结果。这样就能把「选中流程」与「流程已经执行」分开验收。",
      "推演一个失败案例。目录还是昨天的，今天有人移动了正文文件。模型可能仍能选中旧名字，加载步骤却给出路径错误。这时应先恢复可用的正文来源。若模板已经成功加载，但输出没列回归状态，则继续核对清单查询是否成功、模板是否被截断、生成时是否遗漏了字段。",
    ],
    watch:
      "把第 101 行的 injected 列表与第 104 行的 warnings 对照。再去 core/src/skills.rs 看 emit_explicit_skill_invocations 的调用记录如何区别提及和实际注入。",
    question:
      "模板要求查阅海外合规说明，当前任务只做内部预览。如何决定是否继续加载参考页？",
    answer:
      "先核对用户目标和模板规定的适用条件。若只针对海外公开发布，内部预览通常无需加载。若预览也含对外承诺或模板明确要求，才读取相关章节，说明采用的依据。按需读取需要具体的触发条件。",
  },
  {
    title: "注册 MCP 服务后，工具何时真正可用？",
    lead: "命令行显示已添加发布服务，模型却仍然查不到清单。顺着配置、连接、目录和业务调用四个位置，找出哪个环节还没有完成。",
    path: "codex-rs/codex-mcp/src/connection_manager.rs",
    symbol: "McpServerView::prepare_tools_for_model",
    start: 364,
    code: '        let tools = filter_tools(tools, &self.tool_filter)\n            .into_iter()\n            .map(|mut tool| {\n                tool.server_key = self.metadata.server_key.clone();\n                if exposure.environment_id(tool.server_key()).is_some() {\n                    let environment = &self.metadata.environment_id;\n                    let owner = format!("Runs in environment {environment}.");\n                    tool.namespace_description = Some(match tool.namespace_description {\n                        Some(description) => format!("{owner}\\n{description}"),\n                        None => owner,\n                    });\n                }\n                tool.supports_parallel_tool_calls = self.metadata.supports_parallel_tool_calls;',
    focus: [364, 367, 370, 376],
    explain: [
      "设团队提供一个名叫 `release` 的服务，里面有按发布编号查询进度的工具。我们沿着命令行注册路径阅读，不需要连接真实服务。先在 `cli/src/mcp_cmd.rs` 查 `run_add`。它检查服务名称，再按传输方式区分本地进程的命令与参数，或远端服务地址和相关认证配置。",
      "找到 `ConfigEditsBuilder` 调用处。配置应用完成后，命令会打印已添加的消息。顺着后面的分支读下去，某些场景还要继续登录。此刻可以确认的事实是服务配置已经写入。能否启动进程、账户能否使用目标项目、运行中的线程有没有取得最新配置，都需要单独核对。",
      "先比较两种失败。某台机器上的本地启动命令不在可执行路径里，客户端无法建立连接。另一台机器已经连上远端，但用来读取工作区的身份没有相应范围。前者首先检查启动条件，后者要检查认证和资源授权。重复添加同一个服务名不会自动解决这些问题。",
      "连接可用时，客户端可以通过 MCP 的工具列表接口发现能力。当前文件的 `listed_catalog` 取得目录后还会调用片段中的 `prepare_tools_for_model`。它按当前视图的策略筛选条目，补上所属服务和必要的环境信息。两个环境里即使有同名查询，也不应在实际派发时混用。",
      "还要分清两次检索。`core/src/tools/handlers/tool_search.rs` 可以在适用配置下帮助发现延迟提供的工具。搜到「按版本查进度」的接口，只能说明知道了怎样查询。还得把实际版本号交给 `core/src/tools/handlers/mcp.rs` 的 `McpHandler`，再由对应连接完成调用，才能拿到检查项。",
      "还可以做一次不依赖真实账号的纸面检查。设服务公布「查进度」和「发布公告」两个工具，当前视图只允许查询。先画出经过第 364 行之后的工具表，再把一次直接指定公告工具的请求代入执行前检查。两个位置都要能解释为什么本次只有查询能力。",
      "最后回到本文件的 `validate_tool_call` 与 `call_tool`。执行前仍要检查指定服务和工具是否允许。即使顺利收到返回值，若内容是「当前身份无权查看」，正确结论仍是进度未知，不能因为发现了查询工具就把发布清单标成已通过。",
    ],
    watch:
      "第 364 行先过滤，第 367 行绑定服务。对照第 1631 行起执行前的检查，找出「列出什么」与「允许调用什么」分别在哪里落实。",
    question: "服务端列出三个工具，页面里只看见一个。第一步要重新注册吗？",
    answer:
      "先核对当前环境、有效配置与服务的真实工具目录，再检查工具过滤规则以及是否采用延迟发现。若目录本身就不完整，还应检查连接刷新、认证与分页。只有定位到配置来源确实错误，才需要调整注册信息。",
  },
  {
    title: "后台命令还在跑，怎样继续收取结果？",
    lead: "回归要跑两分钟。工具先交还十秒钟的进度，界面已经恢复响应。怎样让 Agent 知道测试仍在进行，并且下一步应该接着等？",
    path: "codex-rs/core/src/tools/context.rs",
    symbol: "ExecCommandToolOutput::response_header",
    start: 641,
    code: '        let wall_time_seconds = self.wall_time.as_secs_f64();\n        sections.push(format!("Wall time: {wall_time_seconds:.4} seconds"));\n\n        if let Some(exit_code) = self.exit_code {\n            sections.push(format!("Process exited with code {exit_code}"));\n        }\n\n        if let Some(process_id) = &self.process_id {\n            sections.push(format!("Process running with session ID {process_id}"));\n        }\n\n        if let Some(original_token_count) = self.original_token_count {\n            sections.push(format!("Original token count: {original_token_count}"));\n        }',
    focus: [644, 645, 648, 649],
    explain: [
      "先限定当前分支。`core/src/tools/handlers/unified_exec/exec_command.rs` 的 `ExecCommandHandler` 依据准备好的执行请求选择一次运行到结束的方式，或交给支持后续交互的进程管理器。我们选后者，并假设命令已获准、进程已经启动。",
      "在 `core/src/tools/handlers/shell_spec.rs` 看 `create_exec_command_tool`。等待多久后交还输出与最多返回多少内容是两个不同选项。一个命令只运行十秒也可能打印几万行。另一个计算密集的命令两分钟内只打印一行。没有新文字，既不能证明进程停止，也无法证明它已经成功。",
      "现在读片段里的两条条件。存在退出码就把它写进结果头部。仍有进程会话号时，告诉调用方可以沿哪个会话继续观察。把第一次读取记作调用 A，假设得到会话号 73。这个编号指向进程交互状态，和当前用户对话的线程编号是两套概念。",
      "下一步通过 `write_stdin` 访问同一会话。`core/src/tools/handlers/unified_exec/write_stdin.rs` 会把输入、等待时间与输出限制交给进程管理器。要观察时用空输入轮询，不要顺手发一个回车。对交互程序而言，回车可能提交默认选择，纯粹查看进度就变成了真正的操作。",
      "把两次轮询记成 B 和 C。三次工具请求各自拥有自己的调用编号，B 和 C 指向同一个进程。假设 B 只看到前二十条用例通过，C 收到退出码一和最后一条用例失败。此时既要把失败告诉模型，也要交还对应版本与关键诊断，避免下一步依据早期的绿色输出写错摘要。",
      "再做一个对照。一次运行有五百条输出，窗口里只显示最后几行警告。即使进程退出码已经返回，仍可能看不到前面的失败用例。若测试框架同时保存了结构化报告，可以按同一轮运行编号读取完整统计，避免从节选覆盖面推断全套结果。",
      "若后续轮询找不到会话，先核查进程是否已经结束、执行环境是否发生变化、有没有留下测试报告。盲目重跑可能让两个任务争用同一数据库。就算最终退出码为零，也要核实测试数量和目标范围，确保执行的确实是本次需要的回归。",
    ],
    watch:
      "看完头部再下移到 response_text。它会给标题和截断提示预留空间。返回给模型的正文可能只是进程原始输出的一部分。",
    question:
      "第一次调用返回会话号 73，第二次调用成功拿到一段空输出。现在能结束任务吗？",
    answer:
      "先检查新回执有没有终态或仍在运行的说明。仍在运行时应按需继续等待。若进程结束，要核对退出码和实际报告。若会话丢失且没有可信报告，明确说明结果尚未证实。空输出本身没有提供这些结论。",
  },
  {
    title: "子代理隔离了什么，等待会等到谁？",
    lead: "主代理派甲查计划、乙查回归。甲先回来了，等待工具也返回了。能否据此告诉用户两项调查都已完成？本例沿本版代码的 V1 工具路径阅读。",
    path: "codex-rs/core/src/tools/handlers/multi_agents/wait.rs",
    symbol: "Handler::handle_call",
    start: 178,
    code: "        let statuses = if !initial_final_statuses.is_empty() {\n            initial_final_statuses\n        } else {\n            let mut futures = FuturesUnordered::new();\n            for (id, rx) in status_rxs.into_iter() {\n                futures.push(wait_for_final_status(id, rx));\n            }\n            let mut results = Vec::new();\n            let deadline = Instant::now() + Duration::from_millis(timeout_ms as u64);\n            loop {\n                match timeout_at(deadline, futures.next()).await {\n                    Ok(Some(Ok(Some(result)))) => {\n                        results.push(result);\n                        break;\n                    }",
    focus: [178, 183, 188, 191],
    explain: [
      "分工前先写两份能独立阅读的任务。甲收到「查当前项目的发布日期与条件，只读，附文件来源」。乙收到「查同一提交的全量回归结果，附测试范围与报告编号」。两边都要知道目标版本。只发一句「去查那个」，即便每个子代理都在正常工作，也可能查到不同的对象。",
      "打开 `core/src/tools/handlers/multi_agents/spawn.rs` 的 `handle_spawn_agent`。它准备子任务输入，并依据 `fork_context` 决定是否指定完整历史分支。创建请求还包含父线程、父轮次和继承的执行环境等信息。让子代理从一份精简任务开始，可以少带很多无关讨论，代价是必须把必要约束交代完整。",
      "这里有两种常被混淆的隔离。每个代理有自己的线程和后续对话轨迹。若它们仍然使用同一个工作区，两个写入动作却可能落在同一份 `SUMMARY.md` 上。把任务拆成两次只读调查，最后由主代理统一修改，是本例避免冲突的分工方式。",
      "看等待的一侧。`wait_agent` 解析目标并核对可访问的线程，订阅状态后先检查初始结果。甲如果在订阅之前已经完成，程序可以直接采用已知终态。两者都还在跑时，片段把各自的等待操作放进一个按就绪情况取结果的集合。",
      "重点在第 191 行。拿到第一份有效结果就跳出这层等待，接着还会收下此刻已经就绪的其他结果。它不会为了凑齐所有目标一直阻塞。到达截止时间仍然没有结果时，返回值还会反映等待超时。这次等待结束，不能推出乙已经停止。",
      "在纸上画两条时间线。甲第三秒结束，乙第九秒结束，父线程第一秒开始等，截止时间设在两者之后。若父线程第三秒就拿到了甲的报告，乙还应留在未完成列表里。若父线程第十秒才第一次检查，初始状态里则可能同时有两份结果。",
      "主代理应把返回的目标与待办清单逐项比较。甲只确认「计划周五发布」，乙还没交报告，就先保留回归状态未知。继续等待乙，拿到结果后核对提交和测试范围。即便乙线程已经完成，也要读它的报告，区分「调查完成，测试失败」与「测试全部通过」。",
    ],
    watch:
      "跟进 core/src/agent/status.rs 的 is_final。这里的 Interrupted 与 Running 都不算最终状态。再回到等待函数第 198 行，看看如何顺带收取已经就绪的其他结果。",
    question: "只收到甲的结果，乙仍在运行。再次等待时为何可以只传乙？",
    answer:
      "这条路径优先返回已经处于终态的目标。继续把甲放进等待列表，可能反复立即拿到甲的旧结果。先登记甲已完成，再等待尚缺的乙。若需要停止乙，应使用相应的控制操作，等待超时本身不能替代取消。",
  },
];
