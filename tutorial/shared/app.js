const $ = (s, root = document) => root.querySelector(s);
const $$ = (s, root = document) => Array.from(root.querySelectorAll(s));
const pad = (n) => String(n).padStart(2, "0");
const gitUrl =
  "https://github.com/HoShum/codex/blob/cfbdbdcc4a6308425c91e70d30fca332f1bdd530/";
const icons = {
  book: '<path d="M12 6C9 4 5 4 2 5v14c3-1 7-1 10 1 3-2 7-2 10-1V5c-3-1-7-1-10 1v14"/>',
  list: '<path d="M9 6h12M9 12h12M9 18h12M3 6h1M3 12h1M3 18h1"/>',
  play: '<path fill="currentColor" stroke="none" d="M6 4Q6 2 8 3L21 11Q22.5 12 21 13L8 21Q6 22 6 20Z"/>',
  pause: '<path d="M8 5v14M16 5v14" stroke-width="4"/>',
  left: '<path d="m14 6-6 6 6 6"/>',
  right: '<path d="m10 6 6 6-6 6"/>',
  close: '<path d="M5 5 19 19 M5 19 19 5"/>',
  go: '<path d="M4 12h16m-7-7 7 7-7 7"/>',
  check: '<path d="m4 13 5 5L20 6"/>',
  topRight: '<path d="M6 18 18 6H7m11 0v11"/>',
  replay: '<path d="M3 10a9 9 0 1 1 1 7M3 4v6h6"/>',
  copy: '<rect x="8" y="8" width="12" height="13" rx="2"/><path d="M15 5V3H3v12h2"/>',
  download: '<path d="M12 2v13m-5-5 5 5 5-5M4 15v6h16v-6"/>',
  search: '<circle cx="10" cy="10" r="7"/><path d="m15 15 6 6"/>',
  code: '<path d="m7 7-5 5 5 5m10-10 5 5-5 5M14 4l-4 16"/>',
};
const icon = (name, size = 19) =>
  `<svg viewBox="0 0 24 24" width="${size}" height="${size}" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round" stroke-linecap="round" fill="none" aria-hidden="true">${icons[name]}</svg>`;
const esc = (s) =>
  s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
const prose = (s) =>
  esc(s)
    .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
    .replace(/\u0060([^\u0060]+)\u0060/g, "<code>$1</code>");
const titleLines = [
  "",
  "Codex Harness<br>是怎么工作的？",
  "一次提问，为什么要<br>调用多次模型？",
  "模型能看到<br>哪些上下文？",
  "工具是怎么<br>执行的？",
  "批准后，为什么<br>还会被拦住？",
  "中断以后，<br>怎样接着做？",
];
const area = (id) => (id < 7 ? "核心原理" : id === 7 ? "源码走读" : "动手实战");
const names = [
  "",
  "认识 Harness",
  "Agent 循环",
  "上下文管理",
  "工具调用与并行",
  "审批与沙箱",
  "事件与恢复",
  "拆解 Codex 的工作机制",
  "用 TypeScript 搭建 Mini Harness",
];
const dialog = $("#dialog"),
  main = $("#main");
