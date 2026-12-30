import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { task } from "./01-contract.ts";

const output = execFileSync(process.execPath, ["01-contract.ts"], {
  encoding: "utf8",
  env: { ...process.env, NO_COLOR: "1" },
});
assert.match(output, /answer/);
assert.match(output, /尚未读取笔记/);

const history = [{ kind: "user", text: task }];
const decide = async (items) =>
  items.at(-1).kind === "result"
    ? { kind: "answer", text: items.at(-1).result.text }
    : { kind: "call", id: "c1", name: "read_note", args: '{"id":"project"}' };
const first = await decide(history);
assert.equal(first.kind, "call");
assert.match(history[0].text, /project.*summary/);
console.log("第一次", first.kind, first.id, "历史长度", history.length);
history.push(first, {
  kind: "result",
  id: first.id,
  result: { ok: false, text: "无权读取" },
});
const second = await decide(history);
assert.equal(second.kind, "answer");
assert.equal(second.text, "无权读取");
console.log("第二次", second.kind, second.text, "历史长度", history.length);
