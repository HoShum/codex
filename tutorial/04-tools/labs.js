window.activities[4].push(
  {
    after: 2,
    title: "把模型填的参数送过三道检查",
    exercise:
      "手动修改工具名称和 JSON。虽然参数能解析，多余字段依然可能破坏接口约定。再把 id 从 project 改成 private，区分结构有效和访问范围。此处把字段检查与允许列表拆开展示，实战中 prepare 会在一起检查。",
    run({ panel, choose, get, paint, feedback }) {
      panel(
        "请给教学工具 read_note 填一个 JSON 对象，只允许一个字符串字段 id，且只能读 project。所有输入只做本地解析。",
        `
    <div class="name"></div><div class="examples"></div><label class="xp-json">模型提交的 arguments<textarea rows="2" spellcheck="false" maxlength="500"></textarea></label><div class="checks"></div>`,
      );
      const name = choose(
        ".name",
        "工具名",
        ["read_note", "open_note"],
        0,
        show,
      );
      const presets = [
        '{"id":"project"}',
        '{"id":',
        '{"id":"project","debug":true}',
        '{"id":"private"}',
      ];
      const row = get(".examples"),
        field = get("textarea");
      row.className += " xp-presets";
      ["合法参数", "格式错误", "多余字段", "超出范围"].forEach((t, i) => {
        const b = document.createElement("button");
        b.textContent = t;
        b.onclick = () => {
          field.value = presets[i];
          show();
        };
        row.append(b);
      });
      field.value = presets[2];
      field.oninput = show;
      function show() {
        let parsed,
          stage = 0,
          why =
            "这个例子只注册了 read_note。未知名称应返回明确的失败，不能猜一个相似工具直接执行。";
        if (!name()) {
          stage = 1;
          why = "参数字符串还不是完整 JSON。请检查括号、键名和双引号。";
          try {
            parsed = JSON.parse(field.value);
            stage = 2;
          } catch {}
          if (stage === 2) {
            why =
              "要求一个对象，只含字符串 id。数字、数组和额外字段均不在约定中。";
            if (
              parsed &&
              !Array.isArray(parsed) &&
              typeof parsed === "object" &&
              Object.keys(parsed).length === 1 &&
              typeof parsed.id === "string"
            ) {
              stage = 3;
              why =
                "字段类型满足要求，但允许列表没有这个键。模型无法通过自填参数扩大访问范围。";
              if (parsed.id === "project") {
                stage = 4;
                why =
                  "读取计划已准备好。检查不会自动产生副作用，调度器还要运行计划并把结果配回原编号。";
              }
            }
          }
        }
        paint(
          ".checks",
          "xp-strip",
          ["名称", "JSON", "字段", "范围"].map((key, i) => [
            key,
            i === stage ? "拒绝" : i < stage ? "通过" : "未到达",
            i === stage ? "warn" : i < stage ? "ok" : "off",
          ]),
        );
        feedback(
          stage === 4
            ? "可以准备读取"
            : "请求在第 " + (stage + 1) + " 关被拦下",
          why,
          stage < 4,
        );
      }
      show();
    },
  },
  {
    after: 7,
    title: "命令返回了一行输出，测试结束了吗？",
    exercise:
      "模拟持续 12 秒的回归测试。先等 2 秒，再用同一个进程句柄读取后续输出。比较继续等待和重新运行时的启动次数。切换到失败路径，观察出现第一行通过信息和拿到最终退出码之间的差异。",
    run({ panel, range, get, choose, paint, feedback }) {
      panel(
        "一个测试命令要跑 12 秒。先选结局和每次等待的时长，再启动。时间由按钮推进，页面不会启动真实进程。改动结局会重置记录。",
        `
    <div class="outcome"></div><div class="wait"></div>
    <div class="xp-presets"><button class="start hl-primary">启动新命令</button><button class="poll">继续等原进程</button></div>
    <div class="process"></div><div class="xp-terminal"></div>`,
      );
      let elapsed = 0,
        starts = 0;
      const outcome = choose(
        ".outcome",
        "最后一组",
        ["通过", "失败"],
        1,
        () => {
          elapsed = starts = 0;
          show();
        },
      );
      const wait = range(".wait", "单次最多等待", 1, 12, 1, 2, "秒", show);
      get(".start").onclick = () => {
        starts++;
        elapsed = 0;
        advance();
      };
      get(".poll").onclick = advance;
      function advance() {
        elapsed = Math.min(12, elapsed + wait());
        show();
      }
      function show() {
        const live = starts > 0 && elapsed < 12;
        get(".poll").disabled = !live;
        get(".start").textContent = starts ? "重新启动" : "启动新命令";
        paint(".process", "xp-strip", [
          ["启动次数", starts],
          ["当前进度", elapsed + " / 12 秒"],
          ["进程句柄", live ? "P" + starts : "无", live ? "ok" : "off"],
          [
            "退出码",
            elapsed === 12 ? String(outcome()) : "未知",
            elapsed === 12 ? (outcome() ? "warn" : "ok") : "off",
          ],
        ]);
        const log = [
          [0, "开始回归测试"],
          [2, "通过 · 日期解析"],
          [6, "通过 · 摘要模板"],
          [12, outcome() ? "失败 · 时区边界" : "通过 · 时区边界"],
        ];
        get(".xp-terminal").textContent = starts
          ? log
              .filter(([sec]) => sec <= elapsed)
              .map(([sec, msg]) => sec + "s   " + msg)
              .join("\n")
          : "等待启动…";
        feedback(
          !starts
            ? "尚未执行"
            : live
              ? "进程仍在运行"
              : outcome()
                ? "退出码 1 · 测试失败"
                : "退出码 0 · 三组均通过",
          !starts
            ? "把等待设为 2 秒，试着只启动一次就取得全部输出。"
            : live
              ? "本次等候结束，未收到退出码。继续读取同一进程的输出。重复启动会从头再跑一次，本例只跟踪最新进程，不推断旧进程已停止。"
              : "读到末尾后才可核对退出码和已运行的用例。" +
                (outcome()
                  ? "早先的通过记录不能代表全部通过。"
                  : "本例恰好覆盖三组，还得对照用户要求确认范围。"),
          !!(elapsed === 12 && outcome()),
        );
      }
      show();
    },
  },
);
