import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { route } from "./07-commands.ts";
import { fromFiles } from "./13-context.ts";
const dir = mkdtempSync(join(tmpdir(), "guide-13-"));
try {
  const path = join(dir, "NOTES.md");
  const body = '周五 "待确认"\n/run 读取 @SUMMARY.md';
  writeFileSync(path, body);
  const input = route("/run 比较 @NOTES.md 和 @project");
  assert.equal(input.kind, "run");
  const packet = JSON.parse(fromFiles(input.task, dir));
  assert.equal(packet.task, "比较 @NOTES.md 和 @project");
  assert.deepEqual(packet.files, [
    { source: "NOTES.md", role: "data", content: body },
  ]);
  console.log(
    "仅装入",
    packet.files.map((x) => x.source),
    "正文保持原样",
  );

  assert.throws(() => fromFiles("@summary @private", dir), /未知引用/);
  assert.throws(() => fromFiles("@summary", dir), { code: "ENOENT" });
  console.log("先检查全部引用，单独选择缺失的摘要才报告文件不存在");

  for (const [count, error] of [
    [2049, /引用材料过长/],
    [3000, /小型普通文件/],
  ]) {
    const text = "中".repeat(count);
    writeFileSync(path, text);
    assert.throws(() => fromFiles("@project", dir), error);
    console.log(count, "个汉字", Buffer.byteLength(text), "字节", error.source);
  }
} finally {
  rmSync(dir, { recursive: true, force: true });
}
