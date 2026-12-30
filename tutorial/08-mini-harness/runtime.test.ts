import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { task, type Call } from "./01-contract.ts";
import { notebook, readProject } from "./02-tools.ts";
import { loop } from "./03-loop.ts";
import { offline } from "./04-approval.ts";
import { route } from "./07-commands.ts";
import { stream, type AgentEvent } from "./08-stream.ts";
import { retryModel, retryReads, TransientError } from "./09-retry.ts";
import { journal, logged, recorded } from "./10-session.ts";
import { policy } from "./11-policy.ts";
import { replaceOnce } from "./12-edit.ts";
import { fromFiles, inject } from "./13-context.ts";
import { plan } from "./14-plan.ts";

const draft = "北极星将于周五 18:00 发布。";
const write: Call = {
  kind: "call",
  id: "c2",
  name: "write_note",
  args: JSON.stringify({ id: "summary", text: draft }),
};

function temporary() {
  const dir = mkdtempSync(join(tmpdir(), "harness-test-"));
  return { dir, clean: () => rmSync(dir, { recursive: true }) };
}

test("07 只解析最外层命令，任务内的命令只是文字", () => {
  assert.equal(route("/help").kind, "help");
  assert.deepEqual(route("/run"), { kind: "run", task });
  assert.deepEqual(route(" /run 对比  /help "), {
    kind: "run",
    task: "对比  /help",
  });
  for (const command of ["/runx", "/help me", "", "/unknown"])
    assert.throws(() => route(command));
});

test("08 增量拼成一份决定，读取和写入各一次", async () => {
  const notes = notebook();
  const events: AgentEvent[] = [];
  let partial = "";
  for await (const e of stream(task, offline, policy(notes, "auto"))) {
    events.push(e);
    if (e.event === "delta") partial += e.data;
    if (e.event === "item") {
      assert.equal(partial, e.data.kind === "call" ? e.data.args : e.data.text);
      partial = "";
    }
  }
  assert.deepEqual(
    events.filter((e) => e.event !== "delta").map((e) => e.event),
    ["item", "result", "item", "result", "item", "done"],
  );
  assert.equal(notes.summary, draft);
});

test("08 流中的故障到达消费者，不能伪装成正常结束", async () => {
  await assert.rejects(async () => {
    for await (const e of stream(task, offline, policy(notebook(), "deny"), 1))
      assert.notEqual(e.event, "done");
  }, /达到 1 步/);
});

test("09 暂时错误允许再试，其他错误直接上抛", async () => {
  let n = 0;
  const fail = retryModel(async () => {
    n++;
    throw new TransientError("断开");
  }, 2);
  await assert.rejects(fail([]), /断开/);
  assert.equal(n, 2);
  const invalid = retryModel(async () => {
    n++;
    throw new Error("无效");
  });
  await assert.rejects(invalid([]), /无效/);
  assert.equal(n, 3);
  await assert.rejects(retryModel(offline, 0)([]), /尝试次数/);
});

test("09 读可恢复，写请求只发一次", async () => {
  let count = 0;
  const tools = retryReads(async (call) => {
    count++;
    if (count === 1 || call.name === "write_note")
      throw new TransientError("暂时不可用");
    return { ok: true, text: "已读取" };
  });
  assert.ok((await tools(readProject)).ok);
  assert.equal(count, 2);
  await assert.rejects(tools(write));
  assert.equal(count, 3);
});

test("10 重开日志，已完成的读取和写入都不会重复", async (t) => {
  const { dir, clean } = temporary();
  t.after(clean);
  const file = join(dir, "session.jsonl");
  const notes = notebook();
  const calls: string[] = [];
  async function resume(steps: number) {
    const session = journal(file);
    return loop(
      task,
      logged(offline, session),
      recorded(async (call) => {
        calls.push(call.id);
        return policy(notes, "auto")(call);
      }, session),
      steps,
    );
  }
  await assert.rejects(resume(1), /达到 1 步/);
  assert.equal(await resume(2), "已写入 summary");
  assert.equal(await resume(1), "已写入 summary");
  assert.deepEqual(calls, ["c1", "c2"]);
  assert.equal(journal(file).restore().length, 6);
});

