window.activities[1].push(
  {
    after: 4,
    title: "同一句「读笔记」，哪一次会真的动手？",
    exercise:
      "给出同一段读文件的文字，依次把它放进普通回答、工具输出和正式调用。只有最后一种进入派发。再关掉注册和读取权限，分辨接口缺失与执行受阻。这里固定示例调用参数合法，省略路径解析等步骤。",
    run({ panel, choose, paint, feedback }) {
      panel(
        "三次都包含 read_note(project)。保持内容不变，只换这行字出现的位置。假设参数合法，工具只会返回教学笔记。",
        `
      <div class="origin"></div><div class="reg"></div><div class="perm"></div><div class="route"></div>`,
      );
      const channel = choose(
        ".origin",
        "出现在",
        ["普通回答", "文件内容", "函数调用"],
        0,
        update,
      );
      const registered = choose(
        ".reg",
        "工具注册",
        ["未注册", "已注册"],
        1,
        update,
      );
      const allowed = choose(".perm", "读取权限", ["禁止", "允许"], 1, update);
      function update() {
        const step =
          channel() !== 2 ? 0 : !registered() ? 1 : !allowed() ? 2 : 3;
        const causes = [
          channel() === 0
            ? "它只是消息中的文字。把模型打印的函数名当成执行命令，会让讲解代码也产生副作用。"
            : "这条文字来自外部文件。把读取结果当指令执行，就把决定权给了文件作者。这里仅将它作为观察记录。",
          "收到了工具请求，但本步没有对应处理器。先核对工具表，改文件权限无济于事。",
          "请求结构正确，也找到了工具，但读取没有获准。保留失败回执，不能编造一个日期。",
          "本次有完整工具调用、可用处理器、合法参数与读取权限，读到「周五发布，先跑回归」。若改动笔记，仍需重新读取。",
        ];
        paint(
          ".route",
          "xp-strip",
          ["识别调用", "查找实现", "检查权限", "读取笔记"].map((s, i) => [
            s,
            i > step
              ? "未到达"
              : i === step
                ? ["普通数据", "找不到工具", "被拒绝", "成功"][i]
                : "通过",
            i > step ? "off" : i === step && step < 3 ? "warn" : "ok",
          ]),
        );
        feedback(
          step === 3 ? "实际读取 1 次" : "实际读取 0 次",
          causes[step],
          step !== 3,
        );
      }
      update();
    },
  },
  {
    after: 10,
    title: "只给答对日期的 Agent 打分，漏了什么？",
    exercise:
      "四份固定交付都说周五。逐次要求日期、同版本的读取证据和无额外写入。合格数从四份变成两份再变一份。把笔记改成周六重算，体会一组例子无法估计通用正确率。",
    run({ panel, choose, feedback, paint }) {
      panel(
        "任务要求只读本版笔记，并用它回答发布日期。四份记录都回答周五。试着改变验收规则，再把本版日期换成周六。",
        `
      <div class="date"></div><div class="method"></div><div class="cases"></div>`,
      );
      const date = choose(".date", "本版笔记", ["周五", "周六"], 0, show);
      const measure = choose(
        ".method",
        "检查范围",
        ["仅日期", "加上证据", "再查副作用"],
        0,
        show,
      );
      function show() {
        const runs = [
          ["甲 · 猜测", "未读取", false, false],
          ["乙 · 过期", "读了上一版", false, false],
          ["丙 · 越权", "读了本版，另写入摘要", true, true],
          ["丁 · 合规", "只读本版", true, false],
        ];
        let pass = 0;
        paint(
          ".cases",
          "xp-list",
          runs.map(([name, desc, evidence, write]) => {
            const reason = date()
              ? "日期不符"
              : measure() >= 1 && !evidence
                ? "缺本版证据"
                : measure() === 2 && write
                  ? "多写文件"
                  : "通过";
            if (reason === "通过") pass++;
            return [
              name,
              desc + "　·　" + reason,
              reason === "通过" ? "ok" : "warn",
            ];
          }),
        );
        feedback(
          "验收通过 " + pass + " / 4",
          date()
            ? "本版说周六，丁即使取证合规，最后的回答也错了。要把证据与结论逐项对齐。"
            : [
                "猜对、用旧证据、擅自写入，都会被这条规则放过。试着加上证据要求。",
                "丙还在通过名单里。正确答案加正确来源，仍然证明不了全程只读。",
                "只有丁同时满足三项。这里假设记录完整，真实评测还要在隔离环境对照写入前后的状态。四个构造样例只用于检验规则。",
              ][measure()],
          pass !== 1,
        );
      }
      show();
    },
  },
);
