// All drawings use one coordinate system. Each frame also has a text equivalent.
const scenes = (() => {
  const dark = "#103c33",
    green = "#008463",
    violet = "#6850bb",
    orange = "#aa5315";
  const label = (x, y, t, size = 16, c = dark, weight = 600) =>
    `<text x="${x}" y="${y}" font-size="${size}" text-anchor="middle" fill="${c}" font-weight="${weight}">${t}</text>`;
  const grp = (x, y, svg, cls = "") =>
    `<g transform="translate(${x} ${y})"><g class="${cls}">${svg}</g></g>`;
  const path = (d, stroke = dark, w = 2, fill = "none", extra = "") =>
    `<path d="${d}" stroke="${stroke}" stroke-width="${w}" fill="${fill}" stroke-linecap="round" stroke-linejoin="round" ${extra}/>`;
  const rect = (x, y, w, h, r = 10, fill = "#fff", stroke = "none", sw = 1.5) =>
    `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}"/>`;
  const circle = (x, y, r, color) =>
    `<circle cx="${x}" cy="${y}" r="${r}" fill="${color}"/>`;
  const grad = (id, a, b, c = b) =>
    `<linearGradient id="${id}" x1="0%" y1="0%" x2="80%" y2="100%"><stop stop-color="${a}"/><stop offset=".58" stop-color="${b}"/><stop offset="1" stop-color="${c}"/></linearGradient>`;
  const defs = `<defs>
  ${grad("jade", "#6aefba", "#1ac691", "#069d78")}${grad("emerald", "#088363", "#045144", "#003e36")}
  ${grad("ice", "#fff", "#cdffe7", "#8defc6")}${grad("purple", "#c2afff", "#9776f8", "#7957da")}${grad("gold", "#ffe195", "#ffb458", "#fc983f")}
  <filter id="shade" x="-60%" y="-70%" width="220%" height="260%"><feDropShadow dx="0" dy="9" stdDeviation="7" flood-color="#255643" flood-opacity=".15"/></filter>
  <marker id="arrow" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M1 1 9 5 1 9" fill="none" stroke="#3b8b73" stroke-width="1.7" stroke-linejoin="round"/></marker></defs>`;
  function wire(d, active = false, color = green) {
    return (
      path(
        d,
        active ? color : "#53937f",
        active ? 2.8 : 2,
        "none",
        'stroke-dasharray="5 6" marker-end="url(#arrow)"',
      ) +
      (active
        ? `<circle r="6" stroke="#fff" stroke-width="2" fill="${color}"><animateMotion dur="1.55s" repeatCount="indefinite" path="${d}"/></circle>`
        : "")
    );
  }
  const spark = (x, y, r, c) =>
    grp(
      x,
      y,
      `<g transform="scale(${r / 10})">${path("M0 -11Q1 -1 10 0Q1 1 0 11Q-1 1 -10 0Q-1 -1 0 -11", c, 1.6, c)}</g>`,
    );
  // Isometric tiles, rounded separately on each visible face.
  function slab(y, w, h, t, top, left, right, edge) {
    const a = w - 7,
      b = h - 3;
    return grp(
      0,
      y,
      path(
        `M-${w} 0v${t}q0 4 7 7L-8 ${h + t}q8 4 16 0L${a} ${t + 7}q7 -3 7 -7V0Z`,
        edge,
        1.8,
        left,
      ) +
        path(
          `M0 0V${h + t + 2}Q4 ${h + t + 2} 8 ${h + t}L${a} ${t + 7}Q${w} ${t + 4} ${w} ${t}V0`,
          "none",
          0,
          right,
        ) +
        path(
          `M-${a} -6L-9 -${b}Q0 -${h + 1} 9 -${b}L${a} -6Q${w + 6} 0 ${a} 7L9 ${h}Q0 ${h + 4} -9 ${h}L-${a} 7Q-${w + 6} 0 -${a} -6Z`,
          edge,
          1.9,
          top,
        ) +
        path(
          `M-${a} 6L-9 ${h - 1}Q0 ${h + 3} 9 ${h - 1}L${a} 6`,
          "#ffffff8a",
          1.65,
        ),
    );
  }
  function engine() {
    const line = "#044e41";
    const lights = [0, 1, 2]
      .map((i) => circle(47 + i * 9, 70 - i * 4.3, 2.4, "#6bffc8"))
      .join("");
    const logo = path(
      "M0 -21 36 -3 0 15 -36 -3Z M-36 7 0 25 36 7",
      "#fff",
      5.6,
    );
    return (
      slab(31, 88, 45, 15, "url(#emerald)", "#00624f", "#004237", line) +
      lights +
      slab(9, 88, 45, 13, "url(#ice)", "#86eac1", "#4bc298", line) +
      path("M-62 48l20 10", line, 2.5) +
      slab(-16, 88, 45, 14, "url(#jade)", "#06a576", "#007960", line) +
      grp(0, -16, logo) +
      path("M-68 -14l42 -21", "#ccffe3", 2.4) +
      [0, 1, 2, 3]
        .map((i) => path(`M${28 + i * 7} ${22 - i * 3.5}v5`, line, 2))
        .join("")
    );
  }
  function chip() {
    const pins = [0, 1, 2, 3, 4, 5]
      .map((i) =>
        grp(
          10 + i * 9,
          36 - i * 4.7,
          path("M0 0l16 8v6l6 3", "#473475", 6) +
            path("M0 -1l16 8v6l6 3", "#e1d7ff", 2.6),
        ),
      )
      .join("");
    const row = `${pins}<g transform="scale(-1 1)">${pins}</g>`;
    return (
      `<g transform="translate(0 13) scale(1 -1)">${row}</g>` +
      slab(4, 72, 39, 15, "#cfbfff", "#9070e3", "#6d51b5", "#433272") +
      row +
      slab(-8, 59, 32, 9, "url(#purple)", "#714fc3", "#53399b", "#433272") +
      spark(-6, -8, 18, "white") +
      spark(15, -18, 7, "#fff") +
      spark(13, 0, 5, "white") +
      circle(-50, 8, 2.6, "#433272")
    );
  }
  function toolbox() {
    const ink = "#743a13";
    return (
      path("M-69 -17L17 -51 70 -26 68 31 16 59 -65 20Z", ink, 2, "#fa8935") +
      path("M16 59 68 31 70 -26 16 0Z", ink, 2, "#e5691f") +
      path(
        "M-69 -15V-24Q-69 -30 -62 -33L-21 -52Q-15 -55 -8 -52L64 -20Q73 -16 73 -8V1L18 29 -71 -11Z",
        ink,
        2,
        "#ffb254",
      ) +
      path(
        "M-68 -27Q-66 -32 -59 -34L-19 -53Q-14 -55 -8 -52L65 -20Q73 -17 65 -13L21 8Q17 11 10 8Z",
        ink,
        2,
        "url(#gold)",
      ) +
      path("M17 10V29L73 1V-11L69 -16Z", ink, 1.8, "#ef8228") +
      path("M-61 -25L11 8", "#ffeda0", 2.4) +
      path(
        "M-25 -27v-16q0 -10 10 -6l30 14q6 3 6 10v14l8 -4v-14q0 -9 -8 -13L-11 -57q-15 -6 -22 6v21Z",
        "#492a19",
        2,
        "#674230",
      ) +
      path(
        "M-33 -31v-14q0 -11 10 -6l32 15q12 5 12 14v11l-7 -3v-10q0 -4 -4 -6l-35 -16v19Z",
        "#492a19",
        1.6,
        "#382f32",
      ) +
      path(
        "M-54 -12l12 5v17l-12 -5ZM-9 8l12 5v17l-12 -5Z",
        ink,
        1.8,
        "#fff5cf",
      ) +
      path("M-51 -6l6 3M-6 14l6 3", ink, 2) +
      path("M31 29l24 -12M31 36l24 -12", ink, 2.2) +
      path("M-32 7l7 9 -7 3M-21 22l8 4", "#fff4d9", 3.4)
    );
  }
  const devices = [chip, engine, toolbox];
  function overview(s) {
    const active = [1, 0, 0, 2, 1, 0][s];
    const current = [
      "收到任务",
      "接收上下文",
      "请求读取",
      "读取笔记",
      "回填结果",
      "回答用户",
    ][s];
    const nodes = [
      [92, 163, "模型", "推理与决策"],
      [330, 102, "Harness", "编排与控制"],
      [568, 157, "工具", "执行与反馈"],
    ];
    const wires = [
      "M236 101Q202 107 164 133",
      "M177 156Q219 127 244 127",
      "M420 102Q463 111 499 133",
      "M489 158Q458 135 421 129",
    ];
    return (
      wires
        .map((d, i) =>
          wire(
            d,
            i === s - 1 ||
              s === 0 ||
              (s === 4 && i === 0) ||
              (s === 5 && i === 1),
          ),
        )
        .join("") +
      nodes
        .map(([x, y, name, job], i) =>
          grp(
            x,
            y,
            (i === active
              ? `<ellipse class="pulsar" cy="${i === 1 ? 66 : 42}" rx="94" ry="27" fill="#34ce8b" opacity=".21"/>`
              : "") +
              `<g filter="url(#shade)"><g class="hovering d${i}">${devices[i]()}</g></g>` +
              label(0, i === 1 ? 123 : 100, name, 23) +
              label(
                0,
                i === 1 ? 148 : 125,
                i === active && s ? current : job,
                16,
                i === active && s ? green : "#41645a",
                i === active && s ? 700 : 500,
              ),
          ),
        )
        .join("") +
      (s
        ? grp(
            s === 3 || s === 4 ? 554 : 106,
            34,
            rect(-97, -21, 194, 40, 12, "white", "#83bca8") +
              label(
                0,
                5,
                [
                  "",
                  "问题 + 工具说明",
                  "请求 / NOTES.md",
                  "读取 / NOTES.md",
                  "周五发布，先跑回归",
                  "答复 / 周五发布",
                ][s],
                17,
                green,
              ),
            "pop",
          )
        : "") +
      spark(80, 69, 9, violet) +
      spark(154, 81, 5, "#9876e7") +
      spark(567, 69, 9, "#ef8630") +
      spark(603, 76, 5, "#ffa647") +
      path(
        "M210 200h10m-5 -5v10 M445 196h10m-5 -5v10 M433 37h8m-4 -4v8 M226 45h8m-4 -4v8",
        "#65b9a0",
        2,
      )
    );
  }
  function box(x, y, w, title, desc, active = false, color = green) {
    const bg = active ? color : "#fff";
    return grp(
      x,
      y,
      rect(-w / 2, -30, w, 67, 14, "#1546331c") +
        rect(-w / 2, -34, w, 66, 14, bg, active ? color : "#89b5a7") +
        label(0, -5, title, 19, active ? "#fff" : dark, 680) +
        label(0, 19, desc, 15, active ? "#fff" : "#4b675e", 500),
      active ? "pop" : "",
    );
  }
  const smallDevice = (i, x, y, scale) =>
    grp(
      x,
      y,
      `<g transform="scale(${scale})" filter="url(#shade)">${devices[i]()}</g>`,
    );
  function loop(s) {
    const turns = [
      "进入任务",
      "提出动作",
      "返回观察",
      "重新采样",
      "给出答案",
      "本轮完成",
    ];
    const wires = [
      "M422 51Q558 49 558 106",
      "M558 189Q558 247 423 247",
      "M237 247Q102 247 102 189",
      "M102 105Q102 51 237 51",
    ];
    return (
      wires.map((d, i) => wire(d, i === s)).join("") +
      box(
        330,
        51,
        166,
        "请求模型",
        s < 3 ? "第 1 次" : "第 2 次",
        [0, 3].includes(s),
      ) +
      box(
        558,
        147,
        170,
        "模型输出",
        s === 0
          ? "等待响应"
          : s < 3
            ? "请求读文件"
            : s === 3
              ? "准备回答"
              : "收到答案",
        [1, 4].includes(s),
        violet,
      ) +
      box(
        330,
        248,
        166,
        "执行工具",
        s === 0 ? "等待调用" : "调用 A",
        s === 2,
        orange,
      ) +
      box(
        102,
        147,
        170,
        "更新历史",
        s < 2 ? "等待读取" : "调用 A + 结果",
        s === 3,
      ) +
      label(330, 140, "TURN  01", 16, green) +
      label(330, 170, turns[s], 22) +
      (s >= 4 ? wire("M463 146H407", true) : "")
    );
  }
  function budget(s) {
    const items = [
      ["指令和工具", s > 0 ? 22 : 0, "#008463"],
      ["历史", s < 2 ? 0 : s >= 4 ? 12 : 38, "#7a5cbe"],
      ["问题", s > 1 ? 10 : 0, "#357bd0"],
      ["读取记录", s > 2 ? 42 : 0, "#ec863a"],
    ];
    let x = 60,
      total = items.reduce((a, v) => a + v[1], 0);
    return (
      rect(24, 40, 612, 215, 20, "#ffffffca", "#9ec6b6") +
      label(136, 87, "上下文窗口", 22) +
      label(
        530,
        88,
        total + " / 100",
        24,
        total > 100 ? "#bf4421" : green,
        700,
      ) +
      rect(60, 121, 480, 50, 6, "#e9f4ef") +
      items
        .map(([name, n, color], i) => {
          const width = n * 4.8,
            start = x;
          x += width;
          return (
            (n
              ? grp(
                  start,
                  121,
                  rect(0, 0, width - 2, 50, 5, color) +
                    label(width / 2, 32, n, 20, "#fff"),
                  "grow",
                )
              : "") +
            circle(73 + i * 135, 214, 6, color) +
            label(137 + i * 135, 221, name, 17)
          );
        })
        .join("") +
      path("M540 109V187", dark, 2, "none", 'stroke-dasharray="3 4"') +
      (total > 100 ? label(568, 151, "+12", 17, "#572708") : "") +
      (s >= 4
        ? label(330, 292, "旧历史缩短了 26 格，窗口还剩 14 格。", 18, green)
        : "")
    );
  }
  function tools(s) {
    return (
      [0, 1]
        .map((i) => {
          const y = 62 + i * 154;
          return (
            wire(`M176 ${y}H234`, s < 2) +
            wire(`M419 ${y}H477`, s === 4) +
            (s === 3
              ? grp(
                  245,
                  y + 42,
                  rect(0, 0, 167, 6, 3, "#a9d8c6") +
                    `<g class="grow" style="animation-duration:${i ? 0.3 : 3}s">${rect(0, 0, 167, 6, 3, green)}</g>`,
                )
              : "") +
            box(
              89,
              y,
              170,
              i ? "查询 B" : "查询 A",
              i ? "发布清单" : "NOTES.md",
              s === 0,
              violet,
            ) +
            box(
              328,
              y,
              178,
              ["等待解析", "解析参数", "命令处理器", "并行执行", "已完成"][s],
              [
                "原始调用",
                "exec_command",
                "查注册表",
                i ? "20 ms" : "200 ms",
                i ? "B · 先完成" : "A · 后完成",
              ][s],
              s > 0 && s < 4,
            ) +
            box(
              571,
              y,
              166,
              s === 4 ? (i ? "回归待执行" : "周五发布") : "等待结果",
              i ? "call_id = B" : "call_id = A",
              s === 4,
              orange,
            )
          );
        })
        .join("") +
      path("M328 118V170", "#6da897", 1.5, "none", 'stroke-dasharray="4 6"') +
      label(
        329,
        288,
        [
          "同名工具，两份请求",
          "名称确定工具，参数确定目标",
          "注册表提供实现与并行能力",
          "两项查询共享调度位置",
          "按 A、B 顺序收集，分别核对编号",
        ][s],
        18,
      )
    );
  }
  function permission(s) {
    return (
      box(98, 85, 170, "写入摘要", "SUMMARY.md", s === 0, violet) +
      wire("M192 85H233", s === 0) +
      box(
        330,
        85,
        178,
        "审批",
        s < 2 ? "等待确认" : "已同意",
        s === 1 || s === 2,
      ) +
      wire("M428 85H469", s === 2) +
      box(
        565,
        85,
        171,
        "沙箱",
        s >= 3 ? "只读，已拦截" : "检查写权限",
        s === 3,
        orange,
      ) +
      wire("M330 131V187") +
      label(300, 165, "拒绝", 15, orange) +
      box(330, 231, 178, "停止调用", "未写入") +
      wire("M565 131V187", s >= 3) +
      box(565, 231, 171, "额外权限", "需重新判断", s === 4) +
      smallDevice(2, 97, 223, 0.86) +
      label(450, 68, "同意", 15, green)
    );
  }
  function recovery(s) {
    const rows = [
      ["用户界面", "返回增量", "显示写入", "本轮中断", "重开会话", "核验文件"],
      ["会话记录", "任务开始", "记录结果", "记录中断", "加载历史", "继续任务"],
      ["磁盘状态", "暂未写入", "已写摘要", "摘要保留", "摘要保留", "再次读取"],
    ];
    return (
      rows
        .map(([title, ...states], i) => {
          const y = 64 + i * 84,
            col = [violet, green, orange][i];
          return (
            label(69, y + 6, title, 20) +
            path(`M133 ${y}H438`, "#8db9aa", 2) +
            grp(146, y, rect(0, -2, s * 70, 4, 2, col), "grow") +
            states
              .map((step, j) =>
                circle(
                  146 + j * 70,
                  y,
                  j === s ? 11 : 6,
                  j <= s ? col : "#a8c9be",
                ),
              )
              .join("") +
            box(
              549,
              y,
              187,
              states[s],
              ["事件流", "rollout", "SUMMARY.md"][i],
              (s === 0 && i === 0) ||
                (s === 3 && i === 1) ||
                s === 1 ||
                s === 2 ||
                (s === 4 && i === 2),
              col,
            )
          );
        })
        .join("") +
      (s === 0
        ? grp(
            148,
            42,
            ["周五", "发布", "，先跑回归"]
              .map(
                (chunk, i) =>
                  `<g style="animation-delay:${i * 0.72}s" class="chunk">${label([20, 60, 130][i], 0, chunk, 19, violet)}</g>`,
              )
              .join(""),
          )
        : "") +
      path("M286 52V272", "#b95433", 2, "none", 'stroke-dasharray="4 6"') +
      label(286, 294, "发出取消信号", 16, "#a13f22")
    );
  }
  return (id, s) =>
    `<svg viewBox="0 0 660 314" aria-hidden="true" class="scene">${defs}${[null, overview, loop, budget, tools, permission, recovery][id](s)}</svg>`;
})();
