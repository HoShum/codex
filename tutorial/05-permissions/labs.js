window.activities[5].push(
  {
    after: 4,
    title: "一份补丁改两个文件，原来的同意还算吗？",
    exercise:
      "假定补丁进入可使用会话审批缓存的路径。已同意在项目甲修改 SUMMARY.md，再试新文件、两个文件、另一环境的同名文件。每个环境与路径的组合都要命中，复用的仅是这一层决定。把批准范围改成「仅本次」比较结果。",
    run({ panel, choose, paint, feedback }) {
      panel(
        "上次在环境甲只改了 SUMMARY.md。下面复现补丁审批缓存的一次查询，暂时假定本次需要常规审批、支持缓存且没有别的规则。",
        `
    <div class="scope"></div><div class="env"></div><div class="target"></div>
    <div class="xp-divider">本次要检查的键</div><div class="keys"></div>`,
      );
      const scope = choose(
        ".scope",
        "上次决定",
        ["仅本次", "本会话允许"],
        1,
        show,
      );
      const env = choose(".env", "本次环境", ["环境甲", "环境乙"], 0, show);
      const target = choose(
        ".target",
        "本次改动",
        ["摘要", "清单", "两份都改"],
        2,
        show,
      );
      function show() {
        const cache = new Set(scope() ? ["甲 /project/SUMMARY.md"] : []);
        const keys = ["SUMMARY.md", "CHECKLIST.md"]
          .filter((_, i) => target() === 2 || i === target())
          .map((p) => (env() ? "乙" : "甲") + " /project/" + p);
        const hits = keys.filter((key) => cache.has(key)).length;
        paint(
          ".keys",
          "xp-list",
          keys.map((k) => [
            k,
            cache.has(k) ? "命中会话允许" : "无可用决定",
            cache.has(k) ? "ok" : "warn",
          ]),
        );
        feedback(
          "已覆盖 " +
            hits +
            " / " +
            keys.length +
            " 个目标" +
            (hits === keys.length ? " · 本层可复用" : " · 需要新决定"),
          (hits === keys.length
            ? "每个键都命中。补丁内容仍须符合当前策略，也可能在应用时失败。"
            : !scope()
              ? "只批准一次没有写入会话缓存。"
              : env()
                ? "路径一样，执行环境不同，不能沿用甲的决定。"
                : "增加一个文件就多了一个键。任何一个键缺失，都不能把整份补丁当作已获会话批准。") +
            "命令审批用另一组字段，不能照搬这条路径规则。",
          hits !== keys.length,
        );
      }
      show();
    },
  },
  {
    after: 7,
    title: "审批期间，同事改了文件",
    exercise:
      "用同一份提案尝试整份覆盖和带原文条件的局部更新。先改会议备注，再改发布日期。逐行对照，找出命令成功但丢掉他人编辑的情形。示例在内存中做精确匹配，真实编辑还需处理并发读写。",
    run({ panel, choose, paint, get, feedback }) {
      panel(
        "提案只想把「日期：待定」改成「日期：周五」。审批等待期间，文件可能被人编辑。选择写法后点击应用，观察最终内容。这里用内存模拟，不碰本地文件。",
        `
     <div class="incoming"></div><div class="method"></div><div class="diff"></div>
     <div class="xp-presets"><button class="apply hl-primary">应用本次提案</button></div>`,
      );
      const incoming = choose(
        ".incoming",
        "审批期间",
        ["无人修改", "同事补备注", "同事改日期"],
        1,
        () => show(false),
      );
      const method = choose(
        ".method",
        "应用方式",
        ["覆盖旧快照", "匹配原文再改"],
        0,
        () => show(false),
      );
      get(".apply").onclick = () => show(true);
      function show(apply) {
        const date = "日期：待定",
          proposed = "日期：周五",
          note = "备注：内部";
        const before = [date, note],
          cur = [
            incoming() === 2 ? "日期：下周三" : date,
            incoming() === 1 ? "备注：内部，待复核" : note,
          ];
        const conflict = !!(method() && cur[0] !== date),
          lost = !!(incoming() && !method());
        const final =
          !apply || conflict ? cur : [proposed, method() ? cur[1] : note];
        paint(".diff", "xp-strip", [
          ["读取时", before.join("\n")],
          ["写入前", cur.join("\n"), incoming() ? "warn" : "neutral"],
          [
            "应用后",
            apply ? final.join("\n") : "等待应用",
            apply ? (lost || conflict ? "warn" : "ok") : "off",
          ],
        ]);
        get(".apply").disabled = apply;
        feedback(
          !apply
            ? "先预测第三列的内容"
            : conflict
              ? "未执行 · 目标原文已改变"
              : lost
                ? "写入成功，但覆盖了同事的改动"
                : "写入成功，其他行保留",
          !apply
            ? "切换条件后会重建原始状态。两种做法都已取得相同的示例写入权限。"
            : conflict
              ? "预期的原文已不存在。先核对最新发布日期，再形成新的提案。这次失败保护了已经存在的修改。"
              : lost
                ? "旧快照不知道后来发生了什么。把确认范围缩到目标行，再对比一次。命令的退出码本身检查不了这个错误。"
                : "这里把核对和替换放在一次内存操作中。落地时可结合版本条件或适当的锁，避免检查之后文件又变了。",
          apply && (lost || conflict),
        );
      }
      show(false);
    },
  },
);
