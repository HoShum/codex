import assert from "node:assert/strict";
import { notebook, readProject } from "./02-tools.ts";
import { policy } from "./11-policy.ts";
const approved = "北极星将于周五 18:00 发布。";
const write = (text) => ({
  kind: "call",
  id: "c2",
  name: "write_note",
  args: JSON.stringify({ id: "summary", text }),
});
const notes = notebook();
const auto = policy(notes, "auto");
const checks = [];
checks.push((await policy(notes, "deny")(readProject)).ok);
checks.push((await auto(write(approved.slice(0, -1)))).ok);
checks.push((await auto(write(approved))).ok);
checks.push((await auto(write(approved))).ok);
assert.deepEqual(checks, [true, false, true, false]);
console.log("只读、少句号、首次保存、再次保存", checks);

const draft = notebook();
let questions = 0;
const ask = policy(draft, "ask", async (text) => {
  questions++;
  assert.equal(text, approved);
  await Promise.resolve();
  draft.summary = "支付回归未过";
  return true;
});
assert.equal((await ask(write(""))).ok, false);
assert.equal(questions, 0);
const changed = await ask(write(approved));
assert.deepEqual(changed, { ok: false, text: "审批期间内容发生变化" });
assert.equal(questions, 1);
assert.equal(draft.summary, "支付回归未过");
console.log("提问次数", questions, changed.text, "保留", draft.summary);
