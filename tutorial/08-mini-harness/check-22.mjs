import assert from "node:assert/strict";
import { notebook, readProject } from "./02-tools.ts";
import { guarded } from "./04-approval.ts";
import { snapshot } from "./16-rewind.ts";
import { fork, btw } from "./22-fork.ts";

const notes = notebook();
const result = await guarded(notes, async () => false)(readProject);
const parent = snapshot(notes, [
  { kind: "user", text: "核实日程" },
  readProject,
  { kind: "result", id: readProject.id, result },
]);
const a = fork(parent);
const b = fork(parent);
a.notes.summary = "版本甲";
a.history[2].result.text = "甲的模拟资料";
b.notes.summary = "版本乙";
assert.equal(parent.history[2].result.text, notes.project);
assert.equal(b.history[2].result.text, notes.project);
assert.equal(parent.notes.summary, "");
assert.equal(await btw(parent, "项目笔记？"), notes.project);
const last = await btw(parent, "上个问题是什么？");
assert.equal(last, "核实日程");
assert.equal(parent.history.length, 3);
console.log("两份草稿", a.notes.summary, b.notes.summary);
console.log(
  "主线",
  JSON.stringify(parent.notes.summary),
  parent.history.length,
  last,
);
