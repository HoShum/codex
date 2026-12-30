import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { type Item, task } from "./01-contract.ts";
import { notebook, readProject } from "./02-tools.ts";
import { memory } from "./15-memory.ts";
import { snapshot, rewind } from "./16-rewind.ts";
import { compact } from "./17-compact.ts";
import { imageInput, listSkills, loadSkill } from "./18-skills.ts";
import { localService, connectMcp } from "./19-mcp.ts";
import { startCheck } from "./20-background.ts";
import { investigate } from "./21-subagent.ts";
import { fork, btw } from "./22-fork.ts";

const user: Item = { kind: "user", text: task };
const receipt: Item = {
  kind: "result",
  id: readProject.id,
  result: { ok: true, text: "周五" },
};
const turn = [user, readProject, receipt];

test("15 只有获得同意的偏好能跨进程保留，过期后不再召回", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "mini-pref-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const entry = { key: "style", source: "用户", value: "短句", expiresAt: 5 };
  const store = memory(dir);
  assert.equal(store.save(entry, false, 1), false);
  assert.equal(store.recall("style", 1), undefined);
  assert.throws(
    () => store.save({ ...entry, key: "project" }, true, 1),
    /偏好/,
  );
  assert.throws(() => store.save({ ...entry, source: " " }, true, 1), /偏好/);
  assert.equal(store.save(entry, true, 5), false);
  assert.equal(store.save(entry, true, 1), true);
  const child = spawnSync(
    process.execPath,
    [
      "--input-type=module",
      "-e",
      'import {memory} from "./15-memory.ts";console.log(JSON.stringify(memory(process.argv[1]).recall("style",4)))',
      dir,
    ],
    { cwd: import.meta.dirname, encoding: "utf8" },
  );
  assert.equal(child.status, 0, child.stderr);
  assert.deepEqual(JSON.parse(child.stdout), entry);
  assert.equal(memory(dir).recall("style", 5), undefined);
  store.forget();
  assert.equal(memory(dir).recall("style", 1), undefined);
});

test("16 已完成的本地变更可回退，冲突或分支不一致时拒绝", () => {
  const notes = notebook();
  const before = snapshot(notes, [user]);
  notes.summary = "甲";
  const expected = snapshot(notes, turn);
  assert.deepEqual(rewind(before, expected, { notes, history: turn }), before);
  assert.equal(notes.summary, "甲");
  notes.summary = "乙";
  assert.throws(
    () => rewind(before, expected, { notes, history: turn }),
    /现场/,
  );
  assert.throws(
    () =>
      rewind(
        snapshot(notebook(), [{ kind: "user", text: "分支" }]),
        expected,
        expected,
      ),
    /分支/,
  );
  assert.throws(() => snapshot(notes, [user, readProject]), /配对/);
  assert.throws(() => snapshot(notes, [...turn, readProject, receipt]), /配对/);
});

test("17 多轮压缩保留完整工具对，不能跨轮错配", () => {
  const failed = { ...receipt, result: { ok: false, text: "拒绝" } };
  const history = [user, readProject, failed, ...turn];
  const { items, summary } = compact(history);
  assert.deepEqual(items, turn);
  assert.match(summary, /失败 1 次/);
  assert.match(summary, /拒绝/);
  assert.notEqual(items[1], history[4]);
  assert.equal(compact(history, 2).summary, "");
  assert.throws(
    () => compact([user, readProject, { ...receipt, id: "other" }]),
    /配对/,
  );
  assert.throws(() => compact([user, readProject, user, receipt]), /配对/);
  assert.throws(() => compact(history, 0), /保留/);
});

test("18 技能目录不含正文，图像内容携带一张真实 PNG", () => {
  assert.deepEqual(Object.keys(listSkills()[0]), ["name", "description"]);
  assert.match(loadSkill("release"), /批准/);
  assert.match(loadSkill("review"), /只返回差异/);
  assert.throws(() => loadSkill("unknown"), /未注册/);
  assert.throws(() => imageInput("  "), /说明/);
  const { content } = imageInput("图");
  assert.deepEqual(
    content.map((item) => item.type),
    ["input_text", "input_image"],
  );
  assert.match(content[1].image_url, /^data:image\/png;base64,/);
  const png = Buffer.from(content[1].image_url.split(",")[1], "base64");
  assert.equal(png.subarray(0, 8).toString("hex"), "89504e470d0a1a0a");
  assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [1, 1]);
});

