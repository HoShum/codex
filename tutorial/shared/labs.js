// Metadata is also read by the Markdown builder, which has no browser DOM.
window.labTitles = [
  null,
  "改了笔记，模型会立刻知道吗？",
  "给模型几次机会，才够它答完？",
  "这条日志还能装下吗？",
  "先返回的结果，排在第几位？",
  "点了同意，文件一定能写进去吗？",
  "按下停止后，摘要写了几遍？",
];

window.labExercises = [
  null,
  "把模拟笔记改成「推迟到下周」，禁止读取后再试读。旧结果依然写着周五，只有重新允许并成功读取，模型才拿得到新日期。",
  "把文件移到 docs 目录，让模型先读原路径，再查目录、按新路径重试，最后回答。把请求上限从 3 调到 4，观察拿到证据和说出答案之间还差哪一步。",
  "窗口有 100 格，指令、历史和问题各占 22、38、10 格。把历史压到 12 格后，42 格日志可以装下，再把日志拉到 57 格就会超出 1 格。",
  "让 A 用 200 毫秒、B 用 20 毫秒。并行时 B 先完成，普通直接调用的结果仍按 A、B 收集。切成串行，比较两种方式的总耗时。",
  "先同意在只读目录运行，再检查策略是否允许扩大权限。比较拒绝、另行批准和把目标改到可写目录时，命令分别执行了几次。",
  "在写入之后、记录结果之前中断，分别选择直接追加和先核验。两次看到的历史相同，直接追加会产生两份摘要，核验能避免重复。",
];