let chapter, sub, timer, step, markers, toastTimer;
let completed = new Set();
try {
  completed = new Set(
    JSON.parse(localStorage.getItem("codex-harness-progress") || "[]"),
  );
} catch {}
function progress() {
  try {
    localStorage.setItem(
      "codex-harness-progress",
      JSON.stringify([...completed]),
    );
  } catch {}
  const b = $("#done");
  if (b) {
    b.innerHTML =
      icon("check") + (completed.has(chapter) ? "已学完本课" : "标记为学完");
    b.setAttribute("aria-pressed", completed.has(chapter));
  }
}
function toast(t) {
  clearTimeout(toastTimer);
  $("#toast").textContent = t;
  toastTimer = setTimeout(() => ($("#toast").textContent = ""), 2400);
}
async function copy(value) {
  try {
    await navigator.clipboard.writeText(value);
    toast("已复制");
  } catch {
    const tmp = document.createElement("textarea");
    tmp.value = value;
    (dialog.open ? dialog : document.body).append(tmp);
    tmp.select();
    toast(document.execCommand("copy") ? "已复制" : "请选中内容后手动复制");
    tmp.remove();
  }
}
function modal(title, html) {
  stop();
  $(".dialog-head strong").textContent = title;
  dialog.setAttribute("aria-label", title);
  $(".dialog-body").innerHTML = html;
  dialog.showModal();
  $(".dialog-body").scrollTop = 0;
}
$("#menu").innerHTML = icon("list", 20) + "课程目录";
$("#notes").innerHTML = icon("book", 18) + "<span>讲义</span>";
$(".dialog-head button").innerHTML = icon("close");
$(".dialog-head button").onclick = () => dialog.close();
dialog.onkeydown = (e) => {
  if (e.key === "Escape") dialog.close();
};
dialog.onclick = (e) => {
  if (e.target === dialog) dialog.close();
};
$("#notes").onclick = () => {
  const md = window.handouts[chapter];
  modal(
    "第 " + pad(chapter) + " 课 · Markdown 讲义",
    `<div class="md-actions"><button class="btn" id="copy-md">${icon("copy", 16)}复制</button><a class="btn primary" download="harness-${pad(chapter)}.md" href="data:text/markdown;charset=utf-8,${encodeURIComponent(md)}">${icon("download", 16)}下载讲义</a></div><pre class="md">${esc(md)}</pre>`,
  );
  $("#copy-md").onclick = () => copy(md);
};
$("#menu").onclick = () => {
  modal(
    `课程目录 · 已完成 ${completed.size} / 8`,
    `<label class="find">${icon("search")}<input type="search" placeholder="搜索课名、概念或源码符号" aria-label="搜索课程"></label><div id="results"></div>`,
  );
  const input = $(".find input");
  function search() {
    const q = input.value.trim().toLowerCase();
    const match = (str) => str.toLowerCase().includes(q);
    const hits = [];
    function add(i, part, heading, desc) {
      const active =
        i === chapter &&
        (!part ||
          Number(part) === sub ||
          location.hash === "#" + i + "/" + part);
      hits.push(
        `<a href="#${i}${part ? "/" + part : ""}" class="match ${active ? "current" : ""}"><b>${pad(i)}${typeof part === "number" ? "." + pad(part) : ""}</b><div>${esc(heading)}<small>${esc(desc)}</small></div>${icon(!part && completed.has(i) ? "check" : "right")}</a>`,
      );
    }
    names.slice(1).forEach((name, index) => {
      const i = index + 1;
      if (!q || match(name + area(i))) {
        add(
          i,
          null,
          name,
          i === 7
            ? "源码走读 · 11 站主线与 16 个功能专题"
            : i === 8
              ? "动手实战 · 23 步搭建与组合验收"
              : "核心原理 · 10 节 · 3 段动画 · 3 个实验",
        );
        if (!q) return;
      }
      if (i < 7) {
        const lesson = window.lessons[i];
        const sections = lesson.sections;
        let n = sections.findIndex((s) => match(s.heading));
        if (n < 0) n = sections.findIndex((s) => match(JSON.stringify(s)));
        if (n >= 0)
          add(
            i,
            "part" + n,
            sections[n].heading,
            name + " · 第 " + (n + 1) + " 节",
          );
        else if (lesson.refs.some(([, symbol]) => match(symbol)))
          add(i, "part" + sections.length, name, "本课源码索引");
        window.activities[i].forEach((lab, k) => {
          if (match(lab.title))
            add(i, "lab" + (k + 1), lab.title, name + " · 动手实验");
        });
      } else if (i === 7) {
        window.sourceTour.forEach((t, j) => {
          if (match(JSON.stringify(t) + JSON.stringify(window.branches[j])))
            add(i, j + 1, t.title, "源码走读 · " + t.symbol);
        });
      } else
        workshopFiles.forEach((file, j) => {
          if (
            match(
              [
                file,
                workshopTitles[j],
                window.stepTitles[j],
                window.miniFiles[file],
                window.stepData[j],
                JSON.stringify(window.guides[j]),
                window.exercises[j].title,
              ].join(" "),
            )
          )
            add(i, j + 1, workshopTitles[j], "动手实战 · " + file);
        });
    });
    $("#results").innerHTML = hits.join("") || "<p>没有找到匹配的课程。</p>";
    $$("#results a").forEach(
      (a) =>
        (a.onclick = () => {
          dialog.close();
          if (a.hash === location.hash) route();
        }),
    );
  }
  input.oninput = search;
  input.focus();
  search();
};
const kicker = (id) =>
  `<div class="kicker">第 ${pad(id)} 课 <i></i> ${area(id)}${id <= 6 ? `<i></i><button data-activities class="kicker-resources">3 段动画 · 3 个实验 ${icon("right", 14)}</button>` : ""}</div>`;
