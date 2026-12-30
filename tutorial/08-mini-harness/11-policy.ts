import { task } from "./01-contract.ts";
import { notebook, prepare, type Notes } from "./02-tools.ts";
import { loop, type Dispatch } from "./03-loop.ts";
import { offline, type Approve } from "./04-approval.ts";

export type Mode = "deny" | "auto" | "ask";

export function policy(notes: Notes, mode: Mode, ask?: Approve): Dispatch {
  return async (call) => {
    const action = prepare(notes, call);
    if (action.kind === "invalid") return { ok: false, text: action.reason };
    if (action.kind === "write") {
      const previous = notes.summary;
      const source = notes.project;
      const auto =
        mode === "auto" &&
        previous === "" &&
        source === notebook().project &&
        action.preview === "北极星将于周五 18:00 发布。";
      const manual = mode === "ask" && ask && (await ask(action.preview));
      if (!auto && !manual) return { ok: false, text: "写入未获许可" };
      if (notes.summary !== previous || notes.project !== source) {
        return { ok: false, text: "审批期间内容发生变化" };
      }
    }
    return { ok: true, text: action.run() };
  };
}

if (process.argv[1] === import.meta.filename) {
  const notes = notebook();
  for (const mode of ["deny", "auto", "auto"] as const) {
    console.log(mode, await loop(task, offline, policy(notes, mode)));
  }
}
