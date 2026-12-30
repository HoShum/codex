import { task, type Model } from "./01-contract.ts";
import { notebook } from "./02-tools.ts";
import type { Dispatch } from "./03-loop.ts";
import { loop } from "./03-loop.ts";
import { guarded, offline } from "./04-approval.ts";

// 把记录日志放在模型和工具的边界，复用第三步的循环。
export async function run(model: Model, args: string[]) {
  const flags = args.filter((arg) => arg !== "--approve");
  if (
    flags.length > 1 ||
    (flags.length === 1 && !/^--max-steps=\d+$/.test(flags[0]))
  ) {
    throw new Error("可用参数为 --approve、--max-steps=整数");
  }
  const limit = flags.length ? Number(flags[0].split("=")[1]) : 6;
  const notes = notebook();
  let step = 0;
  function emit(event: string, data: unknown) {
    console.log(JSON.stringify({ step, event, data }));
  }

  const observeModel: Model = async (history) => {
    step++;
    const next = await model(history);
    emit(next.kind, next);
    return next;
  };
  const dispatch = guarded(notes, async (preview) => {
    const approved = args.includes("--approve");
    emit("approval", { preview, approved });
    return approved;
  });
  const observeTool: Dispatch = async (call) => {
    const result = await dispatch(call);
    emit("result", { id: call.id, ...result });
    return result;
  };

  try {
    await loop(task, observeModel, observeTool, limit);
  } finally {
    // 超出预算也可能已经发生写入，始终展示真实状态。
    emit("state", { summary: notes.summary });
  }
}

if (process.argv[1] === import.meta.filename) {
  try {
    await run(offline, process.argv.slice(2));
  } catch (error) {
    console.error(error instanceof Error ? error.message : "运行失败");
    process.exitCode = 1;
  }
}
