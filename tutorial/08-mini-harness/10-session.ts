import {
  appendFileSync,
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { task, type Answer, type Item, type Model } from "./01-contract.ts";
import { notebook } from "./02-tools.ts";
import { loop, type Dispatch } from "./03-loop.ts";
import { guarded, offline } from "./04-approval.ts";
import { retryModel, retryReads } from "./09-retry.ts";

type Entry = Item | Answer;

function isEntry(value: unknown): value is Entry {
  if (!value || typeof value !== "object" || !("kind" in value)) return false;
  if (value.kind === "user" || value.kind === "answer") {
    return "text" in value && typeof value.text === "string";
  }
  if (!("id" in value) || typeof value.id !== "string" || !value.id.trim())
    return false;
  if (value.kind === "call") {
    return (
      "name" in value &&
      typeof value.name === "string" &&
      "args" in value &&
      typeof value.args === "string"
    );
  }
  if (value.kind !== "result" || !("result" in value)) return false;
  const r = value.result;
  return (
    !!r &&
    typeof r === "object" &&
    "ok" in r &&
    typeof r.ok === "boolean" &&
    "text" in r &&
    typeof r.text === "string"
  );
}

// 每份小日志只记录一个任务，只有一个写入者。
function check(history: Entry[], next: unknown): asserts next is Entry {
  if (!isEntry(next)) throw new Error("日志格式错误");
  const last = history.at(-1);
  if (!last && next.kind === "user") return;
  if (last?.kind === "call" && next.kind === "result" && next.id === last.id)
    return;
  if (last?.kind === "user" || last?.kind === "result") {
    if (next.kind === "answer") return;
    if (
      next.kind === "call" &&
      !history.some((x) => x.kind === "call" && x.id === next.id)
    )
      return;
  }
  throw new Error("日志顺序或调用编号错误");
}

export function journal(path: string) {
  function restore() {
    const entries: Entry[] = [];
    if (!existsSync(path)) return entries;
    const text = readFileSync(path, "utf8");
    if (text && !text.endsWith("\n")) throw new Error("日志末行不完整");
    for (const line of text.split("\n").slice(0, -1)) {
      const next: unknown = JSON.parse(line);
      check(entries, next);
      entries.push(next);
    }
    return entries;
  }
  function append(entry: Entry) {
    check(restore(), entry);
    appendFileSync(path, JSON.stringify(entry) + "\n", { mode: 0o600 });
  }
  return { append, restore };
}

type Journal = ReturnType<typeof journal>;

export function logged(model: Model, session: Journal): Model {
  return async ([user]) => {
    if (user?.kind !== "user") throw new Error("缺少任务");
    const history = session.restore();
    if (!history.length) {
      session.append(user);
      history.push(user);
    }
    const first = history[0];
    if (first.kind !== "user" || first.text !== user.text)
      throw new Error("任务不匹配");
    const last = history.at(-1);
    if (last?.kind === "call") throw new Error("上次调用结果未知，请先核实");
    if (last?.kind === "answer") return last;
    const next = await model(
      history.filter((x): x is Item => x.kind !== "answer"),
    );
    session.append(next);
    return next;
  };
}

export function recorded(dispatch: Dispatch, session: Journal): Dispatch {
  return async (call) => {
    const pending = session.restore().at(-1);
    if (
      pending?.kind !== "call" ||
      pending.id !== call.id ||
      pending.name !== call.name ||
      pending.args !== call.args
    ) {
      throw new Error("调用与待执行记录不符");
    }
    const result = await dispatch(call);
    session.append({ kind: "result", id: call.id, result });
    return result;
  };
}

if (process.argv[1] === import.meta.filename) {
  const dir = mkdtempSync(join(tmpdir(), "mini-session-"));
  try {
    const path = join(dir, "run.jsonl");
    const tools = retryReads(guarded(notebook(), async () => false));
    const first = journal(path);
    try {
      await loop(
        task,
        logged(retryModel(offline), first),
        recorded(tools, first),
        1,
      );
    } catch (error) {
      if (!(error instanceof Error) || !error.message.includes("已达到 1 步"))
        throw error;
    }
    const resumed = journal(path);
    console.log(
      "恢复",
      resumed.restore().map((x) => x.kind),
    );
    console.log(
      await loop(task, logged(offline, resumed), recorded(tools, resumed)),
    );
    console.log(
      "完整记录",
      resumed.restore().map((x) => x.kind),
    );
  } finally {
    rmSync(dir, { recursive: true });
  }
}
