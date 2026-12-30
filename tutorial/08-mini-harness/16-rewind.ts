import { isDeepStrictEqual } from "node:util";
import { task, type Item } from "./01-contract.ts";
import { notebook } from "./02-tools.ts";
import type { Notes } from "./02-tools.ts";
import { guarded } from "./04-approval.ts";

export type Snapshot = { notes: Notes; history: Item[] };

// 第 3 步的串行协议只接受 user 开头，调用和回执紧邻的已完成记录。
export function checkHistory(history: readonly Item[]) {
  if (history.length && history[0].kind !== "user")
    throw new Error("历史缺少用户输入");
  const ids = new Set<string>();
  for (let i = 0; i < history.length; i++) {
    const item = history[i];
    if (item.kind === "user") {
      ids.clear();
      continue;
    }
    const output = history[++i];
    if (
      item.kind !== "call" ||
      !item.id.trim() ||
      ids.has(item.id) ||
      output?.kind !== "result" ||
      output.id !== item.id
    ) {
      throw new Error("历史缺少用户输入或工具配对不完整");
    }
    ids.add(item.id);
  }
}
export function snapshot(notes: Notes, history: readonly Item[]): Snapshot {
  checkHistory(history);
  return structuredClone({ notes, history: [...history] });
}

// before、expected 由同一会话在动作前、后分别留存。current 是现在的现场。
export function rewind(
  before: Snapshot,
  expected: Snapshot,
  current: Snapshot,
): Snapshot {
  checkHistory(expected.history);
  if (!isDeepStrictEqual(expected, current))
    throw new Error("现场已变化，保留新内容");
  if (
    !isDeepStrictEqual(
      expected.history.slice(0, before.history.length),
      before.history,
    ) ||
    before.notes.project !== expected.notes.project
  ) {
    throw new Error("不能跨越历史分支或改写原始笔记");
  }
  return snapshot(before.notes, before.history);
}

if (process.argv[1] === import.meta.filename) {
  const notes = notebook();
  const history: Item[] = [{ kind: "user", text: task }];
  const before = snapshot(notes, history);
  const call = {
    kind: "call",
    id: "c2",
    name: "write_note",
    args: '{"id":"summary","text":"周五发布"}',
  } as const;
  const result = await guarded(notes, async () => true)(call);
  history.push(call, { kind: "result", id: call.id, result });
  const expected = snapshot(notes, history);
  if (process.argv.includes("--conflict")) notes.summary = "同事的新草稿";
  try {
    const restored = rewind(before, expected, { notes, history });
    console.log(
      "回退后",
      restored.history.length,
      JSON.stringify(restored.notes.summary),
    );
  } catch (error) {
    console.log((error as Error).message, notes.summary);
  }
}
