window.activities[2].push(
  {
    after: 4,
    title: "参数已经能解析，能执行了吗？",
    exercise:
      "逐帧查看一个普通函数调用。参数 JSON 在第 3 帧已经完整，完整调用项在第 4 帧才确认。把结局改成断线或最终参数有误，对比只看 JSON 的错误实现。这里展示普通直接调用路径，省略实际执行。",
    run({ panel, choose, range, get, paint, feedback }) {
      panel(
        "拖动事件位置，观察调用 C1。示例只检查完整项和参数，不真正调用工具。第 3 帧故意让参数看起来已经齐了。",
        `
      <div class="ending"></div><div class="cursor"></div><div class="frames"></div>
      <div class="xp-terminal"></div><div class="decisions"></div>`,
      );
      const ending = choose(
        ".ending",
        "流的结局",
        ["确认调用", "断线", "多出字符"],
        0,
        show,
      );
      const cursor = range(".cursor", "收到事件", 1, 5, 1, 3, "帧", show);
      function show() {
        const n = cursor(),
          mode = ending();
        const raw =
          ["", '{"id":', '{"id":"project"}'][Math.min(n, 3) - 1] +
          (n >= 4 && mode === 2 ? "!" : "");
        let valid = false;
        try {
          valid = JSON.parse(raw).id === "project";
        } catch {}
        const done = (n >= 4 && mode === 0) || (n === 5 && mode === 2);
        const steps = [
          "建立 C1",
          "参数片段",
          "参数片段",
          ["调用完成", "连接断开", "追加片段"][mode],
          ["响应结束", "流已关闭", "调用完成"][mode],
        ];
        paint(
          ".frames",
          "xp-strip",
          steps.map((t, i) => [i + 1, t, i < n ? "ok" : "off"]),
        );
        get(".xp-terminal").textContent =
          "C1 · read_note\n" + (raw || "（尚未收到参数）");
        paint(".decisions", "xp-list", [
          [
            "只要能解析",
            n >= 3 ? "第 3 帧已放行" : "等待",
            n >= 3 ? "warn" : "off",
          ],
          [
            "等完整调用项",
            done
              ? valid
                ? "可交给下一道检查"
                : "参数损坏，无法派发"
              : mode === 1 && n >= 4
                ? "无完整项，未执行"
                : "等待最后确认",
            done && valid ? "ok" : "off",
          ],
        ]);
        feedback(
          n < 3
            ? "仍在收集参数"
            : n === 3
              ? "语法完整，消息尚未确认"
              : ["调用项已完成", "取不到完整调用", "过早执行会留下错误动作"][
                  mode
                ],
          n < 3
            ? "把一次网络分片当成一个对象解析，会把合法请求误报为格式错误。"
            : n === 3
              ? "当前片段可以解析，流却仍可能追加字符或断开。接下来切换不同结局，把进度拖到末尾。"
              : [
                  "完整调用项在响应流结束前到达。可以开始校验、审批和调度，整轮仍要等工具结果。",
                  "没有收到完整项，不能据此宣称工具已执行。若在后续阶段掉线，则必须另外确认有无实际副作用。",
                  "最终参数串不能解析。过早放行的实现可能已经产生副作用，后到的错误信号无法撤销它。",
                ][mode],
          n >= 3 && !(done && valid),
        );
      }
      show();
    },
  },
  {
    after: 8,
    title: "模型说答完了，循环会退出吗？",
    exercise:
      "假定没有取消、压缩或预算错误。分别给采样结果添加工具后续、排队输入和待恢复提示。三者都没有时，再注入带具体要求的停止钩子。注意退出检查与下一次请求之间还有收尾流程。",
    run({ panel, choose, paint, feedback }) {
      panel(
        "复现 run_turn 的常规分支。假设没有自停、取消、预算或压缩问题。只有到达停止检查，本例的停止钩子才有发言机会。",
        `
      <div class="model"></div><div class="new"></div><div class="resume"></div><div class="hooks"></div><div class="decide"></div>`,
      );
      const tool = choose(
        ".model",
        "采样结果",
        ["只有回答", "需要工具后续"],
        0,
        show,
      );
      const input = choose(".new", "排队输入", ["空", "用户追加问题"], 1, show);
      const pending = choose(
        ".resume",
        "保留提示",
        ["无", "可以恢复"],
        0,
        show,
      );
      const hook = choose(
        ".hooks",
        "停止钩子",
        ["通过", "要求补做检查"],
        0,
        show,
      );
      function show() {
        const reasons = [
          tool() && "工具后续",
          input() && "排队输入",
          !tool() && pending() && "恢复提示",
        ].filter(Boolean);
        const again = reasons.length > 0;
        paint(".decide", "xp-strip", [
          [
            "继续条件",
            again ? "命中 " + reasons.length + " 项" : "都未命中",
            again ? "ok" : "neutral",
          ],
          [
            "停止钩子",
            again ? "未运行" : hook() ? "提示已写入" : "通过",
            again ? "off" : hook() ? "warn" : "ok",
          ],
          ["下一步", again || hook() ? "回到循环" : "尝试收尾", "ok"],
        ]);
        feedback(
          again
            ? "继续处理" + reasons.join("、")
            : hook()
              ? "因钩子要求而继续"
              : "准备结束本轮",
          again
            ? "继续条件取逻辑或，命中两项也不等于多发两次请求。" +
                (tool()
                  ? "有工具后续时，当前分支不会等待保留提示。"
                  : "清空排队输入和保留提示，再试停止钩子。")
            : hook()
              ? "这次采样无需后续，钩子却提供了可用的新提示，要求核对回归结果。它会成为下一步的输入。"
              : "本例到达收尾路径。真正关闭输入队列前还可能收到消息，需要在收尾处复查。",
        );
      }
      show();
    },
  },
);
