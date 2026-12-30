import assert from "node:assert/strict";
import { task } from "./01-contract.ts";
import { notebook } from "./02-tools.ts";
import { offline, guarded } from "./04-approval.ts";
import { stream } from "./08-stream.ts";

const notes = notebook(),
  actual = [];
const execute = guarded(notes, async () => true);
const feed = stream(task, offline, async (call) => {
  actual.push(call.name);
  return execute(call);
});
let buffer = "",
  parts = 0,
  done = 0;
for await (const e of feed) {
  if (e.event === "delta") {
    buffer += e.data;
    parts++;
  }
  if (e.event === "item") {
    const x = e.data;
    assert.equal(buffer, x.kind === "call" ? x.args : x.text);
    console.log("第", e.step, "步", parts, "段拼成", x.kind);
    if (x.kind === "call") x.name = "只改变显示";
    buffer = "";
    parts = 0;
  }
  if (e.event === "done") {
    assert.equal(e.data, "已写入 summary");
    done++;
  }
}
assert.deepEqual(actual, ["read_note", "write_note"]);
assert.equal(done, 1);
assert.equal(notes.summary, "北极星将于周五 18:00 发布。");
console.log("实际调用", actual, "正常结束次数", done);
