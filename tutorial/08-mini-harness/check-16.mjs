import assert from "node:assert/strict";
import { notebook } from "./02-tools.ts";
import { guarded } from "./04-approval.ts";
import { snapshot, rewind } from "./16-rewind.ts";

const notes = { ...notebook(), summary: "周五待确认" };
const history = [{ kind: "user", text: "更新摘要" }];
const before = snapshot(notes, history);
const call = {
  kind: "call",
  id: "w",
  name: "write_note",
  args: JSON.stringify({ id: "summary", text: "周五发布" }),
};
const result = await guarded(notes, async () => true)(call);
assert.equal(result.ok, true);
assert.throws(() => snapshot(notes, [...history, call]), /配对/);
history.push(call, { kind: "result", id: call.id, result });
const expected = snapshot(notes, history);
const restored = rewind(before, expected, { notes, history });
assert.deepEqual(restored, before);
assert.equal(notes.summary, "周五发布");
console.log(
  "副本",
  restored.notes.summary,
  restored.history.length,
  "现场",
  notes.summary,
  history.length,
);
notes.summary = "下周一";
assert.throws(() => rewind(before, expected, { notes, history }), /现场已变化/);
assert.equal(notes.summary, "下周一");
console.log("冲突时保留", notes.summary);
