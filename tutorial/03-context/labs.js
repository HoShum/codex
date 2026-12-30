window.activities[3].push(
  {
    after: 6,
    title: "把调用和回执拆散，模型会看到什么？",
    exercise:
      "在历史快照中保留或删除普通函数调用 C1，再替换结果编号。只有编号匹配的一对能传达读取成功。若保留调用却没有匹配结果，Codex 可为请求投影补入 aborted。关闭调试断言时，缺少调用的普通配对输出会被报告并移走。这里不涉及服务端搜索等特殊情形。",
    run({ panel, choose, paint, feedback }) {
      panel(
        "假定关闭调试断言，本段只有一个普通函数调用 C1。下排显示经过配对处理的提示快照。试试只留下结果，再把它换成另一个编号。",
        `
     <div class="call"></div><div class="reply"></div><div class="xp-divider">原始记录</div><div class="original"></div>
     <div class="xp-divider">发给模型的历史</div><div class="normalized"></div>`,
      );
      const call = choose(".call", "读取调用 C1", ["移除", "保留"], 1, show);
      const reply = choose(
        ".reply",
        "读取结果",
        ["缺失", "匹配 C1", "误挂 C2"],
        1,
        show,
      );
      function show() {
        const items = [["用户", "下个里程碑？", "neutral"]];
        if (call()) items.push(["调用 C1", "读取笔记", "neutral"]);
        const input = items.slice();
        const paired = call() && reply() === 1;
        if (reply())
          items.push(["结果 C" + reply(), "周五发布", paired ? "ok" : "warn"]);
        if (call())
          input.push(paired ? items.at(-1) : ["补全 C1", "aborted", "warn"]);
        paint(".original", "xp-strip", items);
        paint(".normalized", "xp-strip", input);
        feedback(
          paired ? "可引用 C1 的结果" : "当前请求缺少有效证据",
          paired
            ? "编号把文件名与文本关联起来。是否足够新，仍然要核对读取时间和目标版本。"
            : (reply() ? "找不到对应调用的输出会从本次投影移走。" : "") +
                (call()
                  ? "补入 aborted 表示没有可用回执。历史整理没有执行命令，也不能判定真实磁盘是否发生变化。"
                  : "现在只剩下问题。需要重新获取证据，不能根据看不到的结果作答。"),
          !paired,
        );
      }
      show();
    },
  },
  {
    after: 8,
    title: "每次只改时间戳，损失多少前缀？",
    exercise:
      "固定位于两次请求同一位置的时钟字段，仅把 09:00 换成 09:01。四段各占 4、2、5、3 个教学单位。时钟置首，公共前缀为零。移到末尾，可共享 12 格。假如按 8 格整块复用，最多复用 8 格。与真实计费或服务命中率无关。",
    run({ panel, choose, get, feedback }) {
      panel(
        "假定旧缓存仍在，两次请求的模型与配置相同。每组对比都采用相同排布。切换时钟位置，观察绿色公共前缀和实际可复用的完整块。",
        `
     <div class="order"></div><div class="block"></div><div class="clock"></div>
     <div class="xp-grid"></div><div class="xp-key">深绿 · 整块复用　浅绿 · 相同但未成块　橙色 · 首处差异　灰色 · 其余重算</div>`,
      );
      const order = choose(
        ".order",
        "时钟位置",
        ["开头", "指令后", "末尾"],
        1,
        show,
      );
      const block = choose(
        ".block",
        "缓存块大小",
        ["1 格", "4 格", "8 格"],
        1,
        show,
      );
      const time = choose(
        ".clock",
        "第二次请求",
        ["同一分钟", "下一分钟"],
        1,
        show,
      );
      function show() {
        const layout = [
          ["规则", 4],
          ["工具", 5],
          ["历史", 3],
        ];
        layout.splice([0, 1, 3][order()], 0, ["时钟", 2]);
        const tokens = layout.flatMap(([name, n]) => Array(n).fill(name));
        const size = [1, 4, 8][block()],
          total = tokens.length;
        const same = time() ? tokens.indexOf("时钟") : total;
        const hit = Math.floor(same / size) * size;
        get(".xp-grid").innerHTML = `
       <div class="xp-tokens">${layout.map(([name, n]) => `<b style="grid-column:span ${n}">${name}</b>`).join("")}</div>
       ${["09:00", time() ? "09:01" : "09:00"].map((t) => `<div class="xp-tokens">${tokens.map((name, i) => `<i class="${i < hit ? "reused" : i < same ? "same" : i === same ? "change" : ""} ${(i + 1) % size === 0 ? "edge" : ""}" title="${name} · ${t}">${i + 1}</i>`).join("")}</div>`).join("")}`;
        feedback(
          "相同 " +
            same +
            " 格，整块复用 " +
            hit +
            " 格，重算 " +
            (total - hit) +
            " 格",
          "09:00 → " +
            (time() ? "09:01" : "09:00") +
            "。本例用公共前缀长度除以 " +
            size +
            "、向下取整，再乘回块大小。" +
            (time()
              ? "时钟字段从第一格开始变化，即使后文相同，后面各层表示仍可能改变。"
              : "所有内容都一致。即使内容相同，末尾不足一块的部分仍会重算。") +
            "这里只演示一种理想化分块策略。",
        );
      }
      show();
    },
  },
);
