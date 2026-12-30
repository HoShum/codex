import assert from "node:assert/strict";
import { task } from "./01-contract.ts";
import { notebook } from "./02-tools.ts";
import { loop } from "./03-loop.ts";
import { guarded, offline } from "./04-approval.ts";

for (const allowed of [false, true]) {
  const notes = { ...notebook(), summary: "旧摘要" };
  const waiting = Promise.withResolvers();
  const reply = Promise.withResolvers();
  const dispatch = guarded(notes, async (preview) => {
    waiting.resolve(preview);
    return reply.promise;
  });
  const running = loop(task, offline, dispatch);
  const preview = await waiting.promise;
  assert.equal(notes.summary, "旧摘要");
  console.log("等待审批", preview, "当前仍为", notes.summary);
  reply.resolve(allowed);
  const answer = await running;
  assert.equal(notes.summary, allowed ? preview : "旧摘要");
  assert.match(answer, allowed ? /已写入/ : /未获/);
  console.log("许可", allowed, "回答", answer, "现存内容", notes.summary);
}
