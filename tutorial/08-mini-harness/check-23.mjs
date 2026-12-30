import assert from "node:assert/strict";
import { release } from "./23-release.ts";
for (const [label, flags, status, checks] of [
  ["拒绝", {}, "未写入", 0],
  ["撤回", { approve: true, retry: true, undo: true }, "已回退", 1],
  ["冲突", { approve: true, conflict: true, undo: true }, "未写入", 0],
]) {
  const rows = [];
  const value = await release(flags, (...r) => rows.push(r));
  const finished = rows.filter((r) => r[0] === "后台校验退出码");
  assert.equal(value.status, status);
  assert.equal(finished.length, checks);
  assert.equal(value.attempts, flags.retry ? 4 : 3);
  assert.equal(value.summary, flags.conflict ? "同事的新草稿" : "");
  console.log(
    label,
    value.status,
    "检查",
    finished.length,
    "次",
    JSON.stringify(value.summary),
  );
}