(() => {
  // Only fixed markup goes through innerHTML. Simulated file contents use textContent.
  function setup(element, chapter, index) {
    element.classList.add("harness-lab");
    element.innerHTML = `
      <div class="hl-head"><h3></h3><button type="button" class="hl-reset">重置</button></div>
      <div class="hl-tip"></div>
      <div class="hl-panel"></div>
      <div class="hl-feedback" role="status" aria-atomic="true">
        <strong></strong><span></span>
      </div>`;
    const get = (selector) => element.querySelector(selector);
    get("h3").textContent = window.activities[chapter][index].title;
    get(".hl-reset").onclick = () => {
      window.mountLab(element, chapter, index);
      get(".hl-reset").focus({ preventScroll: true });
    };

    function panel(tip, content) {
      get(".hl-tip").textContent = tip;
      get(".hl-panel").innerHTML = content;
    }

    function feedback(title, explanation, warn = false) {
      const box = get(".hl-feedback");
      box.dataset.warn = String(warn);
      box.firstElementChild.textContent = title;
      box.lastElementChild.textContent = explanation;
    }

    // Return accessors so controls keep focus as their shared calculation changes.
    function choose(selector, label, options, initial, onChange) {
      const row = get(selector);
      row.classList.add("hl-choice");
      row.setAttribute("role", "group");
      row.setAttribute("aria-label", label);
      row.innerHTML = `<span>${label}</span><div>
        ${options.map((name) => `<button type="button">${name}</button>`).join("")}
      </div>`;
      const buttons = row.querySelectorAll("button");
      let selected = initial;
      const mark = () =>
        buttons.forEach((button, i) =>
          button.setAttribute("aria-pressed", String(i === selected)),
        );
      mark();
      buttons.forEach((button, i) => {
        button.onclick = () => {
          if (i === selected) return;
          selected = i;
          mark();
          onChange();
        };
      });
      return () => selected;
    }

    function range(selector, label, min, max, step, initial, unit, onChange) {
      const row = get(selector);
      row.classList.add("hl-range");
      row.innerHTML = `<label><span>${label}</span><b></b>
        <input type="range" aria-label="${label}" min="${min}" max="${max}"
          step="${step}" value="${initial}"></label>`;
      const control = row.querySelector("input");
      const show = () => {
        const value = control.value + " " + unit;
        row.querySelector("b").textContent = value;
        control.setAttribute("aria-valuetext", value);
      };
      control.oninput = () => {
        show();
        onChange();
      };
      show();
      return () => control.valueAsNumber;
    }

    // These nodes are also used with learner-provided input, so only write text.
    function paint(selector, style, items) {
      const container = get(selector);
      container.classList.add("xp-view", style);
      container.replaceChildren();
      items.forEach(([key, value, status = "neutral"], i) => {
        const item = document.createElement("div");
        item.dataset.status = status;
        item.style.setProperty("--delay", i * 55 + "ms");
        const label = document.createElement("b"),
          detail = document.createElement("span");
        label.textContent = key;
        detail.textContent = value;
        item.append(label, detail);
        container.append(item);
      });
    }
    return { panel, get, feedback, choose, range, paint };
  }

  function evidence({ panel, get, choose, feedback }) {
    panel(
      "试着改掉「周五」，然后分别在禁止和允许读取时点「重新读取」。这里的文件只存在于页面中。",
      `
      <label class="hl-field">模拟磁盘中的 NOTES.md
        <input type="text" value="周五发布，先跑回归" maxlength="60" autocomplete="off">
      </label>
      <div class="hl-access"></div>
      <div class="hl-reading">
        <div><span>模型上次读到的原文</span><strong></strong></div>
        <button type="button" class="hl-primary">重新读取</button>
      </div>`,
    );
    const file = get(".hl-field input");
    let prior = file.value;
    const allowed = choose(".hl-access", "读取权限", ["禁止", "允许"], 1, () =>
      show(),
    );
    function show(attempted = false) {
      const blocked = attempted && !allowed();
      if (attempted && allowed()) prior = file.value;
      get(".hl-reading strong").textContent = prior || "（空文件）";
      const changed = prior !== file.value;
      if (blocked) {
        feedback(
          "读取被拒绝",
          "这次只能报告读取失败。上次的原文仍在历史里，不能用它确认当前内容。",
          true,
        );
      } else if (attempted) {
        feedback(
          "读取成功",
          "本次读取结果已经交回模型。试试再改一个字，看看历史会不会跟着变化。",
        );
      } else if (changed) {
        feedback(
          "历史与文件不一致",
          "改动发生在模拟磁盘上。要根据新内容回答，需要再取一次证据。",
          true,
        );
      } else {
        feedback(
          "两份内容相同",
          "上次的读取结果仍在模型上下文里。切换权限只会影响下一次读取。",
        );
      }
    }
    file.oninput = () => show();
    get(".hl-primary").onclick = () => show(true);
    show();
  }

  function loop({ panel, get, choose, range, feedback }) {
    panel(
      "每一步都要请求一次模型，工具执行不另计。模拟模型在读取失败后只查一次目录，再决定是否重试。",
      `
      <div class="hl-place"></div>
      <div class="hl-cap"></div>
      <ol class="hl-route"></ol>`,
    );
    const location = choose(
      ".hl-place",
      "NOTES.md",
      ["原位置", "移到 docs", "已删除"],
      1,
      show,
    );
    const limit = range(".hl-cap", "模型请求上限", 1, 4, 1, 3, "次", show);
    function show() {
      const place = location();
      const steps = [["读取 NOTES.md", place ? "找不到文件" : "读到发布计划"]];
      if (place) {
        steps.push([
          "查看目录",
          place === 1 ? "发现 docs/NOTES.md" : "未找到其他位置",
        ]);
        if (place === 1) steps.push(["按新路径重试", "读到发布计划"]);
      }
      steps.push(
        place === 2
          ? ["向用户求助", "请提供笔记或正确路径"]
          : ["生成回答", "周五发布，先跑回归"],
      );
      const used = Math.min(limit(), steps.length);
      get(".hl-route").innerHTML = steps
        .map(
          ([action, outcome], i) =>
            `<li class="${i < used ? "" : "hl-wait"}"><b>0${i + 1}</b><span>${action}</span>
          <span>${i < used ? outcome : "未执行"}</span></li>`,
        )
        .join("");
      if (used < steps.length) {
        feedback(
          `达到上限 · 已请求 ${used} 次`,
          `下一步「${steps[used][0]}」还没发生。提高上限，看看多一次机会能带来什么。`,
          true,
        );
      } else {
        feedback(
          `本轮结束 · 已请求 ${used} 次`,
          place === 2
            ? "没有找到新路径，直接请用户补充信息，避免反复读取同一个不存在的文件。"
            : "已经根据证据回答问题。上限只约束最多请求几次，有了答案就可以提前结束。",
        );
      }
    }
    show();
  }

  function context({ panel, get, choose, range, feedback }) {
    const labels = ["指令与工具", "历史", "问题", "日志"];
    panel(
      "固定窗口为 100 格。试着压缩历史，再把日志调长，找出刚好能放下的最大值。格数只用于演示。",
      `
      <div class="hl-history"></div>
      <div class="hl-logs"></div>
      <div class="hl-meter">
        <span class="hl-marker">上限 100</span>
        <div class="hl-stack">${labels.map(() => "<i></i>").join("")}</div>
        <div class="hl-legend">${labels
          .map((label) => `<span><i></i>${label} <b></b></span>`)
          .join("")}</div>
      </div>`,
    );
    const compressed = choose(
      ".hl-history",
      "早期历史",
      ["保留原文", "压缩成摘要"],
      0,
      show,
    );
    const logs = range(".hl-logs", "工具日志长度", 0, 80, 1, 42, "格", show);
    function show() {
      const values = [22, compressed() ? 12 : 38, 10, logs()];
      const total = values.reduce((sum, size) => sum + size);
      const headroom = 100 - total;
      const bars = get(".hl-stack").children;
      const legend = get(".hl-legend").children;
      values.forEach((size, i) => {
        bars[i].style.width = (size / 150) * 100 + "%";
        legend[i].querySelector("b").textContent = size;
      });
      const status =
        headroom < 0
          ? `超出 ${-headroom} 格`
          : headroom === 0
            ? "恰好装满"
            : `还剩 ${headroom} 格`;
      feedback(
        `${values.join(" + ")} = ${total} 格 · ${status}`,
        `现在最多可放 ${headroom + logs()} 格日志。` +
          (compressed()
            ? "压缩释放了 26 格，但摘要可能丢掉早期细节。"
            : "试着用 12 格摘要替代 38 格历史。"),
        headroom < 0,
      );
    }
    show();
  }

  function parallel({ panel, get, choose, range, feedback }) {
    panel(
      "两项独立查询，A 先提交，B 紧接着提交。拖动滑块交换快慢，再切换调度方式。这里忽略调度开销。",
      `
      <div class="hl-mode"></div>
      <div class="hl-pair"><div class="hl-delay-a"></div><div class="hl-delay-b"></div></div>
      <div class="hl-chart">
        <div class="hl-timeline"><b>A</b><span><i></i></span><small></small></div>
        <div class="hl-timeline"><b>B</b><span><i></i></span><small></small></div>
      </div>`,
    );
    const serial = choose(".hl-mode", "调度方式", ["并行", "串行"], 0, show);
    const a = range(".hl-delay-a", "A 读取笔记", 20, 240, 20, 200, "ms", show);
    const b = range(".hl-delay-b", "B 查询清单", 20, 240, 20, 20, "ms", show);
    function show() {
      const startB = serial() ? a() : 0;
      const endB = startB + b();
      const total = Math.max(a(), endB);
      const order =
        a() === endB ? "同时完成" : a() < endB ? "A 先完成" : "B 先完成";
      const rows = get(".hl-chart").children;
      const scale = a() + b();
      [a(), b()].forEach((time, i) => {
        const start = i ? startB : 0;
        const line = rows[i].querySelector("i");
        line.style.left = (start / scale) * 100 + "%";
        line.style.width = (time / scale) * 100 + "%";
        rows[i].querySelector("small").textContent =
          `${start}–${start + time} ms`;
      });
      const delta = Math.min(a(), b());
      feedback(
        `${order} · 共 ${total} ms`,
        (serial()
          ? `串行耗时相加。一起跑可省 ${delta} ms。`
          : `并行只需等较慢的那项，比串行省 ${delta} ms。`) +
          "采样循环仍按 A、B 收集，靠各自的 call_id 区分结果。",
      );
    }
    show();
  }

  function permissions({ panel, get, choose, feedback }) {
    panel(
      "模拟写入 SUMMARY.md。第一次批准仅覆盖原来的执行范围。假设写入只会因为权限不足而失败。",
      `
      <div class="hl-dir"></div>
      <div class="hl-review"></div>
      <div class="hl-extra"></div>
      <div class="hl-decision"></div>`,
    );
    const writable = choose(".hl-dir", "目标目录", ["只读", "可写"], 0, show);
    const approved = choose(
      ".hl-review",
      "首次审批",
      ["拒绝", "同意"],
      1,
      show,
    );
    const extra = choose(
      ".hl-extra",
      "扩大权限",
      ["策略禁止", "另行拒绝", "另行批准"],
      0,
      show,
    );
    function show() {
      const review = approved() && !writable();
      get(".hl-extra").hidden = !review;
      const path = ["请求写入"];
      let attempts = 0;
      let reason,
        saved = false;
      if (!approved()) {
        path.push("首次拒绝");
        reason = "审批就已拒绝。即使目录可写，命令也不会启动。";
      } else {
        attempts++;
        path.push("首次批准");
        if (writable()) {
          saved = true;
          reason = "这个目录在原有权限内，第一次就能写入。";
        } else {
          path.push("沙箱拦截");
          if (extra() === 2) {
            path.push("另行批准", "重试");
            attempts++;
            saved = true;
            reason =
              "策略允许申请更大范围，新的审批也已通过。第二次运行才写入成功。";
          } else if (extra() === 1) {
            path.push("升级被拒");
            reason =
              "可以申请额外权限，但本次申请被拒。停止重试，保留失败原因。";
          } else {
            path.push("不允许升级");
            reason =
              "首次批准没有改变目录权限。策略禁止扩大执行范围，不能继续重试。";
          }
        }
      }
      path.push(saved ? "写入成功" : "未写入");
      get(".hl-decision").textContent = path.join(" → ");
      feedback(
        `已执行 ${attempts} 次 · ${saved ? "摘要已保存" : "文件未改变"}`,
        reason,
        !saved,
      );
    }
    show();
  }

  function recovery({ panel, get, choose, feedback }) {
    panel(
      "模拟往空文件末尾追加一行。可切换中断时机，再比较两种恢复操作。每次选择都从该中断点重新推演。",
      `
      <div class="hl-when"></div>
      <div class="hl-report">
        <div><span>会话中留存的记录</span><strong></strong></div>
        <div><span>中断时的 SUMMARY.md</span><strong></strong></div>
      </div>
      <div class="hl-method"></div>
      <div class="hl-file"><span>恢复后的 SUMMARY.md</span><div></div></div>`,
    );
    const when = choose(
      ".hl-when",
      "中断时机",
      ["写入前", "写完未记录", "已记录结果"],
      1,
      show,
    );
    const inspect = choose(
      ".hl-method",
      "恢复操作",
      ["直接追加", "先核验再补写"],
      0,
      show,
    );
    const line = "周五发布，先跑回归";
    function show() {
      const written = when() > 0;
      const [record, disk] = get(".hl-report").children;
      record.querySelector("strong").textContent =
        when() === 2 ? "调用与成功结果" : "只有调用请求";
      disk.querySelector("strong").textContent = written ? line : "（空文件）";
      const duplicate = written && !inspect();
      const output = get(".hl-file div");
      output.replaceChildren();
      for (let i = 1; i <= (duplicate ? 2 : 1); i++) {
        const row = document.createElement("div");
        row.textContent = `${i}　${line}`;
        output.append(row);
      }
      const reason = inspect()
        ? written
          ? "核验时发现已有相同内容，跳过写入。即使记录不完整，也能避免重复。"
          : "检查发现文件为空，补写一行。"
        : written
          ? "停止没有撤回上次写入，直接追加就多了一行。切换到「先核验再补写」试试。"
          : "这次刚好没有写过。试试把中断时机改成「写完未记录」，观察相同记录下的不同后果。";
      feedback(
        duplicate ? "两行摘要 · 重复写入" : "一行摘要 · 内容正确",
        reason,
        duplicate,
      );
    }
    show();
  }

  const labs = [null, evidence, loop, context, parallel, permissions, recovery];
  window.activities = labs.map((run, id) =>
    id
      ? [
          {
            run,
            title: window.labTitles[id],
            exercise: window.labExercises[id],
            after: [0, 2, 2, 3, 4, 5, 7][id],
          },
        ]
      : null,
  );
  window.mountLab = (element, chapter, index = 0) =>
    window.activities[chapter][index].run(setup(element, chapter, index));
})();
