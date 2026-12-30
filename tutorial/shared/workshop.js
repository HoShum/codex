// Stages and source references share the same ordering as the offline notes.
window.sourceTour.push(...window.sourceCases, ...window.boundaryCases);
const workshopFiles = window.stageFiles;
const workshopTitles = [
  "约定模型接口",
  "校验工具参数",
  "写出行动循环",
  "决定能否写入",
  "事件与步数限制",
  "接入真实模型",
  "设计斜杠命令",
  "循环的逐步输出",
  "错误分类与重试",
  "会话持久化与恢复",
  "受限的自动审批",
  "可靠的局部编辑",
  "@ 文件与上下文注入",
  "主动提问与任务计划",
  "带有效期的长期记忆",
  "回退对话与笔记",
  "压缩历史，保留配对",
  "渐进加载技能与图片输入",
  "注册本地 MCP 工具",
  "后台命令与外部事件",
  "子代理的隔离与协作",
  "旁问 /btw 与 fork 分支",
  "组合验收发布助手",
];
const catalogGroups = {
  7: [
    [1, 11, "跟读一次完整的 Turn"],
    [12, 17, "拆解输入、编辑与授权"],
    [18, 23, "拆解记忆、工具与协作"],
    [24, 27, "追查故障与状态边界"],
  ],
  8: [
    [1, 6, "搭起最小循环"],
    [7, 14, "加上命令、审批与计划"],
    [15, 22, "实现记忆、扩展与协作"],
    [23, 23, "组合验收"],
  ],
};
const observeAt = [
  0, 1, 5, 2, 8, 11, 4, 12, 6, 24, 25, 16, 15, 13, 17, 19, 25, 18, 20, 21, 22,
  23, 23, 24,
];
const buildAt = [
  0, 1, 3, 17, 6, 2, 8, 19, 11, 3, 9, 5, 7, 13, 18, 12, 11, 14, 17, 15, 18, 19,
  20, 21, 9, 16, 15, 20,
];
function explore(id, n, label) {
  const name =
    id === 7 ? window.sourceTour[n - 1].title : workshopTitles[n - 1];
  return `<a class="bridge" href="#${id}/${n}"><b>${label} · ${pad(n)}</b><span>${esc(name)}</span>${icon("right", 16)}</a>`;
}
function groupTitle(id, n) {
  return catalogGroups[id].find(([a, b]) => n >= a && n <= b)[2];
}
const highlights = [
  [1496, 1497, 1508],
  [830, 834],
  [1448, 1451],
  [3384, 3385],
  [347, 349],
  [380, 386, 387],
  [347, 349, 355],
  [196, 197, 207],
  [3278, 3287],
  [926, 927],
  [960, 964, 965],
];

