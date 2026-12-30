import type { Call, Item, Model, Result } from "./01-contract.ts";
import { notebook, prepare, readProject } from "./02-tools.ts";

export type Dispatch = (call: Call) => Promise<Result>;

export async function loop(
  task: string,
  model: Model,
  dispatch: Dispatch,
  maxSteps = 6,
) {
  if (!Number.isInteger(maxSteps) || maxSteps < 1 || maxSteps > 20) {
    throw new Error("maxSteps 必须是 1 到 20 的整数");
  }

  const history: Item[] = [{ kind: "user", text: task }];
  const ids = new Set<string>();
  for (let step = 1; step <= maxSteps; step++) {
    const decision = await model([...history]);
    if (decision.kind === "answer") return decision.text;

    if (!decision.id.trim() || ids.has(decision.id)) {
      throw new Error("调用 ID 为空或重复");
    }
    ids.add(decision.id);
    const result = await dispatch(decision);
    history.push(decision, { kind: "result", id: decision.id, result });
  }
  throw new Error(`已达到 ${maxSteps} 步，尚未得到最终回答`);
}

if (process.argv[1] === import.meta.filename) {
  const notes = notebook();
  const reader: Model = async (history) => {
    console.log(history.map((item) => item.kind));
    const last = history.at(-1);
    if (last?.kind === "result")
      return { kind: "answer", text: last.result.text };
    return readProject;
  };
  const readOnly: Dispatch = async (call) => {
    const plan = prepare(notes, call);
    if (plan.kind !== "read") return { ok: false, text: "仅支持读取 project" };
    return { ok: true, text: plan.run() };
  };
  console.log(await loop("读取项目笔记", reader, readOnly));
}
