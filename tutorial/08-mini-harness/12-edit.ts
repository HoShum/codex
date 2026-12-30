import { task, type Result } from "./01-contract.ts";
import { notebook, type Notes } from "./02-tools.ts";
import { loop } from "./03-loop.ts";
import { offline } from "./04-approval.ts";
import { policy } from "./11-policy.ts";

// 调用方先确认编辑权限。这里仅负责本进程内的条件替换。
export function replaceOnce(
  notes: Notes,
  expected: string,
  oldText: string,
  newText: string,
): Result {
  if (notes.summary !== expected)
    return { ok: false, text: "旧稿已变化，请重新读取" };
  if (!oldText) return { ok: false, text: "原文不能为空" };
  const start = expected.indexOf(oldText);
  if (start < 0) return { ok: false, text: "没有匹配原文" };
  if (expected.indexOf(oldText, start + 1) >= 0) {
    return { ok: false, text: "原文不唯一，请扩大匹配范围" };
  }
  const revised =
    expected.slice(0, start) + newText + expected.slice(start + oldText.length);
  if (!revised.trim() || revised.length > 120)
    return { ok: false, text: "摘要长度无效" };
  notes.summary = revised;
  return { ok: true, text: revised };
}

if (process.argv[1] === import.meta.filename) {
  const notes = notebook();
  await loop(task, offline, policy(notes, "auto"));
  notes.summary += "\n风险：发布前须完成回归";
  const original = notes.summary;
  console.log(replaceOnce(notes, original, "发布", "计划发布"));
  console.log(replaceOnce(notes, original, "18:00 发布", "18:00 计划发布"));
  console.log(replaceOnce(notes, original, "北极星", "代号北极星"));
}
