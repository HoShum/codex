window.activities[6].push(
  {
    after: 3,
    title: "同一串事件，三个观察者各自看见什么？",
    exercise:
      "依次收到两段文字、完整消息、工具调用、回执和最终回答。在第 5 帧延迟保存，比较屏幕、内存历史和持久记录。在第 7 帧模拟写盘成功。故障发生在确认写盘之前时，不能把已经显示的进度当成恢复点。",
    run({ panel, choose, range, paint, feedback }) {
      panel(
        "只追踪本例选出的内容。用手动推进代替真实的流式响应和落盘，忽略后台元数据。这里的保存时机由实验设定。",
        `
    <div class="flush"></div><div class="cursor"></div><div class="events"></div><div class="views"></div>`,
      );
      const flush = choose(
        ".flush",
        "保存策略",
        ["每项完成后保存", "最后一起保存"],
        1,
        show,
      );
      const limit = range(".cursor", "事件位置", 1, 7, 1, 5, "帧", show);
      const events = [
        ["文本增量", "正在", ""],
        ["文本增量", "读取", ""],
        ["消息完成", "", "正在读取"],
        ["调用 C1", " · 请求笔记", "调用 C1"],
        ["回执 C1", " · 读取成功", "C1 周五发布"],
        ["最终消息", " · 周五发布", "周五发布"],
        ["收尾并落盘", " · 已结束", ""],
      ];
      function show() {
        let screen = "",
          stored = [],
          history = [];
        const frame = limit();
        for (const [name, delta, item] of events.slice(0, frame)) {
          screen += delta;
          if (item) history.push(item);
          if (!flush() || name === "收尾并落盘") stored = [...history];
        }
        paint(".events", "xp-list", [["当前事件", events[frame - 1][0], "ok"]]);
        paint(".views", "xp-strip", [
          ["界面", screen],
          ["模型历史", history.join("\n") || "暂无完整项"],
          [
            "已确认写盘",
            stored.join("\n") || "暂无已存项",
            stored.length < history.length ? "warn" : "ok",
          ],
        ]);
        const gap = history.length - stored.length;
        feedback(
          "完整项 " + history.length + " 条 · 已保存 " + stored.length + " 条",
          frame < 3
            ? "屏幕可以先显示两次增量，到消息完成时才形成一条完整记录。"
            : gap
              ? "若此刻进程消失，本例有 " +
                gap +
                " 条尚未确认保存的内容。即使历史中没有回执，外部动作仍可能发生。"
              : "本例选取的内容都已保存。它不含逐字动画。磁盘上的项目文件与会话记录仍是两处独立状态。",
          !!gap,
        );
      }
      show();
    },
  },
  {
    after: 9,
    title: "两个子代理都回来了，能宣布测试通过吗？",
    exercise:
      "甲报告计划日期，乙报告已测试的版本。改变两边耗时、目标版本和等待期限。先完成的回复不能替另一条证据作答。即便两边都按时返回，旧版本的通过记录也无法证明当前版本通过。",
    run({ panel, choose, range, paint, feedback, get }) {
      panel(
        "本轮验收目标是 v8。甲看发布笔记，乙跑回归。两项从第 0 秒同时开始，截止时刻恰好返回也算按时。这里只模拟截至该时刻可用的报告。",
        `
    <div class="version"></div><div class="xp-duo"><div class="alpha"></div><div class="beta"></div></div><div class="limit"></div>
    <div class="xp-bars"></div><div class="replies"></div>`,
      );
      const rev = choose(
        ".version",
        "乙交回的报告",
        ["v7 通过", "v8 通过", "v8 失败"],
        0,
        show,
      );
      const a = range(".alpha", "甲读笔记", 1, 16, 1, 4, "秒", show);
      const b = range(".beta", "乙跑回归", 1, 16, 1, 10, "秒", show);
      const deadline = range(".limit", "等待期限", 1, 16, 1, 12, "秒", show);
      function show() {
        const data = [
          ["甲", "v8 计划周五", a()],
          ["乙", ["v7 回归通过", "v8 回归通过", "v8 回归失败"][rev()], b()],
        ];
        const end = deadline();
        get(".xp-bars").innerHTML =
          data
            .map(
              ([actor, , time]) =>
                `<div><b>${actor}</b><span><i style="width:${(time * 100) / 16}%"></i><em style="left:${(end * 100) / 16}%"></em></span><small>${time} 秒</small></div>`,
            )
            .join("") +
          "<small>竖线为等待期限，超出部分是模拟的后续时间。</small>";
        paint(
          ".replies",
          "xp-strip",
          data.map(([actor, answer, t]) => [
            actor + " 的证据",
            t > end ? "暂未收到" : answer,
            t > end || (actor === "乙" && rev() !== 1) ? "warn" : "ok",
          ]),
        );
        const both = a() <= end && b() <= end;
        feedback(
          !both
            ? "仍有 " +
                data.filter(([, , t]) => t > end).length +
                " 份报告未收到"
            : rev() === 0
              ? "版本不一致"
              : rev() === 1
                ? "v8 计划周五，回归通过"
                : "v8 计划周五，回归未通过",
          !both
            ? "只报告已确认的部分。等待超时只能说明还缺结果，不能据此断言任务失败或已取消。"
            : rev() === 0
              ? "乙测的是 v7。把等待期限调到最长也不能改变证据版本，必须重新核对 v8。"
              : rev() === 1
                ? "两份证据对应同一个版本。实际是否已经发布仍需查询发布系统。"
                : "乙确实完成了测试，但结论是失败。收齐回复与满足发布条件是两件事。",
          !both || rev() !== 1,
        );
      }
      show();
    },
  },
);