function colorLine(line) {
  const tokens =
    /(\/\/.*|"(?:\\.|[^"\\])*"|\u0060[^\u0060]*\u0060|\b(?:let|fn|struct|type|const|import|export|if|else|true|false|async|function|while|for|match|await|pub|mut|return|try|catch|from|throw|new|as|typeof|readonly|instanceof|in)\b|\b[A-Z]\w*\b)/g;
  return line
    .split(tokens)
    .map((x, i) => {
      if (i % 2 === 0) return esc(x);
      const cls = x.startsWith("//")
        ? "comment"
        : /^["\u0060]/.test(x)
          ? "str"
          : /^[A-Z]/.test(x)
            ? "type"
            : "keyword";
      return `<span class="${cls}">${esc(x)}</span>`;
    })
    .join("");
}
function codeBox(code, name, start = 1, focus = [], link = "", exact = false) {
  const lines = code.trimEnd().split("\n");
  const indent = Math.min(
    ...lines.filter((s) => s.trim()).map((s) => s.search(/\S/)),
  );
  const content = lines
    .map(
      (s, i) =>
        `<span class="line ${focus.includes(start + i) ? "lit" : ""}" data-n="${start + i}">${colorLine(s.slice(exact && !link ? 0 : indent))}</span>`,
    )
    .join("\n");
  return `<div class="code"><div class="filebar">${link ? `<a href="${link}" target="_blank" rel="noopener">${name} ${icon("topRight", 14)}</a>` : `<span>${name}</span>`}<button class="copy">${icon("copy", 16)}复制</button></div><pre tabindex="0">${content}</pre></div>`;
}
// A small reader for the code fences, prose, lists and tables in our own lab notes.
function instructions(markdown) {
  const inline = (line) =>
    prose(line)
      .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
      .replace(
        /\[([^\]]+)\]\((https:\/\/platform\.openai\.com\/[^)]+)\)/g,
        '<a href="$2" target="_blank" rel="noopener">$1</a>',
      )
      .replace(
        /\[([^\]]+)\]\(\.\.\/\.\.\/(codex-rs\/[^)]+)\)/g,
        `<a href="${gitUrl}$2" target="_blank" rel="noopener">$1</a>`,
      )
      .replace(
        /\[harness.test.ts\]\(\.\/harness.test.ts\)/g,
        "本步的 <code>harness.test.ts</code>",
      );
  return markdown
    .trim()
    .split(/^\u0060\u0060\u0060\w*\s*$/m)
    .map((block, i) => {
      if (i % 2 === 1)
        return `<div class="cmd"><pre tabindex="0">${esc(block.trim())}</pre><button class="copy" aria-label="复制代码">${icon("copy", 16)}</button></div>`;
      return block
        .trim()
        .split(/\n\n+/)
        .map((paragraph) => {
          if (!paragraph) return "";
          if (paragraph.startsWith("##"))
            return "<h3>" + inline(paragraph.replace(/^#+\s*/, "")) + "</h3>";
          if (paragraph.startsWith("|")) {
            const rows = paragraph.split("\n").filter((_, i) => i !== 1);
            return (
              '<div class="table-wrap"><table>' +
              rows
                .map(
                  (row, i) =>
                    "<tr>" +
                    row
                      .slice(1, -1)
                      .split("|")
                      .map((c) => `<td>${inline(c.trim())}</td>`)
                      .join("") +
                    "</tr>",
                )
                .join("") +
              "</table></div>"
            );
          }
          if (/^(-|1\.) /.test(paragraph)) {
            const tag = paragraph[0] === "-" ? "ul" : "ol";
            return (
              `<${tag}>` +
              paragraph
                .split("\n")
                .map(
                  (s) =>
                    "<li>" + inline(s.replace(/^(-|\d+\.) /, "")) + "</li>",
                )
                .join("") +
              `</${tag}>`
            );
          }
          return "<p>" + inline(paragraph) + "</p>";
        })
        .join("");
    })
    .join("");
}
function station(n) {
  const t = window.sourceTour[n - 1],
    alt = window.branches[n - 1];
  const focus = [
    ...new Set(
      alt.cases
        .flatMap((c) => c.slice(1).map((f) => f[0]))
        .filter(
          (i) => i >= alt.start && i < alt.start + alt.code.split("\n").length,
        ),
    ),
  ];
  return `<div class="counter">${groupTitle(7, n)}　/　第 ${pad(n)} 站，共 ${window.sourceTour.length} 站</div>
  <h2>${prose(t.title)}</h2>
  <p>${prose(t.lead)}</p>
  ${guideMenu(true)}
  <section id="origin">
  ${n === 1 ? '<div class="observe">记下两个编号。T1 代表一轮任务，C1 代表读取笔记的那次调用。先只跟高亮行，遇到 <code>.await</code> 就问「这里要等谁？」</div>' : ""}
  ${chapterCode(t, t.focus || highlights[n - 1])}
  <h3><code>${esc(t.symbol)}</code></h3>
  ${paras(t.explain)}</section>
  <section id="related"><div class="section-label">沿源码再走一步</div><h3>${prose(alt.title)}</h3>
  ${chapterCode(alt, focus)}
  ${paras(alt.explain)}
  </section>
  <div id="bench"></div>
  <section id="reflect">
  <div class="observe"><strong>回到源码</strong>　${prose(t.watch)}</div>
  <details class="reflect"><summary>想一想 · ${prose(t.question)}</summary><p>${prose(t.answer)}</p></details>
  </section>`;
}
function transcript(n) {
  const examples = window.nodeExamples[n - 1];
  return `<details class="console-view"${n === 23 ? " open" : ""}><summary>${icon("play", 15)}对照本步的运行记录${examples.length > 1 ? " · " + examples.length + " 组" : ""}</summary>
 <div class="console-content"><p>使用 Node.js 在打包时运行。选择命令，查看这次执行实际打印的内容。</p>
 <div class="run-select">${examples.map((ex, i) => `<button aria-pressed="${i === 0}">${esc(ex.command)}</button>`).join("")}</div>
 <pre role="status" tabindex="0">${esc(examples[0].output)}</pre></div></details>`;
}
function practice(n) {
  const i = n - 1,
    file = workshopFiles[i],
    g = window.guides[i],
    check = "check-" + pad(n) + ".mjs";
  const [intro, ...blocks] = window.stepData[i].split("\n\n");
  const lines = window.miniFiles[file].split("\n");
  const testName = {
    6: "harness",
    14: "runtime",
    22: "extensions",
    23: "release",
  }[n];
  const viewFile = (f, label) =>
    `<details class="full"><summary>${icon("code")}查看${label} · ${esc(f)}</summary>${codeBox(window.miniFiles[f], f)}</details>`;
  const tests = testName ? viewFile(testName + ".test.ts", "测试") : "";
  const command = (t) =>
    instructions("\u0060\u0060\u0060sh\n" + t + "\n\u0060\u0060\u0060");
  const pieces = g.chunks
    .map(
      (
        { title, before, after, start, end },
        j,
      ) => `<section id="chunk-${j}" class="piece">
   <div class="piece-title"><b>${pad(j + 1)}</b><h3>${prose(title)}</h3></div>
   ${paras(before)}
   ${guidedSource(lines.slice(start - 1, end).join("\n"), file + "　·　L" + start + "–" + end, start)}
   ${paras(after)}
   <label class="chunk-check"><input type="checkbox">已写完这段　·　${j + 1} / ${g.chunks.length}</label>
  </section>`,
    )
    .join("");
  return `<div class="counter">${groupTitle(8, n)}　/　第 ${pad(n)} 步，共 ${workshopFiles.length} 步</div>
  <h2>${esc(window.stepTitles[i])}</h2>
  ${instructions(intro)}
  ${guideMenu(false)}
  <section id="design">
  ${
    n === 1
      ? `<div class="setup"><strong>从空目录开始 · Node.js 24.2+</strong>
    <p>在终端运行 <code>node -v</code>，确认版本。在一个还没有 mini-harness 文件夹的位置，用 Bash 执行下面三行。也可以直接下载本步起步包。</p>
    ${instructions(window.handouts[8].match(/\u0060\u0060\u0060sh\nmkdir mini-harness[\s\S]+?\u0060\u0060\u0060/)[0])}
    <details><summary>第一次用 Node.js？检查目录和项目配置</summary>${paras(g.setup)}</details></div>`
      : ""
  }
  <h3>先看这一步解决什么问题</h3>${paras(g.problem)}
  <h3>为什么这样设计</h3>${paras(g.design)}
  ${
    g.imports.length
      ? `<details class="import-map"><summary>追踪导入 · 这一步用到了哪些旧文件？</summary>
    <p>${n === 23 ? "第 23 步没有直接导入 loop。先选第 08 步的 stream，再沿它的导入找第 03 步，看看循环藏在哪里。" : "从导入项选一个名字，沿着文件找到定义。点击路径中任意一步可以折返。"}</p>
    <div class="import-view"></div>
    <small>路径按源码中的 import 连接。类型会在运行前擦除，函数的调用次序要结合实际执行分支判断。</small>
  </details>`
      : ""
  }
  </section>
  <div id="bench"></div>
  <section id="coding">
  <div class="section-label">跟着写 · ${g.chunks.length} 个片段</div>
  <h3>新建 <code>${esc(file)}</code></h3>
  <p>把下面的片段依次追加到同一个文件，保留缩进。有些函数跨越多段，拼完再运行。每一段都能单独复制，勾选后本机浏览器会记住进度。</p>
  <div class="starter"><div><strong>${n === 1 ? "也可以用起步包" : "从本步开始练习"}</strong><p>${n === 1 ? "含 package.json、空白源文件和本步验收脚本。" : "含前 " + (n - 1) + " 步代码、本步空白文件和验收脚本。"}请解压到新目录，以免覆盖自己的练习。</p></div>
   <a class="btn" download="start-${pad(n)}.zip" href="${window.starters[i]}">${icon("download", 15)}第 ${pad(n)} 步起步包</a></div>
   <select class="piece-select" aria-label="跳到指定代码片段"><option value="">跳到指定片段</option>${g.chunks.map(({ title, start }, j) => `<option value="${j}">${pad(j + 1)} · ${esc(title)} · L${start}</option>`).join("")}</select>
  ${pieces}
  ${viewFile(file, "完整源码")}
  </section>
  <section id="inspect">
   <div class="section-label">独立验收 · ${pad(n)}</div>
   <h3>先运行自己写的程序</h3>
   <p>在当前项目目录执行下面的命令。先看本次实际结果，再展开记录对照。课件中的输出是在 Node.js 中运行配套示例得到的。</p>
   ${command("node " + file)}
   ${transcript(n)}
   <h3>再用断言检查边界</h3>
   <p>起步包和完整项目已包含 <code>${check}</code>。手工搭建时，把下面的文件下载到同一目录，也可以从头键入。它只用到当前和前面几步的代码。</p>
   <button class="btn small-file" id="probe-download">${icon("download", 15)}下载 ${check}</button>
   <details class="probe"><summary>展开验收脚本</summary>${codeBox(g.probe, check)}</details>
   ${command("node " + check)}
   <div class="expected"><small>正确实现的输出</small><pre tabindex="0">${esc(g.output)}</pre></div>
   ${paras(g.verify)}
   <details class="reflect"><summary>变式 · ${prose(g.challenge[0])}</summary><p>${prose(g.challenge[1])}</p></details>
   ${tests}
  </section>
  <details id="more" class="walk"><summary>${n === 6 ? "可选联网实验、基础循环验收和排错" : "继续练习 · 命令对照与故障排查"}</summary>
  ${instructions(blocks.join("\n\n"))}
  </details>`;
}
function demoModal() {
  modal(
    "运行基础循环 · Mini Harness",
    `<p>每次运行都会创建一份新笔记。先观察默认拒绝的结果。勾选允许写入后运行，再把请求上限改成 2 次。看看有没有最终回答，摘要又是什么状态。</p>
 <div class="demo-inputs">
  <label><input type="checkbox" id="approve"> 允许写入</label>
  <label>请求上限 <select id="limit">${[1, 2, 3, 6].map((i) => `<option ${i === 6 ? "selected" : ""}>${i}</option>`).join("")}</select></label>
  <button class="btn primary" id="run">${icon("play", 14)}运行</button>
 </div><div id="stream" role="log"></div>
 <small>使用实战第 1–5 步的离线模型与工具。结果只保留在内存中。</small>`,
  );
  const run = $("#run");
  run.onclick = async () => {
    const approved = $("#approve").checked,
      maxSteps = Number($("#limit").value);
    const stream = $("#stream");
    run.disabled = true;
    const { events, error } = await window.runMiniDemo({ approved, maxSteps });
    const names = {
      call: "调用",
      result: "回执",
      approval: "审批",
      answer: "回答",
      state: "状态",
    };
    stream.innerHTML =
      events
        .map(({ step, event, data }, i) => {
          const value =
            event === "call"
              ? data.id + " · " + data.name + " " + data.args
              : event === "approval"
                ? (data.approved ? "允许" : "拒绝") + " · " + data.preview
                : event === "state"
                  ? "summary = " + JSON.stringify(data.summary)
                  : data.text;
          return `<div class="log ${event}" style="animation-delay:${i * 0.13}s"><b>${step} · ${names[event]}</b><span>${esc(value)}</span></div>`;
        })
        .join("") + (error ? `<p class="err">${esc(error)}</p>` : "");
    run.disabled = false;
  };
  run.click();
}

function workshop(id, n) {
  const rust = id === 7;
  const labels = rust ? window.sourceTour.map((t) => t.title) : workshopTitles;
  const num = labels.length,
    name = rust ? "站" : "步";
  const intro = rust
    ? "每站对读两处 Rust 源码。切换条件逐行推演，查看同一个请求如何走向不同的结果。"
    : "从零搭建一个能读写项目笔记的 Agent。每一步都可以改参数看执行过程、逐段跟写，再用独立脚本验收。";
  const groups = catalogGroups[id];
  function rows(first, last, options = false) {
    return labels
      .slice(first - 1, last)
      .map((title, i) => {
        const k = first + i;
        return options
          ? `<option value="${k}" ${k === n ? "selected" : ""}>${pad(k)} · ${esc(title)}</option>`
          : `<a href="#${id}/${k}" class="${k === n ? "on" : ""}" ${k === n ? 'aria-current="step"' : ""}><b>${pad(k)}</b>${esc(title)}</a>`;
      })
      .join("");
  }
  main.innerHTML = `<section class="hero brief"><div class="wrap">${kicker(id)}
  <h1>${names[id]}</h1><p>${intro}</p>
  ${
    rust
      ? '<div class="revision">codex-rs　/　cfbdbdcc4a　·　点击文件名查看对应版本</div>'
      : `<div class="actions"><button id="try" class="btn primary">${icon("play", 16)}运行基础循环</button>
   <button class="btn" id="recorded">${icon("replay", 16)}回放组合验收</button>
   <a class="btn" id="zip" download="mini-harness.zip" href="${window.miniZip}">${icon("download", 16)}下载完整项目</a></div>`
  }
 </div></section>
 <div class="wrap study">
 <aside><h3>${rust ? "走读路线" : "搭建步骤"} <span>${pad(n)} / ${num}</span></h3><nav>${groups.map(([a, b, title]) => `<details ${a <= n && n <= b ? "open" : ""}><summary>${esc(title)}<span>${pad(a)}${a === b ? "" : "–" + pad(b)}</span></summary>${rows(a, b)}</details>`).join("")}</nav></aside>
 <select id="choose" aria-label="跳转步骤">${groups.map(([a, b, title]) => `<optgroup label="${esc(title)}">${rows(a, b, true)}</optgroup>`).join("")}</select>
 <article>${rust ? station(n) : practice(n)}
 ${rust ? explore(8, buildAt[n], "动手实战") : explore(7, observeAt[n], "对照源码")}
 <div class="pager"><a class="btn" href="#${n === 1 ? id - 1 : id + "/" + (n - 1)}">${icon("left", 16)}上一${n === 1 ? "课" : name}</a>
 ${n === num ? "" : `<a class="btn primary" href="#${id}/${n + 1}">下一${name}${icon("right", 16)}</a>`}</div>
 ${footer(id)}</article>
 </div>`;
  if (n !== num) $("footer").hidden = true;
  const rail = $(".study aside");
  const active = $("a.on", rail);
  if (active.offsetTop > rail.clientHeight - 50)
    rail.scrollTop = active.offsetTop - rail.clientHeight / 2;
  $("#choose").onchange = (e) => (location.hash = id + "/" + e.target.value);
  $$(".copy").forEach(
    (btn) =>
      (btn.onclick = () =>
        copy($("pre", btn.closest(".code,.cmd")).textContent)),
  );
  attachGuide(rust, n);
  if (!rust) {
    $("#try").onclick = demoModal;
    $("#recorded").onclick = playback;
    const list = $$(".run-select button");
    list.forEach(
      (el, i) =>
        (el.onclick = () => {
          list.forEach((b) => b.setAttribute("aria-pressed", b === el));
          $(".console-content pre").textContent =
            window.nodeExamples[n - 1][i].output;
        }),
    );
  }
}
