import assert from "node:assert/strict";
import { loop } from "./03-loop.ts";
import { readProject } from "./02-tools.ts";
const lengths = [];
let executions = 0;
const read = async () => ({ ok: true, text: "读取 " + ++executions });
const model = async (h) => {
  lengths.push(h.length);
  return h.length === 5
    ? { kind: "answer", text: h.at(-1).result.text }
    : { ...readProject, id: "c" + h.length };
};
assert.equal(await loop("读两次", model, read, 3), "读取 2");
assert.deepEqual(lengths, [1, 3, 5]);
console.log("三次模型可见的记录数量", lengths);
executions = 0;
await assert.rejects(
  loop("重复编号", async () => readProject, read, 3),
  /重复/,
);
assert.equal(executions, 1);
console.log("重复请求被拦，实际执行", executions, "次");
executions = 0;
await assert.rejects(
  loop("一步", async () => readProject, read, 1),
  /已达到/,
);
assert.equal(executions, 1);
console.log("预算耗尽，之前仍然执行了", executions, "次");