const footer = (id) =>
  `<footer><button class="btn" id="done"></button>${id < 8 ? `<a href="#${id + 1}" class="next">下一课 · ${names[id + 1]}${icon("go")}</a>` : '<button id="all" class="next">查看全部课程' + icon("list") + "</button>"}</footer>`;
function gridTable([headers, ...rows]) {
  return `<div class="table-wrap"><table><thead><tr>${headers.map((h) => `<th scope="col">${prose(h)}</th>`).join("")}</tr></thead>
 <tbody>${rows.map((row) => `<tr>${row.map((c, j) => `<td><b aria-hidden="true">${prose(headers[j])}</b><span>${prose(String(c))}</span></td>`).join("")}</tr>`).join("")}</tbody></table></div>`;
}
function readingSection(section, id, index, traces) {
  const { paragraphs, table, trace, check } = section;
  const blocks = paragraphs.map((p) =>
    p.startsWith("### ")
      ? `<h3 class="minor">${prose(p.slice(4))}</h3>`
      : `<p>${prose(p)}</p>`,
  );
  if (table) blocks.push(gridTable(table));
  if (trace) {
    traces.push(trace);
    blocks.push(`<div id="trace${traces.length}" class="sequence"></div>`);
  }
  window.activities[id].forEach(({ after }, k) => {
    if (after === index + 1)
      blocks.push(`<div id="lab${k + 1}" class="lab-slot"></div>`);
  });
  if (check)
    blocks.push(
      `<details class="check"><summary>想一想 · ${prose(check[0])}</summary><p>${prose(check[1])}</p></details>`,
    );
  return [section.heading, blocks.join("")];
}
function activityMenu(id) {
  const activities = $$(".sequence,.lab-slot");
  const entries = activities.map((el) => {
    const isSeq = el.classList.contains("sequence");
    return `<a href="#${id}/${el.id}"><b>${isSeq ? "时序动画" : "动手实验"}</b><span>${$("h3", el).textContent}</span>${icon("right", 16)}</a>`;
  });
  modal(
    "本课动画与实验",
    `<div class="resource-list"><a href="#${id}"><b>开场动画</b><span>${names[id]}</span>${icon("right", 16)}</a>${entries.join("")}</div>`,
  );
  $$(".resource-list a").forEach(
    (a) =>
      (a.onclick = () => {
        dialog.close();
        if (a.hash === location.hash) route();
      }),
  );
}
function principle(id) {
  const lesson = window.lessons[id],
    quiz = lesson.quiz;
  const intro =
    id === 1
      ? "你问「下个里程碑是什么？」Codex 去读项目笔记。谁打开文件，又是谁把结果交给模型？"
      : lesson.intro;
  const traces = [];
  const blocks = lesson.sections.map((section, index) =>
    readingSection(section, id, index, traces),
  );
  blocks.push([
    "随堂测验",
    `<div class="quiz"><h3>${quiz.question}</h3>${quiz.options.map((o, i) => `<button><b>${"ABC"[i]}</b>${o}</button>`).join("")}<div role="status" id="feedback"></div></div>`,
  ]);
  main.innerHTML = `<section class="hero"><div class="wrap split">
  <div class="story">${kicker(id)}<h1>${titleLines[id]}</h1><p>${intro}</p>
   <div class="controls">
    <button class="btn primary" id="play"></button>
    <button class="round" id="prev" title="上一步（←）" aria-label="上一步">${icon("left")}</button>
    <button class="round" id="forward" title="下一步（→）" aria-label="下一步">${icon("right")}</button>
    <div class="track">${lesson.steps.map(([title], i) => `<button title="${i + 1} · ${title}" aria-label="第${i + 1}步 · ${title}"><i></i></button>`).join("")}</div>
   </div>
  </div>
  <div class="demo"><div id="graphic"></div><div class="cap" aria-live="polite"><b></b><div><strong></strong> <span></span></div></div></div>
  </div></section>
  <div class="wrap reading"><div class="compact-nav"><select aria-label="本课导航">${blocks.map(([heading], i) => `<option value="part${i}">${pad(i + 1)} · ${heading}</option>`).join("")}</select><button data-activities>${icon("play", 13)}动画与实验</button></div><article>
  ${blocks.map(([heading, body], i) => `<section id="part${i}"><h2>${heading}</h2>${body}</section>`).join("")}
  <details class="refs"><summary>本课源码索引</summary>
  ${lesson.refs
    .map(([p, s]) => {
      const line = window.sourceLines[p + "#" + s];
      return `<a target="_blank" rel="noopener" href="${gitUrl + p}#L${line}"><code>${s}</code> ${p.split("/").pop()} · L${line} ${icon("topRight", 15)}</a>`;
    })
    .join("")}</details>
  <div class="further"><h3>把本课带到项目里</h3>
  ${explore(7, [0, 12, 10, 18, 21, 16, 25][id], "对照源码")}
  ${explore(8, [0, 1, 8, 17, 19, 11, 10][id], "动手实战")}</div>
  ${id === 1 ? `<p class="credit">延伸阅读 · <a href="https://github.com/bojieli/ai-agent-book" target="_blank" rel="noopener">bojieli / ai-agent-book</a>。可对照书中关于上下文工程、工具和评估的章节，思考怎样检验一次回答的依据。</p>` : ""}${footer(id)}</article>
  <aside><div class="reader-top"><h3>本课导航</h3><span class="loc"></span></div><nav>${blocks.map(([heading], i) => `<a href="#${id}/part${i}"><b>${pad(i + 1)}</b>${heading}</a>`).join("")}</nav>
  <div class="syllabus"><button data-activities>${icon("play", 13)}3 段动画 · 3 个实验</button></div>
  <div class="jump">${id > 1 ? `<a href="#${id - 1}" title="${names[id - 1]}">${icon("left", 16)}上一课</a>` : ""}<a href="#${id + 1}">下一课${icon("right", 16)}</a></div></aside></div>`;
  traces.forEach((trace, i) => mountTimeline($("#trace" + (i + 1)), trace));
  window.activities[id].forEach((_, i) =>
    window.mountLab($("#lab" + (i + 1)), id, i),
  );
  $$("[data-activities]").forEach((b) => (b.onclick = () => activityMenu(id)));
  $(".compact-nav select").onchange = (e) =>
    (location.hash = id + "/" + e.target.value);
  $$(".quiz button").forEach(
    (b, i) =>
      (b.onclick = () => {
        $$(".quiz button").forEach((el) => (el.className = ""));
        const correct = i === quiz.correct;
        b.className = correct ? "ok" : "wrong";
        $("#feedback").textContent =
          (correct ? "回答正确。" : "再想一想。") + quiz.why;
      }),
  );
  markers = $$("article section");
  $$("aside nav a").forEach(
    (a) =>
      (a.onclick = () => {
        if (location.hash === a.hash) route();
      }),
  );
  $("#prev").onclick = () => frame(step - 1);
  $("#forward").onclick = () => frame(step + 1);
  $(".track")
    .querySelectorAll("button")
    .forEach((b, i) => (b.onclick = () => frame(i)));
  $("#play").onclick = () => {
    if (timer) {
      stop();
      const graphic = $(".scene");
      graphic?.pauseAnimations?.();
      graphic?.classList.add("paused");
    } else frame(step === lesson.steps.length - 1 ? 0 : step, true);
  };
  frame(0);
}
function stop() {
  runningTimeline?.();
  clearTimeout(timer);
  timer = null;
  if ($("#play")) {
    const end = step === window.lessons[chapter]?.steps.length - 1;
    $("#play").innerHTML =
      icon(end ? "replay" : "play", 17) + (end ? "重新播放" : "播放演示");
  }
}
function frame(i, play = false) {
  stop();
  const { steps } = window.lessons[chapter];
  step = Math.max(0, Math.min(i, steps.length - 1));
  const end = step === steps.length - 1;
  $("#graphic").innerHTML = scenes(chapter, step);
  $(".cap b").textContent = pad(step + 1) + " / " + pad(steps.length);
  $(".cap strong").textContent = steps[step][0];
  $(".cap span").textContent = steps[step][1];
  $("#prev").disabled = step === 0;
  $("#forward").disabled = end;
  $$(".track button").forEach((b, j) =>
    b.setAttribute("aria-pressed", step === j),
  );
  if (matchMedia("(prefers-reduced-motion: reduce)").matches)
    $(".scene")
      .querySelectorAll("animateMotion")
      .forEach((a) => a.parentNode.remove());
  if (play && !end) timer = setTimeout(() => frame(step + 1, true), 4300);
  if (timer) $("#play").innerHTML = icon("pause", 16) + "暂停演示";
  else stop();
}