test("19 初始化前不能发现工具，通知无回包，未知方法返回协议错误", () => {
  const service = localService(notebook());
  const request = { jsonrpc: "2.0", method: "tools/list", id: 1 } as const;
  assert.deepEqual(service(request), {
    jsonrpc: "2.0",
    id: 1,
    error: { code: -32000, message: "尚未初始化" },
  });
  const hello = service({
    ...request,
    id: 2,
    method: "initialize",
    params: {
      protocolVersion: "2025-06-18",
      clientInfo: { name: "demo", version: "1" },
      capabilities: {},
    },
  });
  assert.ok(hello && "result" in hello);
  const early = service({ ...request, id: 3 });
  assert.ok(early && "error" in early);
  assert.equal(
    service({ jsonrpc: "2.0", method: "notifications/initialized" }),
    undefined,
  );
  const ready = service({ ...request, id: 4 });
  assert.ok(ready && "result" in ready);
  const unknown = service({ ...request, id: 5, method: "unknown" });
  assert.ok(unknown && "error" in unknown && unknown.error.code === -32601);
});

test("19 发现真实工具并接回 Dispatch，写工具和错误参数均未放行", async () => {
  const notes = notebook();
  const client = connectMcp(notes);
  const call = { ...readProject, name: client.list()[0].name };
  assert.deepEqual(await client.dispatch(call), {
    ok: true,
    text: notes.project,
  });
  assert.equal((await client.dispatch({ ...call, args: "{" })).ok, false);
  assert.equal(
    (await client.dispatch({ ...call, args: '{"id":"private"}' })).ok,
    false,
  );
  assert.equal(
    (await client.dispatch({ ...call, name: "write_note" })).ok,
    false,
  );
  assert.deepEqual(notes, notebook());
});

test("20 子进程返回标准输出、错误和退出状态，输入始终按文本处理", async () => {
  const job = startCheck({ ...notebook(), summary: "process.exit(3)" });
  const good = await job.done;
  assert.equal(good.code, 0);
  assert.equal(good.stdout.trim(), "长度合格");
  assert.deepEqual(
    job.events.map((event) => event.kind),
    ["start", "stdout", "close"],
  );
  const bad = await startCheck(notebook()).done;
  assert.equal(bad.code, 1);
  assert.match(bad.stderr, /为空/);
});

test("20 取消后台检查，观察实际关闭事件", async () => {
  const job = startCheck(notebook());
  job.cancel();
  const result = await job.done;
  assert.notEqual(result.code, 0);
  assert.equal(job.events.at(-1)?.kind, "close");
});

test("21 两个子代理共享输入版本，证据不齐或者过时就不合并", async () => {
  const notes = { project: "晨曦 · 周日发布 · 保密", summary: "旧稿" };
  const report = await investigate(notes);
  assert.deepEqual(
    report.evidence.map((item) => item.role),
    ["schedule", "audience"],
  );
  assert.equal(report.summary, "晨曦将于周日发布（保密）。");
  assert.equal(notes.summary, "旧稿");
  await assert.rejects(
    investigate({ ...notes, project: "晨曦 · 周日发布" }),
    /缺少证据/,
  );
  const pending = investigate(notes);
  notes.project = "变了";
  await assert.rejects(pending, /更新/);
});

test("22 分支嵌套对象独立，旁问只能查看复制的上下文", async () => {
  const parent = snapshot(notebook(), turn);
  const child = fork(parent);
  child.notes.summary = "新稿";
  const last = child.history.at(-1);
  assert.ok(last?.kind === "result");
  last.result.text = "改动";
  assert.equal(await btw(parent, "项目笔记？"), parent.notes.project);
  assert.equal(await btw(parent, "上个问题？"), task);
  assert.match(await btw(parent, "别的"), /只支持/);
  assert.deepEqual(parent, snapshot(notebook(), turn));
});
