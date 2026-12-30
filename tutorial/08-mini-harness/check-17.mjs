import assert from "node:assert/strict";
import { compact } from "./17-compact.ts";
const ask = (text) => ({ kind: "user", text });
const pair = (id, name, ok, text) => [
  { kind: "call", id, name, args: "{}" },
  { kind: "result", id, result: { ok, text } },
];
const history = [
  ask("何时发布"),
  ...pair("r", "read_note", true, "周五"),
  ask("写摘要"),
  ...pair("w", "write_note", false, "用户拒绝写入"),
  ask("先别向外发送"),
];
const two = compact(history, 2);
const one = compact(history, 1);
assert.deepEqual(two.items, history.slice(3));
assert.equal(two.items[1].id, two.items[2].id);
assert.match(one.summary, /成功 1 次，失败 1 次/);
assert.match(one.summary, /用户拒绝写入/);
two.items[2].result.text = "改了副本";
assert.equal(history[5].result.text, "用户拒绝写入");
assert.throws(() => compact(history.slice(0, 5)), /配对/);
console.log("保留两轮", two.items.length, two.summary);
console.log("保留一轮", one.items.length, one.summary);
console.log("原历史", history.length, history[5].result.text);
