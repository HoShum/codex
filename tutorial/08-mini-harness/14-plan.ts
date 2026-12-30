import { createInterface } from "node:readline/promises";
import { task, type Model } from "./01-contract.ts";
import { notebook, prepare, type Notes } from "./02-tools.ts";
import { loop, type Dispatch } from "./03-loop.ts";
import { offline, type Approve } from "./04-approval.ts";
import { retryModel, retryReads } from "./09-retry.ts";
import { policy } from "./11-policy.ts";
import { inject } from "./13-context.ts";

type Step = { title: string; status: "待办" | "完成" | "待确认" | "阻断" };

export async function plan(
  notes: Notes,
  ask: Approve,
  model: Model = offline,
  previewOnly = false,
) {
  const steps: Step[] = ["读取项目", "确认草稿", "写入摘要", "核对结果"].map(
    (title) => ({ title, status: "待办" }),
  );
  let cursor = 0;
  let draft = "";
  let source = "";
  const complete = () => {
    steps[cursor++].status = "完成";
  };
  const tools = policy(notes, "ask", async (preview) => {
    if (previewOnly) {
      steps[cursor].status = "待确认";
      return false;
    }
    const approved = await ask(preview);
    if (approved) complete();
    return approved;
  });

  const dispatch: Dispatch = async (call) => {
    const action = prepare(notes, call);
    if (action.kind === "invalid") throw new Error(action.reason);
    if (cursor === 0 && action.kind === "read") {
      const read = await tools(call);
      if (!read.ok) throw new Error(read.text);
      source = read.text;
      complete();
      return read;
    }
    if (cursor !== 1 || action.kind !== "write")
      throw new Error("动作超出当前计划");
    if (notes.project !== source) throw new Error("原始笔记已变化");
    draft = action.preview;
    const saved = await tools(call);
    if (!saved.ok)
      throw new Error(previewOnly ? "计划模式，仅展示草稿" : saved.text);
    complete();
    return saved;
  };

  try {
    const prompt = inject(task + " @project", notes);
    const answer = await loop(prompt, retryModel(model), retryReads(dispatch));
    if (cursor !== 3) throw new Error("模型提前停止");
    if (notes.summary !== draft) throw new Error("回读与草稿不一致");
    complete();
    return { steps, draft, answer };
  } catch (error) {
    if (steps[cursor].status === "待确认") return { steps, draft };
    steps[cursor].status = "阻断";
    return {
      steps,
      draft,
      error: error instanceof Error ? error.message : "运行失败",
    };
  }
}

if (process.argv[1] === import.meta.filename) {
  const ask: Approve = async (preview) => {
    const question = `拟写入“${preview}”，要保存到 summary 吗？[y/N] `;
    if (!process.argv.includes("--ask")) {
      console.log(question);
      return process.argv.includes("--approve");
    }
    const cli = createInterface({
      input: process.stdin,
      output: process.stdout,
    });
    try {
      return (await cli.question(question)).trim().toLowerCase() === "y";
    } finally {
      cli.close();
    }
  };
  const notes = notebook();
  console.log(await plan(notes, ask, offline, process.argv.includes("--plan")));
  console.log("summary =", JSON.stringify(notes.summary));
}
