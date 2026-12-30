// One player for hand-traced Rust branches and measured Node.js experiments.
function mountBench(rust, n) {
  const root = $("#bench"),
    lab = rust ? window.branches[n - 1] : window.exercises[n - 1];
  const get = (s) => $(s, root);
  const controls = rust
    ? [["执行条件", ...lab.cases.map((c) => c[0])]]
    : lab.controls;
  const source = rust
    ? [window.sourceTour[n - 1], lab]
    : [
        {
          start: 1,
          path: workshopFiles[n - 1],
          code: window.miniFiles[workshopFiles[n - 1]],
        },
      ];
  const selections = controls.map(() => 0);
  root.innerHTML = `<div class="bench-intro"><small>${rust ? "分支推演 · Rust" : "参数实验 · Node.js"}</small>
 <h3>${esc(lab.title)}</h3>
 <p>${rust ? "切换条件，再逐步查看关键行。这里按源码手工推演可能的路径。" : prose(lab.task)}</p></div>
 <div class="bench-settings">${controls.map(([label, ...choices], i) => `<div class="switch-set" role="group" aria-label="${esc(label)}"><b>${esc(label)}</b><div>${choices.map((x, k) => `<button data-input="${i}" data-value="${k}" aria-pressed="${k === 0}">${esc(x)}</button>`).join("")}</div></div>`).join("")}</div>
 ${rust ? "" : '<details class="predict"><summary>先预测 · ' + esc(lab.prediction.question) + '</summary><div class="possible"></div><div class="prediction-result" role="status" hidden></div></details>'}
 <div class="bench-stage">
 <div class="bench-flow" aria-label="选择帧"></div>
 <div class="watch-code"></div>
 <div class="bench-result" role="status" aria-live="polite"></div>
 <div class="pinned" hidden></div>
 <div class="bench-controls">
 <button class="btn primary automatic"></button><button class="round backward" aria-label="上一帧">${icon("left", 16)}</button>
 <button class="round advance" aria-label="下一帧">${icon("right", 16)}</button>
 <span></span>
 <button class="pin">保留本帧对比</button></div>
 </div>
 ${rust ? "" : '<div class="recreate"><small>构建时用本地示例运行并记录，切换条件可回放不同结果。完整项目复现命令</small><div><code></code><button aria-label="复制复现命令">' + icon("copy", 15) + "</button></div></div>"}`;
  let current = 0,
    frames = [],
    timer;
  const auto = get(".automatic");
  function pause() {
    clearTimeout(timer);
    timer = null;
    if (runningTimeline === pause) runningTimeline = null;
    auto.innerHTML =
      current === frames.length - 1
        ? icon("replay", 15) + "重播"
        : icon("play", 15) + "播放";
  }
  function paint(i, play = false) {
    current = Math.max(0, Math.min(i, frames.length - 1));
    pause();
    const [ln, title, status, why] = frames[current],
      done = current === frames.length - 1;
    const item = source.find(
      (s) =>
        ln >= s.start && ln < s.start + s.code.trimEnd().split("\n").length,
    );
    const lines = item.code.trimEnd().split("\n");
    const offset = ln - item.start,
      first = Math.max(0, Math.min(offset - 1, lines.length - 3));
    const part = lines.slice(first, first + 3);
    const indent = Math.min(
      ...part.filter((s) => s.trim()).map((s) => s.search(/\S/)),
    );
    get(".watch-code").innerHTML =
      `<div class="at-line">${esc(item.path.split("/").pop())}　·　L${ln}<button title="查看这一行的完整片段">定位源码 ${icon("go", 15)}</button></div><div class="code-preview">${part
        .map((s, j) => {
          const num = first + j + item.start;
          return `<div class="${num === ln ? "watching" : ""}"><b>${num}</b><span>${colorLine(s.slice(indent)) || "&nbsp;"}</span></div>`;
        })
        .join("")}</div>`;
    get(".at-line button").onclick = () => {
      pause();
      const line = $(`.guided-source .line[data-n="${ln}"]`);
      if (!line) return;
      line.scrollIntoView({ block: "center", inline: "nearest" });
      $$(".line.selected").forEach((s) => s.classList.remove("selected"));
      line.classList.add("selected");
      const back = $(".return-to-lab", line.closest(".guided-source"));
      if (back) back.hidden = false;
    };
    get(".bench-result").innerHTML =
      `<div><b>${esc(title)}</b><span>${prose(status)}</span></div><p>${prose(why)}</p>`;
    const flow = get(".bench-flow");
    flow.style.setProperty("--at", current);
    $$("button", flow).forEach((button, j) => {
      button.classList.toggle("past", j < current);
      button.setAttribute("aria-pressed", current === j);
    });
    get(".backward").disabled = current === 0;
    get(".advance").disabled = done;
    get(".bench-controls span").textContent =
      pad(current + 1) + " / " + pad(frames.length);
    if (play && !done) {
      runningTimeline = pause;
      auto.innerHTML = icon("pause", 15) + "暂停";
      timer = setTimeout(() => paint(current + 1, true), 4200);
    }
  }
  function predict() {
    const { options } = lab.prediction;
    const answer = get(".prediction-result");
    const list = get(".possible");
    const matches = ([a, b]) => a === selections[0] && b === selections[1];
    const correct = options.findIndex(([, routes]) => routes.some(matches));
    const [, , frame] = options[correct][1].find(matches);
    answer.hidden = true;
    list.innerHTML = options
      .map(([label]) => "<button>" + esc(label) + "</button>")
      .join("");
    const buttons = $$("button", list);
    buttons.forEach(
      (btn, i) =>
        (btn.onclick = () => {
          const right = i === correct;
          const [ln, , value, why] = frames[frame];
          paint(frame);
          buttons.forEach((b, j) => {
            b.classList.toggle("right", j === correct);
            b.classList.toggle("wrong", j === i && !right);
          });
          answer.hidden = false;
          answer.innerHTML =
            "<b>" +
            (right ? "预测正确" : "再看第 " + ln + " 行") +
            "</b>　" +
            prose(value) +
            "　" +
            prose(why);
          // Show the smallest change to the controls that produces this other answer.
          const candidates = options.flatMap(([, routes], j) =>
            j === correct || (!right && j !== i) ? [] : routes,
          );
          const distance = (route) =>
            selections.filter((v, j) => v !== route[j]).length;
          const route = candidates.sort((a, b) => distance(a) - distance(b))[0];
          const changes = controls.flatMap(([name, ...choices], j) =>
            route[j] === selections[j]
              ? []
              : [name + "改为「" + choices[route[j]] + "」"],
          );
          const go = document.createElement("button");
          go.textContent =
            (right ? "换个条件再试" : "复现你的预测") +
            " · " +
            changes.join("，");
          go.onclick = () => {
            if (!right) {
              if (!get(".pinned").hidden) get(".pin").click();
              get(".pin").click();
            }
            for (let j = 0; j < 2; j++) selections[j] = route[j];
            reset();
            if (!right) paint(route[2]);
            get(".possible button").focus({ preventScroll: true });
          };
          answer.appendChild(go);
        }),
    );
  }
  function reset() {
    frames = rust
      ? lab.cases[selections[0]].slice(1).map(([l, v, d]) => [l, "L" + l, v, d])
      : lab.runs[selections[0]][selections[1]];
    $$(".switch-set button", root).forEach((b) =>
      b.setAttribute(
        "aria-pressed",
        Number(b.dataset.value) === selections[Number(b.dataset.input)],
      ),
    );
    if (!rust) predict();
    const flow = get(".bench-flow");
    flow.style.setProperty("--size", frames.length);
    flow.innerHTML =
      `<i></i>` +
      frames
        .map(
          ([l, t], i) =>
            `<button title="${esc(t)}" aria-label="第${i + 1}帧 第${l}行"><b>${pad(i + 1)}</b><small>${rust ? "L" + l : esc(t)}</small></button>`,
        )
        .join("");
    $$("button", flow).forEach((b, i) => (b.onclick = () => paint(i)));
    if (!rust)
      get(".recreate code").textContent =
        "node experiment.mjs " + pad(n) + " " + selections.join(" ");
    paint(0);
  }
  $$(".switch-set button", root).forEach(
    (b) =>
      (b.onclick = () => {
        selections[Number(b.dataset.input)] = Number(b.dataset.value);
        reset();
      }),
  );
  get(".pin").onclick = () => {
    const box = get(".pinned"),
      pin = box.hidden;
    box.hidden = !pin;
    if (pin) {
      const [ln, title, status] = frames[current];
      const labels = controls.map((arr, j) => arr[1 + selections[j]]);
      box.innerHTML = `<b>对照 · ${esc(labels.join(" / "))} · L${ln}</b><div>${rust ? "" : esc(title) + "　"}${prose(status)}</div>`;
    }
    get(".pin").textContent = pin ? "取消对比" : "保留本帧对比";
  };
  get(".backward").onclick = () => paint(current - 1);
  get(".advance").onclick = () => paint(current + 1);
  if (!rust)
    get(".recreate button").onclick = () =>
      copy(get(".recreate code").textContent);
  auto.onclick = () => {
    if (timer) return pause();
    stop();
    paint(current === frames.length - 1 ? 0 : current, true);
  };
  reset();
}

