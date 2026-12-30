import test from "node:test";
import assert from "node:assert/strict";
import { release } from "./23-release.ts";

test("预演没有写权限，未授权时保留空摘要", async () => {
  const rows: unknown[][] = [];
  const result = await release({}, (...row) => rows.push(row));
  assert.equal(result.status, "未写入");
  assert.equal(result.summary, "");
  assert.equal(rows.filter((r) => r[0] === "请求").length, 2);
  assert.equal(
    rows.some((r) => r[0] === "后台校验退出码"),
    false,
  );
});

test("首次断线后重新取证，主循环只有一次写请求和一次后台验收", async () => {
  const rows: unknown[][] = [];
  const result = await release({ approve: true, retry: true }, (...row) =>
    rows.push(row),
  );
  assert.deepEqual(result, {
    status: "已核验",
    attempts: 4,
    summary: "北极星将于周五 18:00 发布。",
  });
  assert.equal(rows.filter((r) => r[2] === "write_note").length, 1);
  assert.deepEqual(
    rows.filter((r) => r[0] === "后台校验退出码"),
    [["后台校验退出码", 0]],
  );
  assert.deepEqual(
    rows.find((r) => r[0] === "主循环模型尝试"),
    ["主循环模型尝试", 4, "日志条数", 6],
  );
});

test("批准时若已有新稿，拒绝覆盖，也不能借回退撤销同事的稿件", async () => {
  const r = await release(
    { approve: true, conflict: true, undo: true },
    () => {},
  );
  assert.equal(r.status, "未写入");
  assert.equal(r.summary, "同事的新草稿");
});

test("明确选择撤销，返回回退后的空稿", async () => {
  const r = await release({ approve: true, undo: true }, () => {});
  assert.deepEqual(r, { status: "已回退", summary: "", attempts: 3 });
});
