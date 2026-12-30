// Show the exact terminal output of the five local CLI runs captured at build time.
function playback() {
  const examples = window.nodeExamples.at(-1);
  const names = ["默认拒绝", "正常写入", "首次断线", "同事先改", "主动回退"];
  const lessons = [
    "在分支上预演，只产生候选草稿。主线还没有写入权限。",
    "子任务核对时间与受众，使用的还是同一份项目笔记。",
    "模型请求读取 project。适配器只把读请求送到本地 MCP 服务。",
    "拿到 c1 的结果，下一次模型调用才有可用的日期证据。",
    "模型请求写入。此刻还没有成功回执，所以不能说文件已改好。",
    "本地策略只批准指定的原文、空目标和固定草稿。读权限无法推导出写权限。",
    "日志只存用户输入、两对调用和回执、最终回答。显示增量不会增加日志条数。",
    "后台进程检查摘要，主线可以同时通过旁问核对原始笔记。",
    "退出码 0 只说明长度和非空检查通过。还要确认现在的内容与草稿一致。",
    "程序已经核对写入回执、实际摘要和检查结果。它没有发出任何发布通知。",
  ];
  modal(
    "第 23 步 · 逐行回放发布任务",
    `
   <div class="replayer">
   <p>这是打包时保存的 Node.js 输出。先比较正常写入和首次断线，再找出同事修改了草稿后，哪一行开始不同。</p>
   <div class="run-select">${names.map((n, i) => `<button aria-pressed="${i === 1}">${n}</button>`).join("")}</div>
   <div class="replay-log"><code></code><div></div></div>
   <div class="replay-text" aria-live="polite"></div>
   <div class="replay-nav"><button class="btn prev-line">${icon("left", 16)}上一行</button>
   <span></span><button class="btn primary next-line">下一行${icon("right", 16)}</button></div>
   <a href="#8/23">前往组合验收的讲解与源码 ${icon("go", 15)}</a></div>`,
  );
  const card = $(".replayer"),
    select = $$(".run-select button", card),
    prev = $(".prev-line"),
    next = $(".next-line");
  let selected = 1,
    line = 0,
    rows = [];
  function show(index) {
    line = index;
    const last = rows.length - 1;
    let note = lessons[index];
    if (index === 5 && selected === 0)
      note =
        "没有打开本轮写入许可。模型虽然拿到了正确的时间，写入请求仍然会被拒绝。";
    if (index === 5 && selected === 3)
      note =
        "另一位作者已经留下了草稿，自动审批所需的空目标条件不再成立。此前读回的是项目笔记，不能证明摘要仍然为空。";
    if (index === 6 && selected === 2)
      note =
        "注意 4 和 6。第一次请求在返回决定之前失败了，传输多试一次，落入日志的完整项却没有增加。";
    if (index === last && selected === 0)
      note = "本轮的写入没有发生，也无需启动后台检查。空字符串就是实际摘要。";
    if (index === last && selected === 3)
      note =
        "即使要求回退，程序也没有还原同事写的内容。它只能撤销本次成功写入的草稿。";
    if (index === last && selected === 4)
      note =
        "从写入回执往下看，本轮确实写过摘要。之后按要求回到起始快照，最终结果才再次变空。";
    $(".replay-text").textContent = note;
    $(".replay-nav span").textContent =
      pad(index + 1) + " / " + pad(rows.length);
    prev.disabled = index === 0;
    next.innerHTML =
      index === last
        ? "回到开头" + icon("replay", 15)
        : "下一行" + icon("right", 15);
    const buttons = $$(".replay-log button", card);
    buttons.forEach((b, j) => b.setAttribute("aria-pressed", j === index));
    const el = buttons[line],
      box = el.parentElement;
    const y = el.offsetTop - box.scrollTop;
    if (y < 0 || y + el.offsetHeight > box.clientHeight)
      box.scrollTop = el.offsetTop - box.clientHeight / 2;
  }
  function openRun(i) {
    selected = i;
    select.forEach((b, j) => b.setAttribute("aria-pressed", j === i));
    const { command, output } = examples[i];
    $(".replay-log code").textContent = "$ " + command;
    rows = output.split("\n");
    const box = $(".replay-log div");
    box.innerHTML = rows
      .map(
        (r, k) => `<button><b>${pad(k + 1)}</b><span>${esc(r)}</span></button>`,
      )
      .join("");
    $$("button", box).forEach((b, j) => (b.onclick = () => show(j)));
    show(Math.min(line, rows.length - 1));
  }
  select.forEach((b, i) => (b.onclick = () => openRun(i)));
  prev.onclick = () => show(Math.max(line - 1, 0));
  next.onclick = () => show((line + 1) % rows.length);
  $("a", card).onclick = () => {
    dialog.close();
    if (location.hash === "#8/23") window.scrollTo(0, 0);
  };
  openRun(1);
}
