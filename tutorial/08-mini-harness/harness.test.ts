import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import test from "node:test";
import { task, type Call, type Model } from "./01-contract.ts";
import { notebook, prepare, readProject } from "./02-tools.ts";
import { loop } from "./03-loop.ts";
import { guarded, offline } from "./04-approval.ts";
import { decode, openAI } from "./06-agent.ts";

const write: Call = {
  kind: "call",
  id: "c2",
  name: "write_note",
  args: JSON.stringify({ id: "summary", text: "预览稿" }),
};

test("直接回答不经过工具", async () => {
  const model: Model = async (history) => {
    assert.deepEqual(history, [{ kind: "user", text: task }]);
    return { kind: "answer", text: "完成" };
  };
  assert.equal(
    await loop(task, model, async () => assert.fail("不应执行")),
    "完成",
  );
});

test("先检查参数，预览内容和实际写入一致", () => {
  const notes = notebook();
  const call = { ...write };
  const plan = prepare(notes, call);
  assert.equal(plan.kind, "write");
  assert.equal(notes.summary, "");
  call.args = '{"id":"summary","text":"被替换"}';
  plan.run();
  assert.equal(notes.summary, "预览稿");
  assert.equal(notes.summary, plan.preview);
});

test("无效参数和越权请求连审批都到不了", async () => {
  const notes = notebook();
  const dispatch = guarded(notes, async () => assert.fail("无效请求不应审批"));
  for (const args of [
    "{",
    "null",
    "[]",
    '{"text":"无 id"}',
    '{"id":"project","text":"覆盖"}',
    '{"id":"summary","text":"   "}',
    '{"id":"summary","text":42}',
    '{"id":"summary","text":"x","extra":true}',
    JSON.stringify({ id: "summary", text: "x".repeat(121) }),
  ]) {
    assert.equal((await dispatch({ ...write, args })).ok, false);
  }
  assert.equal(
    (await dispatch({ ...readProject, args: '{"id":"private"}' })).ok,
    false,
  );
  assert.equal((await dispatch({ ...readProject, name: "unknown" })).ok, false);
  assert.deepEqual(notes, notebook());
});

test("拒绝后模型收到失败回执，旧摘要不变", async () => {
  const notes = { ...notebook(), summary: "原文" };
  const answer = await loop(
    task,
    offline,
    guarded(notes, async () => false),
  );
  assert.match(answer, /未获写入许可/);
  assert.equal(notes.summary, "原文");
});

test("批准后摘要来自实际读取结果", async () => {
  const notes = { ...notebook(), project: "晨曦 · 周六 09:30 发布 · 保密" };
  const answer = await loop(
    task,
    offline,
    guarded(notes, async () => true),
  );
  assert.equal(answer, "已写入 summary");
  assert.equal(notes.summary, "晨曦将于周六 09:30 发布。");
});

test("重复调用 ID 不得重复执行", async () => {
  let count = 0;
  await assert.rejects(
    loop(
      task,
      async () => write,
      async () => {
        count++;
        return { ok: true, text: "已完成" };
      },
    ),
    /重复/,
  );
  assert.equal(count, 1);
});

test("非法预算在模型调用前报错，预算耗尽不会回滚已执行的工具", async () => {
  const notes = notebook();
  const dispatch = guarded(notes, async () => true);
  for (const limit of [0, 21, 1.5, NaN, Infinity]) {
    await assert.rejects(
      loop(task, async () => assert.fail(), dispatch, limit),
      /maxSteps/,
    );
  }
  await assert.rejects(loop(task, offline, dispatch, 2), /已达到 2 步/);
  assert.equal(notes.summary, "北极星将于周五 18:00 发布。");
});

test("模拟 Responses API 的两次往返，验证工具结果配对", async () => {
  let sent = 0;
  const model = openAI("test-only", async (url, init) => {
    sent++;
    assert.equal(url, "https://api.openai.com/v1/responses");
    const request = JSON.parse(String(init?.body));
    assert.equal(request.store, false);
    assert.equal(request.parallel_tool_calls, false);
    assert.deepEqual(request.input[0], { role: "user", content: task });
    const call = {
      type: "function_call",
      call_id: "server_1",
      name: "read_note",
      arguments: readProject.args,
    };
    if (sent === 1)
      return Response.json({ status: "completed", output: [call] });
    assert.deepEqual(request.input.slice(1), [
      call,
      {
        type: "function_call_output",
        call_id: "server_1",
        output: JSON.stringify({ ok: true, text: notebook().project }),
      },
    ]);
    return Response.json({
      status: "completed",
      output: [
        {
          type: "message",
          content: [{ type: "output_text", text: "读完了" }],
        },
      ],
    });
  });
  const answer = await loop(
    task,
    model,
    guarded(notebook(), async () => false),
  );
  assert.equal(answer, "读完了");
  assert.equal(sent, 2);
});

test("未完成、多项、空文本或无法识别的响应都不能触发执行", () => {
  for (const output of [
    [],
    [{}, {}],
    [{ type: "message", content: [] }],
    [null],
  ]) {
    assert.throws(() => decode({ status: "completed", output }));
  }
  assert.throws(() => decode({ status: "incomplete", output: [{}] }), /已完成/);
});

test("密钥缺失和 HTTP 失败明确中止", async () => {
  assert.throws(() => openAI(undefined), /OPENAI_API_KEY/);
  const model = openAI(
    "test-only",
    async () => new Response(null, { status: 429 }),
  );
  await assert.rejects(model([]), /HTTP 429/);
});

function cli(...args: string[]) {
  return spawnSync(process.execPath, ["06-agent.ts", ...args], {
    cwd: import.meta.dirname,
    encoding: "utf8",
    env: { OPENAI_API_KEY: "" },
  });
}

test("离线 CLI 按顺序发出事件，默认拒绝写入", () => {
  for (const approved of [true, false]) {
    const child = cli(...(approved ? ["--approve"] : []));
    assert.equal(child.status, 0, child.stderr);
    const rows = child.stdout
      .trim()
      .split("\n")
      .map((row) => JSON.parse(row));
    assert.deepEqual(
      rows.map((row) => row.event),
      ["call", "result", "call", "approval", "result", "answer", "state"],
    );
    assert.equal(rows[3].data.approved, approved);
    assert.equal(
      rows[6].data.summary,
      approved ? "北极星将于周五 18:00 发布。" : "",
    );
  }
});

test("CLI 的预算错误、未知参数和缺失密钥都返回非零退出码", () => {
  for (const arg of ["--max-steps=1", "--max-steps=0", "--unknown", "--live"]) {
    const child = cli(arg);
    assert.equal(child.status, 1);
    assert.ok(child.stderr);
  }
});
