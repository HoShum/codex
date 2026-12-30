// A row is a message, not a unit of time. The four columns are independent participants.
let runningTimeline = null;
function mountTimeline(root, trace) {
  const { title, actors, frames } = trace;
  const cell = (selector) => root.querySelector(selector);
  const arrow = ([from, to]) => {
    const move = from === to ? "self" : from < to ? "outbound" : "inbound";
    const offset = 12.5 + Math.min(from, to) * 25;
    return `<span class="lanes"><i class="signal ${move}" style="left:${offset}%;width:${Math.abs(to - from) * 25}%"><em></em></i></span>`;
  };
  root.innerHTML = `<div class="sequence-title"><b>时序动画</b><h3>${esc(title)}</h3></div>
    <div class="sequence-board">
      <div class="sequence-head"><span>操作顺序</span><div>${actors.map((actor) => `<strong>${esc(actor)}</strong>`).join("")}</div></div>
      <div class="sequence-steps">${frames.map(([from, to, action], i) => `<button aria-label="${i + 1} · ${esc(actors[from])} → ${esc(actors[to])} · ${esc(action)}"><span><b>${pad(i + 1)}</b>${esc(action)}</span>${arrow([from, to])}</button>`).join("")}</div>
    </div>
    <div class="sequence-explain" aria-live="polite"><b></b><p></p></div>
    <div class="sequence-tools">
      <button class="btn primary autoplay"></button>
      <button class="round before" aria-label="上一步">${icon("left", 16)}</button>
      <button class="round after" aria-label="下一步">${icon("right", 16)}</button>
      <span class="position"></span>
      <select aria-label="每步停留时间"><option value="6000">6 秒 / 步</option><option value="3500">3.5 秒 / 步</option><option value="9000">9 秒 / 步</option></select>
    </div>`;
  const play = cell(".autoplay"),
    prev = cell(".before"),
    next = cell(".after"),
    duration = cell("select");
  const head = root.querySelectorAll(".sequence-head strong");
  const rows = root.querySelectorAll(".sequence-steps button");
  let current = 0,
    timer;
  function pause() {
    clearTimeout(timer);
    timer = null;
    if (runningTimeline === pause) runningTimeline = null;
    play.innerHTML =
      current === frames.length - 1
        ? icon("replay", 16) + "重播"
        : icon("play", 15) + "播放";
  }
  function show(i, auto = false) {
    current = Math.max(0, Math.min(frames.length - 1, i));
    pause();
    const [from, to, , state, explain] = frames[current];
    rows.forEach((row, j) => {
      row.classList.toggle("passed", j < current);
      row.setAttribute("aria-pressed", j === current);
    });
    head.forEach(
      (h, j) =>
        (h.className = j === to ? "receiver" : j === from ? "sender" : ""),
    );
    cell(".sequence-explain b").textContent = actors[to] + " · " + state;
    cell(".sequence-explain p").innerHTML = prose(explain);
    cell(".position").textContent =
      pad(current + 1) + " / " + pad(frames.length);
    prev.disabled = current === 0;
    next.disabled = current === frames.length - 1;
    if (auto && !next.disabled) {
      runningTimeline = pause;
      play.innerHTML = icon("pause", 15) + "暂停";
      timer = setTimeout(() => show(current + 1, true), Number(duration.value));
    }
  }
  play.onclick = () => {
    if (timer) {
      pause();
      return;
    }
    stop();
    show(next.disabled ? 0 : current, true);
  };
  duration.onchange = () => {
    if (timer) show(current, true);
  };
  rows.forEach((b, i) => (b.onclick = () => show(i)));
  prev.onclick = () => show(current - 1);
  next.onclick = () => show(current + 1);
  show(0);
}
