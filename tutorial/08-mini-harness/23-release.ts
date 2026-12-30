import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type Model, type Item } from "./01-contract.ts";
import { notebook } from "./02-tools.ts";
import { offline } from "./04-approval.ts";
import { route } from "./07-commands.ts";
import { stream } from "./08-stream.ts";
import { retryModel, retryReads, TransientError } from "./09-retry.ts";
import { journal, logged, recorded } from "./10-session.ts";
import { policy } from "./11-policy.ts";
import { inject } from "./13-context.ts";
import { plan } from "./14-plan.ts";
import { snapshot, rewind } from "./16-rewind.ts";
import { loadSkill } from "./18-skills.ts";
import { connectMcp } from "./19-mcp.ts";
import { startCheck } from "./20-background.ts";
import { investigate } from "./21-subagent.ts";
import { btw, fork } from "./22-fork.ts";

export type Options = {
  approve?: boolean;
  retry?: boolean;
  conflict?: boolean;
  undo?: boolean;
};

export async function release(options: Options = {}, say = console.log) {
  const notes = notebook();
  const before = snapshot(notes, []);
  const command = route("/run 拟一条内部发布摘要 @project");
  if (command.kind !== "run") throw new Error("无法启动任务");
  const prompt = loadSkill("release") + "\n" + inject(command.task, notes);

  // 在副本上预演，生产写入通道尚未创建。
  const preview = await plan(
    fork(before).notes,
    async () => false,
    offline,
    true,
  );
  if (!preview.draft || !preview.steps.some((s) => s.status === "待确认"))
    throw new Error("没有可供检查的草稿");
  say("拟稿", preview.draft);

  // 单独运行两个只读循环，核对提案所依据的日程及受众。
  const {
    evidence: [schedule, audience],
  } = await investigate(notes);
  if (preview.draft !== schedule.text + "。" || audience.text !== "仅团队内部")
    throw new Error("草稿与证据不符");
  say("核对", schedule.text, audience.text);
  const remote = connectMcp(notes);
  const local = policy(notes, options.approve ? "auto" : "deny");
  const dispatch = retryReads(async (call) => {
    if (call.name === "read_note")
      return remote.dispatch({ ...call, name: "mcp_read_note" });
    if (options.conflict && call.name === "write_note")
      notes.summary = "同事的新草稿";
    return local(call);
  });

  let attempts = 0;
  const model: Model = retryModel(async (history) => {
    if (++attempts === 1 && options.retry)
      throw new TransientError("模拟第一次连接中断");
    return offline(history);
  });
  const dir = mkdtempSync(join(tmpdir(), "mini-release-"));
  try {
    const file = join(dir, "turn.jsonl");
    const log = journal(file);
    const feed = stream(prompt, logged(model, log), recorded(dispatch, log));
    for await (const e of feed) {
      if (e.event === "item" && e.data.kind === "call")
        say("请求", e.data.id, e.data.name);
      if (e.event === "result") say("回执", e.data.id, e.data.text);
    }

    // 用新句柄读回记录。最后一句自然语言与实际写入分开验收。
    const entries = journal(file).restore();
    const history = entries.filter((x): x is Item => x.kind !== "answer");
    const after = snapshot(notes, history);
    const receipt = history.at(-1);
    const saved =
      receipt?.kind === "result" &&
      receipt.id === "c2" &&
      receipt.result.ok &&
      notes.summary === preview.draft;
    say("主循环模型尝试", attempts, "日志条数", entries.length);
    if (!saved) return { status: "未写入", summary: notes.summary, attempts };

    const check = startCheck(notes);
    say("旁问", await btw(after, "原始笔记是什么？"));
    const result = await check.done;
    say("后台校验退出码", result.code);
    if (result.code !== 0 || notes.summary !== after.notes.summary)
      throw new Error("不能确认当前摘要通过校验");
    if (options.undo) {
      const restored = rewind(before, after, { notes, history });
      return { status: "已回退", summary: restored.notes.summary, attempts };
    }
    return { status: "已核验", summary: notes.summary, attempts };
  } finally {
    rmSync(dir, { recursive: true });
  }
}

if (process.argv[1] === import.meta.filename) {
  const flags = process.argv.slice(2);
  if (
    flags.some(
      (f) => !["--approve", "--retry", "--conflict", "--undo"].includes(f),
    )
  )
    throw new Error("只支持 --approve、--retry、--conflict 和 --undo");
  const outcome = await release({
    approve: flags.includes("--approve"),
    retry: flags.includes("--retry"),
    conflict: flags.includes("--conflict"),
    undo: flags.includes("--undo"),
  });
  console.log(outcome.status, "summary =", JSON.stringify(outcome.summary));
}
