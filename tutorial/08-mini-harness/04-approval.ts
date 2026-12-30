import { task, type Model } from "./01-contract.ts";
import { notebook, prepare, readProject, type Notes } from "./02-tools.ts";
import { loop, type Dispatch } from "./03-loop.ts";

export type Approve = (preview: string) => Promise<boolean>;

export function guarded(notes: Notes, approve: Approve): Dispatch {
  return async (call) => {
    const plan = prepare(notes, call);
    if (plan.kind === "invalid") return { ok: false, text: plan.reason };
    if (plan.kind === "write" && !(await approve(plan.preview))) {
      return { ok: false, text: "未获写入许可，summary 保持原样" };
    }
    return { ok: true, text: plan.run() };
  };
}

// 这个离线替身只认识项目笔记的固定格式，不理解任意自然语言。
export const offline: Model = async (history) => {
  const last = history.at(-1);
  if (last?.kind !== "result") return readProject;
  if (!last.result.ok || last.id === "c2") {
    return { kind: "answer", text: last.result.text };
  }
  const [name, release] = last.result.text.split(" · ");
  return {
    kind: "call",
    id: "c2",
    name: "write_note",
    args: JSON.stringify({ id: "summary", text: `${name}将于${release}。` }),
  };
};

if (process.argv[1] === import.meta.filename) {
  const notes = notebook();
  const approve: Approve = async (preview) => {
    console.log("拟写入", preview);
    return process.argv.includes("--approve");
  };
  console.log(await loop(task, offline, guarded(notes, approve)));
  console.log("summary =", JSON.stringify(notes.summary));
}