const paras = (words) => words.map((p) => `<p>${prose(p)}</p>`).join("");
function guideMenu(rust) {
  const links = rust
    ? [
        ["origin", "入口"],
        ["related", "关联源码"],
        ["bench", "分支推演"],
        ["reflect", "自测"],
      ]
    : [
        ["design", "思路"],
        ["bench", "实验"],
        ["coding", "跟写"],
        ["inspect", "验收"],
        ["more", "练习"],
      ];
  return `<nav class="guide-menu" aria-label="本页章节">${links.map(([key, text]) => `<button data-jump="${key}">${text}</button>`).join("")}${rust ? "" : '<span class="writing-count"></span>'}</nav>`;
}
function guidedSource(text, name, start = 1, focus = [], url = "") {
  return `<div class="guided-source">${codeBox(text, name, start, focus, url, true)}<button hidden class="return-to-lab">返回实验 ${icon("replay", 14)}</button></div>`;
}
function chapterCode(t, focus) {
  const url =
    gitUrl +
    t.path +
    "#L" +
    t.start +
    "-L" +
    (t.start + t.code.split("\n").length - 1);
  return guidedSource(t.code, t.path, t.start, focus, url);
}
function importMap(n) {
  const box = $(".import-view");
  if (!box) return;
  const path = [{ step: n }];
  const lineAt = (step, line) =>
    window.miniFiles[workshopFiles[step - 1]].split("\n")[line - 1];
  function draw() {
    const current = path.at(-1),
      { step, definition } = current;
    const refs = window.guides[step - 1].imports;
    const file = workshopFiles[step - 1],
      parent = path.at(-2);
    const chunk = window.guides[step - 1].chunks.find(
      (c) => c.end >= definition,
    );
    box.innerHTML = `<div class="import-path">${path.map(({ step, name }, i) => `<button data-return="${i}" aria-label="返回第 ${step} 步">${pad(step)} · ${esc(name || workshopFiles[step - 1])}</button>`).join(icon("right", 14))}</div>
   ${
     parent
       ? `<div class="definition"><small>${esc(workshopFiles[parent.step - 1])} · L${current.at}</small><code>${esc(lineAt(parent.step, current.at))}</code>
   <small>${esc(file)} · L${definition}</small><code>${esc(lineAt(step, definition))}</code>
   <a href="#8/${step}">回看第 ${pad(step)} 步 · ${prose(chunk.title)} ${icon("go", 14)}</a></div>`
       : ""
   }
   <small>${refs.length ? esc(file) + " 直接导入的名称" : "到达源头，这个文件没有导入其他编号文件。"}</small>
   <div class="import-choices">${refs.map(({ name, step }, i) => `<button data-link="${i}"><b>${pad(step)}</b>${esc(name)}</button>`).join("")}</div>`;
    $$("[data-return]", box).forEach(
      (b) =>
        (b.onclick = () => {
          path.length = Number(b.dataset.return) + 1;
          draw();
        }),
    );
    $$("[data-link]", box).forEach(
      (b) =>
        (b.onclick = () => {
          path.push(refs[Number(b.dataset.link)]);
          draw();
        }),
    );
    if (box.closest("details").open) {
      $(".import-path button:last-child", box).focus({ preventScroll: true });
      if (box.getBoundingClientRect().top < 160)
        box.closest("details").scrollIntoView({ block: "start" });
    }
  }
  draw();
}
function attachGuide(rust, n) {
  mountBench(rust, n);
  const jump = (id) => {
    stop();
    if (id === "more") $("#more").open = true;
    const where = document.getElementById(id);
    where.scrollIntoView({ block: "start" });
  };
  $$(".guide-menu button").forEach(
    (b) => (b.onclick = () => jump(b.dataset.jump)),
  );
  $$(".return-to-lab").forEach((b) => (b.onclick = () => jump("bench")));
  if (rust) return;
  importMap(n);
  const checks = $$(".chunk-check input");
  const storageKey = "codex-workshop-" + n;
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey) || "[]");
    checks.forEach((b, i) => (b.checked = !!saved[i]));
  } catch {}
  function paint() {
    const total = checks.filter((b) => b.checked).length;
    $(".writing-count").textContent = total + " / " + checks.length + " 段";
    checks.forEach((b) =>
      b.closest(".piece").classList.toggle("ready", b.checked),
    );
  }
  checks.forEach(
    (b) =>
      (b.onchange = () => {
        paint();
        try {
          localStorage.setItem(
            storageKey,
            JSON.stringify(checks.map((b) => b.checked)),
          );
        } catch {}
      }),
  );
  paint();
  const parts = $$(".piece");
  $(".piece-select").onchange = (e) => {
    if (e.target.value !== "") jump("chunk-" + e.target.value);
    e.target.value = "";
  };
  const file = workshopFiles[n - 1],
    lines = window.miniFiles[file].split("\n");
  parts.forEach((el, i) => {
    const chunk = window.guides[n - 1].chunks[i];
    $(".copy", el).onclick = () =>
      copy(lines.slice(chunk.start - 1, chunk.end).join("\n") + "\n");
  });
  $("#probe-download").onclick = () => {
    const a = document.createElement("a");
    a.download = "check-" + pad(n) + ".mjs";
    a.href =
      "data:text/javascript;charset=utf-8," +
      encodeURIComponent(window.guides[n - 1].probe + "\n");
    a.click();
  };
}