test("10 不重放缺回执的调用，拒绝错号和残缺尾行", async (t) => {
  const { dir, clean } = temporary();
  t.after(clean);
  const file = join(dir, "pending.jsonl");
  const session = journal(file);
  const user = { kind: "user", text: task } as const;
  session.append(user);
  session.append(write);
  await assert.rejects(logged(offline, session)([user]), /结果未知/);
  await assert.rejects(
    recorded(async () => assert.fail(), session)(readProject),
    /不符/,
  );
  assert.throws(
    () =>
      session.append({
        kind: "result",
        id: "bad",
        result: { ok: true, text: "" },
      }),
    /编号/,
  );
  writeFileSync(file, '{"kind":"user"}');
  assert.throws(() => session.restore(), /末行/);
});

test("11 自动批准只限固定来源、目标、草稿及首写", async () => {
  const notes = notebook();
  const dispatch = policy(notes, "auto");
  for (const args of [
    { id: "summary", text: "其他" },
    { id: "project", text: draft },
  ])
    assert.equal(
      (await dispatch({ ...write, args: JSON.stringify(args) })).ok,
      false,
    );
  const changed = policy({ ...notes, project: "延期" }, "auto");
  assert.equal((await changed(write)).ok, false);
  assert.ok((await dispatch(write)).ok);
  assert.equal((await dispatch(write)).ok, false);
});

test("11 人工同意期间内容有变化也不覆盖", async () => {
  const notes = notebook();
  const tool = policy(notes, "ask", async () => {
    notes.summary = "同事改稿";
    return true;
  });
  assert.equal((await tool(write)).ok, false);
  assert.equal(notes.summary, "同事改稿");
});

test("12 重叠、无匹配、过期、超长均不改动，替换文本按字面保留", () => {
  const notes = { ...notebook(), summary: "aaa" };
  for (const text of ["aa", "", "b"])
    assert.equal(replaceOnce(notes, "aaa", text, "z").ok, false);
  assert.equal(replaceOnce(notes, "aaa", "aaa", "b".repeat(121)).ok, false);
  assert.equal(notes.summary, "aaa");
  assert.ok(replaceOnce(notes, "aaa", "aaa", "$&").ok);
  assert.equal(replaceOnce(notes, "aaa", "aaa", "旧稿").ok, false);
  assert.equal(notes.summary, "$&");
});

test("13 只读取指定文件，别名去重，不递归处理内容", (t) => {
  const { dir, clean } = temporary();
  t.after(clean);
  const content = "/run @SUMMARY.md";
  writeFileSync(join(dir, "NOTES.md"), content);
  const result = JSON.parse(fromFiles("摘要 @NOTES.md @project", dir));
  assert.deepEqual(result.files, [
    { source: "NOTES.md", role: "data", content },
  ]);
  assert.throws(() => fromFiles("读取 @../private", dir), /未知引用/);
  assert.throws(
    () => inject("@summary", { ...notebook(), summary: "a".repeat(2049) }),
    /过长/,
  );
});

test("14 计划只读，拒绝阻断，批准后核对才算完成", async () => {
  const notes = notebook();
  const preview = await plan(notes, async () => assert.fail(), offline, true);
  assert.equal(preview.steps[1].status, "待确认");
  assert.equal(preview.draft, draft);
  assert.equal(preview.error, undefined);
  const denied = await plan(notes, async () => false);
  assert.equal(denied.steps[1].status, "阻断");
  assert.equal(denied.steps[2].status, "待办");
  assert.equal(notes.summary, "");
  const done = await plan(notes, async (text) => text === draft);
  assert.ok(done.steps.every((s) => s.status === "完成"));
  assert.equal(notes.summary, draft);
});

test("14 拦截越步写入，模型声称成功也须回读", async () => {
  const notes = notebook();
  const early = await plan(
    notes,
    async () => assert.fail(),
    async () => write,
  );
  assert.equal(early.steps[0].status, "阻断");
  assert.equal(notes.summary, "");
  const conflict = await plan(
    notes,
    async () => true,
    async (history) => {
      if (history.length === 5) notes.summary = "另一份修改";
      return offline(history);
    },
  );
  assert.equal(conflict.steps[3].status, "阻断");
  assert.equal(notes.summary, "另一份修改");
});
