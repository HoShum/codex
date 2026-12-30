import { setTimeout as wait } from "node:timers/promises";
import { task, type Model } from "./01-contract.ts";
import { notebook } from "./02-tools.ts";
import type { Dispatch } from "./03-loop.ts";
import { guarded, offline } from "./04-approval.ts";
import { stream } from "./08-stream.ts";

// 只给适配器已确认可安全重试的一过性故障加这个类型。
export class TransientError extends Error {}

async function retry<T>(operation: () => Promise<T>, attempts: number) {
  if (!Number.isInteger(attempts) || attempts < 1 || attempts > 5) {
    throw new Error("总尝试次数须为 1 到 5 的整数");
  }
  for (let n = 1; ; n++) {
    try {
      return await operation();
    } catch (error) {
      if (!(error instanceof TransientError) || n >= attempts) throw error;
      await wait(10 * 2 ** (n - 1));
    }
  }
}

export function retryModel(model: Model, attempts = 3): Model {
  return (history) => retry(() => model(history), attempts);
}

export function retryReads(dispatch: Dispatch, attempts = 3): Dispatch {
  return (call) =>
    call.name === "read_note"
      ? retry(() => dispatch(call), attempts)
      : dispatch(call);
}

if (process.argv[1] === import.meta.filename) {
  let requests = 0;
  const model = retryModel(async (history) => {
    console.log("请求", ++requests);
    if (requests === 1) throw new TransientError("模拟建立连接失败");
    return offline(history);
  });
  const tools = retryReads(guarded(notebook(), async () => false));
  for await (const e of stream(task, model, tools)) {
    if (e.event === "item") console.log("决定", e.step, e.data.kind);
  }
}
