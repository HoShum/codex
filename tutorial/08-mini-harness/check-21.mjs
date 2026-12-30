import assert from "node:assert/strict";
import { investigateOne, investigate } from "./21-subagent.ts";

const notes = { project: "晨曦 · 周日 09:00 发布", summary: "原稿" };
const partial = await investigateOne(notes, "schedule");
assert.equal(partial.text, "晨曦将于周日 09:00 发布");
await assert.rejects(investigate(notes), /audience 缺少证据/);
console.log("日程可用，但缺少受众", partial.text);

notes.project += " · 限项目组";
const pending = investigate(notes);
notes.project = notes.project.replace("周日", "周一");
await assert.rejects(pending, /原文已更新/);
const current = await investigate(notes);
assert.deepEqual(
  current.evidence.map((x) => x.role),
  ["schedule", "audience"],
);
assert.equal(current.summary, "晨曦将于周一 09:00 发布（限项目组）。");
assert.equal(notes.summary, "原稿");
console.log("重新核对", current.summary, "主线", notes.summary);