function scrollProgress() {
  const top = window.scrollY;
  const end = document.documentElement.scrollHeight - window.innerHeight;
  $("#scroll").style.transform =
    "scaleX(" + Math.min(1, top / Math.max(1, end)) + ")";
  if (chapter >= 7) {
    const buttons = $$(".guide-menu button");
    const current =
      top >= end - 5
        ? buttons.length - 1
        : Math.max(
            0,
            buttons.findLastIndex(
              (btn) =>
                document
                  .getElementById(btn.dataset.jump)
                  .getBoundingClientRect().top <= 220,
            ),
          );
    buttons.forEach((btn, i) => btn.classList.toggle("active", i === current));
    return;
  }
  if (!markers) return;
  const n =
    top >= end - 5
      ? markers.length - 1
      : Math.max(
          0,
          markers.findLastIndex((el) => el.getBoundingClientRect().top <= 160),
        );
  const dropdown = $(".compact-nav select");
  if (dropdown !== document.activeElement) dropdown.value = "part" + n;
  if ($(".loc").textContent !== pad(n + 1) + " / " + pad(markers.length)) {
    $(".loc").textContent = pad(n + 1) + " / " + pad(markers.length);
    const nav = $(".reading aside nav");
    $$("aside nav a").forEach((a, i) => a.classList.toggle("on", i === n));
    const a = $("a.on", nav);
    if (nav.clientHeight) {
      const y = a.getBoundingClientRect().top - nav.getBoundingClientRect().top;
      if (y < 0 || y + a.offsetHeight > nav.clientHeight)
        nav.scrollTop += y - nav.clientHeight / 2;
    }
  }
}
function route() {
  const [, ch, n, anchor] =
    location.hash.match(/^#([1-8])(?:\/(?:(\d+)|((?:part|trace|lab)\d+)))?$/) ||
    [];
  const i = Number(ch) || 1;
  if (i === chapter && i <= 6 && (anchor || location.hash === "#" + i)) {
    stop();
    if (anchor) document.getElementById(anchor)?.scrollIntoView();
    else window.scrollTo(0, 0);
    return;
  }
  stop();
  markers = null;
  chapter = i;
  sub = Math.min(
    Math.max(1, Number(n) || 1),
    i === 7 ? window.sourceTour.length : i === 8 ? workshopFiles.length : 1,
  );
  if (dialog.open) dialog.close();
  $$("#tabs a").forEach((a, j) =>
    a.classList.toggle("on", j === Math.max(0, i - 6)),
  );
  document.title = names[i] + " · Codex Harness";
  if (i <= 6) principle(i);
  else workshop(i, sub);
  $("#done").onclick = () => {
    if (completed.has(chapter)) completed.delete(chapter);
    else completed.add(chapter);
    progress();
  };
  if ($("#all")) $("#all").onclick = () => $("#menu").click();
  progress();
  window.scrollTo(0, 0);
  if (anchor) document.getElementById(anchor)?.scrollIntoView();
  scrollProgress();
}
document.addEventListener("keydown", (e) => {
  if (
    dialog.open ||
    e.target.matches("input,textarea,select,[contenteditable]") ||
    e.altKey ||
    e.metaKey ||
    e.ctrlKey
  )
    return;
  if (e.key === "/") {
    e.preventDefault();
    $("#menu").click();
    return;
  }
  if (chapter <= 6 && $(".hero").getBoundingClientRect().bottom > 100) {
    if (e.key === "ArrowRight") frame(step + 1);
    if (e.key === "ArrowLeft") frame(step - 1);
  }
});
window.addEventListener("scroll", scrollProgress, { passive: true });
window.addEventListener("hashchange", route);
window.addEventListener("resize", scrollProgress);
document.addEventListener("visibilitychange", () => {
  if (document.hidden) stop();
});
route();
