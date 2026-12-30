import { type Model } from "./01-contract.ts";
import { notebook, readProject, type Notes } from "./02-tools.ts";
import { loop } from "./03-loop.ts";
import { guarded } from "./04-approval.ts";

type Role = "schedule" | "audience";

// 每位调查者有自己的笔记副本、模型历史、调用编号集合与两步预算。
export async function investigateOne(notes: Notes, role: Role) {
  const local = structuredClone(notes);
  const model: Model = async (history) => {
    const last = history.at(-1);
    if (last?.kind !== "result") return { ...readProject };
    if (!last.result.ok) throw new Error(last.result.text);
    const [name, release, audience, extra] = last.result.text
      .split(" · ")
      .map((part) => part.trim());
    if (extra !== undefined) throw new Error("无法识别笔记格式");
    const text =
      role === "schedule" && name && release
        ? name + "将于" + release
        : role === "audience"
          ? audience
          : "";
    if (!text?.trim()) throw new Error(role + " 缺少证据");
    return { kind: "answer", text };
  };
  const read = guarded(local, async () => false);
  const text = await loop(
    role === "schedule" ? "核对日程" : "核对受众",
    model,
    read,
    2,
  );
  return { role, source: "project", text };
}

export async function investigate(notes: Notes) {
  const original = notes.project;
  const settled = await Promise.allSettled([
    investigateOne(notes, "schedule"),
    investigateOne(notes, "audience"),
  ]);
  const evidence = settled.map((result) => {
    if (result.status === "rejected") throw result.reason;
    return result.value;
  });
  if (notes.project !== original) throw new Error("原文已更新，请重新调查");
  const [schedule, audience] = evidence;
  return { summary: `${schedule.text}（${audience.text}）。`, evidence };
}

if (process.argv[1] === import.meta.filename) {
  const notes = notebook();
  if (process.argv.includes("--missing"))
    notes.project = "北极星 · 周五 18:00 发布";
  try {
    console.log(await investigate(notes));
  } catch (error) {
    console.log((error as Error).message);
  }
  console.log("父任务仍未写入", notes.summary === "");
}
