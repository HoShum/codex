import { TransformStream } from "node:stream/web";
import type { Answer, Call, Model, Result } from "./01-contract.ts";
import { notebook } from "./02-tools.ts";
import { loop, type Dispatch } from "./03-loop.ts";
import { guarded, offline } from "./04-approval.ts";
import { route } from "./07-commands.ts";

export type AgentEvent = { step: number } & (
  | { event: "delta"; data: string }
  | { event: "item"; data: Call | Answer }
  | { event: "result"; data: Result & { id: string } }
  | { event: "done"; data: string }
);

export async function* stream(
  task: string,
  model: Model,
  dispatch: Dispatch,
  maxSteps = 6,
): AsyncGenerator<AgentEvent> {
  const pipe = new TransformStream<AgentEvent, AgentEvent>();
  const writer = pipe.writable.getWriter();
  let step = 0;

  const observe: Model = async (history) => {
    step++;
    const item = await model(history);
    // 离线模拟分片。只给界面显示，循环始终接收完整决定。
    const chars = [...(item.kind === "call" ? item.args : item.text)];
    for (let i = 0; i < chars.length; i += 8) {
      await writer.write({
        step,
        event: "delta",
        data: chars.slice(i, i + 8).join(""),
      });
    }
    await writer.write({ step, event: "item", data: structuredClone(item) });
    return item;
  };
  const execute: Dispatch = async (call) => {
    const result = await dispatch(call);
    await writer.write({
      step,
      event: "result",
      data: { id: call.id, ...result },
    });
    return result;
  };

  // 生产和消费同时开始。否则写端可能一直等待读端取走首条消息。
  async function produce() {
    try {
      const answer = await loop(task, observe, execute, maxSteps);
      await writer.write({ step, event: "done", data: answer });
      await writer.close();
    } catch (error) {
      await writer.abort(error);
    }
  }
  void produce();
  yield* pipe.readable;
}

if (process.argv[1] === import.meta.filename) {
  const input = route("/run");
  if (input.kind === "run") {
    const dispatch = guarded(notebook(), async () => false);
    for await (const event of stream(input.task, offline, dispatch)) {
      console.log(JSON.stringify(event));
    }
  }
}
