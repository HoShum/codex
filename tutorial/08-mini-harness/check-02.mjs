import assert from "node:assert/strict";
import { notebook, prepare, readProject } from "./02-tools.ts";
const a = notebook(),
  b = notebook();
const read = prepare(a, readProject);
assert.equal(read.kind, "read");
a.project = "新安排";
assert.equal(read.run(), "新安排");
const call = {
  kind: "call",
  id: "c2",
  name: "write_note",
  args: '{"id":"summary","text":"甲稿"}',
};
const plan = prepare(a, call);
assert.equal(plan.kind, "write");
assert.equal(a.summary, "");
call.args = '{"id":"summary","text":"乙稿"}';
plan.run();
assert.equal(a.summary, "甲稿");
assert.equal(b.summary, "");
console.log("读取时", read.run(), "预览", plan.preview, "实际写入", a.summary);
for (const n of [60, 61]) {
  const text = "🚀".repeat(n);
  const item = prepare(a, {
    ...call,
    args: JSON.stringify({ id: "summary", text }),
  });
  assert.equal(item.kind, n === 60 ? "write" : "invalid");
  console.log(n, "个表情占用", text.length, "个长度单位，得到", item.kind);
}
