import assert from "node:assert/strict";
import { notebook } from "./02-tools.ts";
import { startCheck } from "./20-background.ts";

const notes = { ...notebook(), summary: "📌".repeat(60) };
const first = startCheck(notes);
notes.summary += "字";
const second = startCheck(notes);
console.log("前台已启动两项，当前长度", notes.summary.length);
const [a, b] = await Promise.all([first.done, second.done]);
assert.equal(a.code, 0);
assert.equal(b.code, 1);
assert.match(a.stdout, /长度合格/);
assert.match(b.stderr, /摘要为空或过长/);
for (const job of [first, second]) {
  assert.equal(job.events[0].kind, "start");
  assert.equal(job.events.at(-1).kind, "close");
}
console.log("120 码元", a.code, a.stdout.trim());
console.log("121 码元", b.code, b.stderr.trim());
