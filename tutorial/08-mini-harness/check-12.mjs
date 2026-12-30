import assert from "node:assert/strict";
import { notebook } from "./02-tools.ts";
import { replaceOnce } from "./12-edit.ts";

const notes = notebook();
notes.summary = "哈哈哈";
const conflict = replaceOnce(notes, notes.summary, "哈哈", "哈");
assert.equal(conflict.ok, false);
assert.match(conflict.text, /不唯一/);
assert.equal(notes.summary, "哈哈哈");
console.log("重叠", conflict.text);

const base = "甲" + "乙".repeat(118);
notes.summary = base;
const tooLong = replaceOnce(notes, base, "甲", "丙丁戊");
assert.equal(tooLong.ok, false);
assert.equal(notes.summary, base);
const saved = replaceOnce(notes, base, "甲", "$&");
assert.deepEqual(saved, { ok: true, text: "$&" + "乙".repeat(118) });
assert.equal(notes.summary.length, 120);
console.log(
  "超长稿",
  tooLong.text,
  "重试后",
  notes.summary.slice(0, 3),
  notes.summary.length,
);

const stale = replaceOnce(notes, base, "甲", "新");
assert.match(stale.text, /旧稿已变化/);
const deleted = replaceOnce(notes, notes.summary, "$&", "");
assert.equal(deleted.ok, true);
assert.equal(notes.summary, "乙".repeat(118));
console.log(stale.text, "重新读取后删除，剩余", notes.summary.length);
