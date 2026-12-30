import type { Call } from "./01-contract.ts";

export function notebook() {
  return { project: "北极星 · 周五 18:00 发布 · 仅团队内部", summary: "" };
}
export type Notes = ReturnType<typeof notebook>;

type Plan =
  | { kind: "invalid"; reason: string }
  | { kind: "read"; run: () => string }
  | { kind: "write"; preview: string; run: () => string };

// 只生成执行计划，先不改动笔记。
export function prepare(notes: Notes, call: Call): Plan {
  let args: unknown;
  try {
    args = JSON.parse(call.args);
  } catch {
    return { kind: "invalid", reason: "参数必须是 JSON" };
  }
  if (!args || typeof args !== "object" || !("id" in args)) {
    return { kind: "invalid", reason: "需要带 id 的对象" };
  }

  const size = Object.keys(args).length;
  if (call.name === "read_note" && args.id === "project" && size === 1) {
    return { kind: "read", run: () => notes.project };
  }
  if (
    call.name === "write_note" &&
    args.id === "summary" &&
    size === 2 &&
    "text" in args
  ) {
    const text = args.text;
    if (typeof text === "string" && text.trim() && text.length <= 120) {
      return {
        kind: "write",
        preview: text,
        run: () => {
          notes.summary = text;
          return "已写入 summary";
        },
      };
    }
  }
  return {
    kind: "invalid",
    reason: "只读 project，或向 summary 写入 1–120 个非空文本字符",
  };
}

export const readProject: Call = {
  kind: "call",
  id: "c1",
  name: "read_note",
  args: '{"id":"project"}',
};

if (process.argv[1] === import.meta.filename) {
  const notes = notebook();
  const plan = prepare(notes, readProject);
  if (plan.kind === "read") console.log(plan.run());
  console.log(prepare(notes, { ...readProject, args: '{"id":"private"}' }));
}
