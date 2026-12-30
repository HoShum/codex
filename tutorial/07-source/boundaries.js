window.boundaryCases = [
  {
    title: "一次回答有三条请求，怎样查清原因？",
    path: "codex-rs/rollout-trace/src/inference.rs",
    symbol: "InferenceTraceAttempt::take_terminal_attempt",
    start: 346,
    focus: [348, 352, 353, 354],
    lead: "想象终端只打印了一行「周五发布」，开发者却在诊断记录里数到三次请求。先在纸上给任务标 T1，给上游尝试分别标 A、B、C，给工具调用另标 C1。你要找的是哪两次请求之间发生了新动作。",
    explain: [
      "**先画出正确路径。** A 发出后连接中断，没有得到可供本轮使用的完整输出。B 带着同一问题重新请求，拿到读笔记的调用 C1。读取回执进入历史，C 据此作答。用户只有一条输入，动作只有一次，模型侧却看到了三个尝试。若把 B 去重掉，问题就无人接手。若把 C 去重掉，读到的内容就永远没有机会变成回答。",
      "怎么区分重试和带证据继续？取前一次的终态、这一次的输入项，再找它们之间成功完成的工具记录。比较时只看相邻时间戳容易串线，例如另一条子线程恰好也在读取笔记。`EnabledInferenceTraceContext` 把线程、轮次、模型和提供方留在共享上下文，同一个上下文可以产生多个 `inference_call_id`。单个请求的标识与函数输出的 `call_id` 解决不同的配对问题。",
      "**为什么记日志也需要并发控制？** 打开流的函数可能已经返回，消费流的代码之后才观察到结束。看第 249 行，开始记录成功才会把等待结束标志设为真。再读高亮处，`swap(false, …)` 在同一个原子操作里读出旧值并清零。两个结束路径即使几乎同时到达，也只有取到旧值为真的那一个获得这次记录资格。假如先读、过一会儿再清零，两边就可能各写一条终态。",
      "这条约束只管诊断记录。它没有给写文件、发消息等工具加去重，也不能防止进程在记录前退出。看到一条没有结束的开始记录，应该标成「尚未确认」。想判断文件写过没有，仍要读文件或查带版本的执行回执。",
      "实际排查可先读 `codex-rs/rollout-trace/README.md`。这一版本可选地在本地写诊断包，写入端保留有序事件和载荷引用，生成它的同一可执行文件负责归并，查看器读取 `state.json`。其中的模型可见项与运行时对象分开存放。流摘要保留完成项，别把它当逐字网络抓包。诊断包可能包含提示、私有路径、命令输出，只在隔离的样例项目用虚构数据做实验。",
    ],
    watch:
      "同时看第 76–81、246–249 行与高亮分支。给等待标志依次填入 false、true、false。设想第一次结束后又触发取消回调，它能不能再为同一个尝试记一条终态？",
    question: "没有找到工具结果，足以证明第二次请求只是重试吗？",
    answer:
      "还要检查请求身份、上下文变化和第一次结束原因。新输入、路由切换或其他内部请求也会产生新记录。日志可能没启用、没写完，或者工具结果只保存在另一层。",
    code: "    fn take_terminal_attempt(&self) -> Option<&EnabledInferenceTraceAttempt> {\n        let attempt = match &self.state {\n            InferenceTraceAttemptState::Disabled => return None,\n            InferenceTraceAttemptState::Enabled(attempt) => attempt,\n        };\n        attempt\n            .awaiting_terminal\n            .swap(false, Ordering::AcqRel)\n            .then_some(attempt)\n    }",
  },
  {
    title: "撤回一轮对话，改过的文件会回来吗？",
    path: "codex-rs/core/src/session/rollout_reconstruction.rs",
    symbol: "finalize_active_segment",
    start: 135,
    focus: [138, 139, 140, 142],
    lead: "第一轮读到「周五」。第二轮把它写进摘要。用户后悔了，回退最近一轮，再问「摘要里有什么？」如果只读恢复出来的对话，模型甚至看不见刚才那次写入。程序该怎么答？",
    explain: [
      "**先把两份状态分别画出来。** 横线的上方写用户输入、工具调用、结果和终止事件。横线下方写文件系统的实际版本，空文档是 v1，写入后是 v2。撤回操作从上方改变了下次请求可以看到的内容。若没有另一个操作触及下方，文件依旧处在 v2。下一次应该重新读取，不能因为找不到写入记录，就断言文档为空。",
      "跟进 `rollout_reconstruction.rs` 里的逆向扫描。事件是从末尾往前读的，遇到 `ThreadRolledBack` 时，把应该跳过的轮次数加到 `pending_rollback_turns`。接下来遇到每个分段的边界，由高亮函数决定这段内容能否成为恢复基线。从后往前看，「删掉最近一次」就变成「等碰到一次真正的用户轮次再用掉这个名额」。",
      "拿四张纸试一遍。按发生顺序写 T1 用户提问、T2 用户要求改摘要、背景上下文片段、回退一轮。逆序先读到回退，余额为一。背景片段被跳过，但没有真实用户输入，余额仍为一。T2 同样被跳过，此时消耗一个名额。T1 才可以贡献恢复内容。若看到任意分段就减一，后台插入一条记录就能让用户刚才想撤销的内容重新出现。",
      "继续往下看 `history_checkpoint` 与 `previous_turn_settings`。压缩替换历史可以作为基线，先决条件是它所属的片段仍然有效。若提前取了一个已经撤销的压缩结果，旧内容就可能通过摘要回来。只过滤显示的消息并不能完成回退，恢复所依赖的上下文也要遵循同一边界。",
      "实战第 16 步会额外保存练习笔记的前后快照。假如自己写完 v2 后，同事又提交 v3，再把整个目录覆盖成 v1 就会抹掉他人的工作。先核对当前版本能否安全还原，冲突时保留现场并报告差异。对于已经发出的通知，即使对话和文件都还原了，收件方仍然看过原文。",
    ],
    watch:
      "在本文件中并列找 `ThreadRolledBack`、`counts_as_user_turn`、`history_checkpoint`。再搜相邻测试中的 `rollback_skips_non_user_turns`，把每个断言标回上面四张纸。",
    question: "撤销一轮，却要跳过两个分段，会不会多撤了一次？",
    answer:
      "分段是回放时的处理单位，额度按包含有效用户输入的轮次计数。要同时看跳过哪些段和扣了几次额度。两者不能按行数折算。",
    code: "    // Thread rollback drops the newest surviving real user-message boundaries. In replay, that\n    // means skipping the next finalized segments that contain a non-contextual\n    // `EventMsg::UserMessage`.\n    if *pending_rollback_turns > 0 {\n        if active_segment.counts_as_user_turn {\n            *pending_rollback_turns -= 1;\n        }\n        return None;\n    }",
  },
  {
    title: "记忆过期了，检索越准为什么越危险？",
    path: "codex-rs/core/src/context/memory.rs",
    symbol: "MemoryContextFragment::role",
    start: 21,
    focus: [24, 25, 31, 32],
    lead: "三月用户说「默认发到内测组」。四月项目改为公开发布。五月你问「上次发给谁？」和「这次该发给谁？」两句向量可能很接近，合格的答案却不同。沿着一条记忆从存储到进入请求的过程，找出是哪一步丢失了时间。",
    explain: [
      "**先把问题换成可核对的记录。** 事实一包含项目、内测组、三月生效、四月结束，来源是当时的发布单。事实二包含项目、公开渠道、四月生效，来源是新版计划。第一问还需要明确「上次」指哪次发布，第二问需要当前有效的规则。如果仅把两条内容按相关性打分，两条都可能被排在最前面。",
      "有三种常见组织方式。第一种像项目里的手册，保存一份当前结论，再用索引指向原始证据。读取快，逐项查证要再走一跳。第二种把候选事实拆成可单独更新的条目，检索前先按用户与项目缩小范围，检索后处理重复和冲突。第三种显式保存实体间的关系及有效期，例如项目在某段时间「发布至」某个渠道。时间问题更容易表达，但要维护关系何时失效，还得区分事情发生的时间和系统收到消息的时间。",
      "试着把四月的变更单延迟到六月才录入。问「五月真实生效的渠道」时，可以根据补录资料修正结论。问「五月操作员当时能知道什么」时，六月才出现的资料就不能算进去。这两条时间轴解释了为何只给记忆附一个更新时间，在故障复盘时常常不够。",
      "**回到 Codex。** 高亮处处理 v2 记忆上下文的角色。给程序定义读法的 `ReadInstructions` 使用开发者角色，抽取时提供的 `ExtractionEvidence` 使用用户角色，两者还有各自的内容分类。这里有两个不同问题，一是选哪段证据，二是选中以后以什么身份呈现。沿着 `body` 继续读，会看到字节预算。保存时没丢掉的内容也可能在进入请求时被截断。上面的三种组织方式是设计对照，不能据此断言这个文件实现了某种向量数据库或时态图。",
      "给记忆做验收时，除了测「找得到」，也要测「该失效时不再参与决策」。让另一项目有一条同名渠道，确认没有串用。再让用户撤回一条偏好，检查重建摘要或重新索引后会不会出现。最后把检索到的旧文案换成「立即发送」，确认读到它也不会获得对外发送的权限。",
    ],
    watch:
      "比较第 24–25、31–32 和 43–45 行。给同样的文本分别套上两种片段身份，写下角色、分类、长度限制。哪一项能证明它今天仍有效？",
    question:
      "如果只能给第 15 步的记忆多加一个条件，先加相似度阈值还是适用范围？",
    answer:
      "先限定归属和适用范围。跨项目的记录即使一字不差也不应被取用。之后再检查时效、来源和相关性。若服务多个用户，隔离必须由可信程序落实。",
    code: 'impl ContextualUserFragment for MemoryContextFragment {\n    fn role(&self) -> &\'static str {\n        match self {\n            Self::ReadInstructions(_) => "developer",\n            Self::ExtractionEvidence(_) => "user",\n        }\n    }\n    fn content_kind(&self) -> ContentItemKind {\n        ContentItemKind(\n            match self {\n                Self::ReadInstructions(_) => Self::READ_INSTRUCTIONS_KIND,\n                Self::ExtractionEvidence(_) => "memories.extraction_evidence",\n            }',
  },
  {
    title: "工具点过按钮，为什么还要再看一次页面？",
    path: "codex-rs/app-server-protocol/src/turn_metadata_extractors/tool_cards.rs",
    symbol: "browser",
    start: 233,
    focus: [234, 235, 238, 245],
    lead: "给一个模拟发布后台下达「只把摘要存为草稿」。工具回报点击成功，界面上也出现了浏览器操作卡片。要交付任务，还缺什么证据？这次从结果倒着读，刻意分开操作工具、界面记录和业务事实。",
    explain: [
      "**先设一条可验证的终点。** 目标项目是北极星 v8，摘要含周五 18:00，状态为草稿，没有提交发布。打开项目后先观察标签页、当前账号、草稿版本和按钮语义。准备输入前再确认焦点。执行保存后，寻找服务端返回的草稿编号，再重新打开对应记录核对状态与正文。若界面只显示「正在保存」，应该继续观察，不能把输入框里已有的文字算成保存成功。",
      "网页上通常能根据角色、名称和页面结构定位控件，桌面应用可能要依赖窗口身份、辅助功能树或截图坐标。列表刷新会让旧节点失效，弹窗和缩放会让旧坐标落到别处。把观察、动作和确认分开后，失败可以落到具体一步。例如按钮确实响应了，后台却因版本冲突拒绝更改。此时应取回最新草稿，保留冲突现场。",
      "**在这个仓库能追到哪一层？** `browser` 从工具结果元数据提取适合展示的字段。找到 `codex/toolSurface`，先按 `kind` 区分浏览器与桌面。高亮处要求浏览器标识非空，历史记录的标识相符，后端与来源匹配。把两个相同标题的页面放到不同浏览器会话，单靠标题就很容易把另一边的历史贴过来。匹配条件是在保护归属关系。",
      "再看第 241–248 行。某些交接或可保留截图的情形需要完整项目，提取函数返回 `None`。如果身份没匹配上，则可能保留概要但没有附上这段历史。两个分支的区别很重要，不能把「没有这张简卡」解释为「没有运行工具」。第 268–270 行对桌面分支提取应用信息，这同样没有证明用户想改的文件已保存。",
      "真正点击的过程由所用工具后端实现。这一段 Rust 让我们验证的是显示记录如何生成。应用访问配置还可以从 `app-server-protocol/src/protocol/v2/computer_use_config.rs` 的默认策略、应用标识等字段追起。即使允许操作这个应用，也要对照用户只准保存草稿的要求。发生超时时先查目标记录，特别是界面里保存与发布两个按钮很近时。",
    ],
    watch:
      "从第 210 行往下看，分别模拟 history.browser_id 不符、handoff 存在、openTabs 为空数组。标出哪条路径省略历史、哪条返回 None、哪条明确报告零标签页。",
    question:
      "按保存键后窗口关闭，记录里看到了点击动作，应不应该直接再点一次？",
    answer:
      "先重新获取当前项目的草稿和版本。窗口关闭可能是成功后的行为，也可能是崩溃。查询到同一份已保存草稿就不必重复操作，无法确认时要保留不确定性。",
    code: '            let history = &source["history"];\n            if let Some(id) = source["browserId"].as_str().filter(|id| !id.is_empty())\n                && history["browser_id"] == id\n                && matches!(\n                    (source["backend"].as_str(), history["provider"].as_str()),\n                    (Some("iab"), Some("iab")) | (Some("chrome"), Some("chrome" | "edge"))\n                )\n            {\n                // Inline frames and handoffs require the full item.\n                if !history["handoff"].is_null()\n                    || (history["screenshot"] == true && source["screenshot"]["canPersist"] == true)\n                {\n                    return None;',
  },
];
