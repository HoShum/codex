import { type Item, task } from "./01-contract.ts";
import { notebook, readProject } from "./02-tools.ts";
import { guarded } from "./04-approval.ts";
import { checkHistory } from "./16-rewind.ts";

// 一个 user 到下一个 user 之前算一轮。只在轮次边界切分。
export function compact(history: readonly Item[], keep = 1) {
  if (!Number.isSafeInteger(keep) || keep < 1) throw new Error("至少保留一轮");
  checkHistory(history);
  const starts = history.flatMap((item, i) =>
    item.kind === "user" ? [i] : [],
  );
  const cut = starts.at(-keep) ?? 0;
  const items = structuredClone(history.slice(cut));
  if (!cut) return { summary: "", items };

  let succeeded = 0,
    failed = 0,
    last = "";
  for (let i = 0; i < cut; i++) {
    const item = history[i];
    if (item.kind !== "result") continue;
    const call = history[i - 1];
    if (call.kind !== "call") throw new Error("没有配对的调用");
    if (item.result.ok) succeeded++;
    else failed++;
    const excerpt = Array.from(item.result.text).slice(0, 48).join("");
    last = `最后一项来自 ${call.name}（${item.result.ok ? "成功" : "失败"}），摘录「${excerpt}」`;
  }
  const summary = `已折叠 ${starts.length - keep} 轮，工具成功 ${succeeded} 次，失败 ${failed} 次。${last}`;
  return { summary, items };
}

if (process.argv[1] === import.meta.filename) {
  const history: Item[] = [{ kind: "user", text: task }];
  const dispatch = guarded(notebook(), async () => false);
  history.push(readProject, {
    kind: "result",
    id: readProject.id,
    result: await dispatch(readProject),
  });
  history.push({ kind: "user", text: "保留项目名，准备一条摘要。" });
  const view = compact(history, process.argv.includes("--all") ? 2 : 1);
  console.log("原始条数", history.length, "保留条数", view.items.length);
  console.log(view.summary || "无需压缩");
}
