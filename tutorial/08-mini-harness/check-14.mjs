import assert from "node:assert/strict";
import { notebook } from "./02-tools.ts";
import { offline } from "./04-approval.ts";
import { plan } from "./14-plan.ts";
for (const [mode, expected, count] of [
  ["预览", "完成 待确认 待办 待办", 0],
  ["取消", "完成 阻断 待办 待办", 1],
  ["冲突", "完成 完成 阻断 待办", 1],
  ["通过", "完成 完成 完成 完成", 1],
  ["抢答", "阻断 待办 待办 待办", 0],
]) {
  const notes = notebook();
  let questions = 0;
  const ask = async () => {
    questions++;
    if (mode === "冲突") notes.project = "发布时间待定";
    return mode !== "取消";
  };
  const model =
    mode === "抢答"
      ? async () => ({ kind: "answer", text: "已完成" })
      : offline;
  const result = await plan(notes, ask, model, mode === "预览");
  const statuses = result.steps.map((s) => s.status).join(" ");
  assert.equal(statuses, expected);
  assert.equal(questions, count);
  assert.equal(
    notes.summary,
    mode === "通过" ? "北极星将于周五 18:00 发布。" : "",
  );
  console.log(
    mode,
    statuses,
    "提问",
    questions,
    "次",
    result.error ?? result.answer ?? result.draft,
  );
}
