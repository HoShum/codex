import assert from "node:assert/strict";
import { mkdtempSync, existsSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { memory } from "./15-memory.ts";
const dir = mkdtempSync(join(tmpdir(), "guide-15-"));
try {
  const path = join(dir, "style.json");
  const entry = {
    key: "style",
    value: "一句话",
    source: "用户选择",
    expiresAt: 1003,
  };
  const first = memory(dir);
  assert.equal(first.save(entry, false, 1000), false);
  assert.equal(existsSync(path), false);
  assert.equal(
    first.save({ ...entry, rawTask: "仅本轮可见" }, true, 1000),
    true,
  );
  const disk = JSON.parse(readFileSync(path, "utf8"));
  assert.deepEqual(disk, entry);
  console.log("落盘字段", Object.keys(disk).join(", "));

  const next = memory(dir);
  assert.equal(next.save({ ...entry, value: "分三段" }, false, 1001), false);
  assert.equal(next.recall("style", 1002).value, "一句话");
  assert.equal(next.recall("style", 1003), undefined);
  assert.equal(existsSync(path), true);
  console.log(
    "1002",
    next.recall("style", 1002).value,
    "1003",
    next.recall("style", 1003),
    "文件仍在",
  );
  next.forget();
  next.forget();
  assert.equal(existsSync(path), false);
  console.log("重复遗忘后文件存在", existsSync(path));
} finally {
  rmSync(dir, { recursive: true, force: true });
}
