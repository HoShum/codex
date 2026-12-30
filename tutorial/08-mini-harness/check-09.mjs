import assert from "node:assert/strict";
import { readProject } from "./02-tools.ts";
import { retryModel, retryReads, TransientError } from "./09-retry.ts";

let requests = 0;
const predict = retryModel(async () => {
  if (++requests < 3) throw new TransientError("尚未发出");
  return readProject;
});
assert.equal((await predict([{ kind: "user", text: "读项目" }])).id, "c1");
assert.equal(requests, 3);

let reads = 0;
const read = retryReads(async () => {
  if (++reads === 1) throw new TransientError("连接失败");
  return { ok: false, text: "无权访问" };
});
assert.deepEqual(await read(readProject), { ok: false, text: "无权访问" });
assert.equal(reads, 2);

let writes = 0;
const save = retryReads(async () => {
  writes++;
  throw new TransientError("已保存，回执丢失");
});
const call = {
  kind: "call",
  id: "c2",
  name: "write_note",
  args: JSON.stringify({ id: "summary", text: "周五发布" }),
};
await assert.rejects(save(call), /回执丢失/);
assert.equal(writes, 1);

let attempts = 0;
const failed = retryModel(async () => {
  attempts++;
  throw new TransientError("持续断线");
}, 2);
await assert.rejects(failed([]), /持续断线/);
assert.equal(attempts, 2);
console.log({ requests, reads, writes, attempts });
