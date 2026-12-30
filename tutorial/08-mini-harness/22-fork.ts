import { type Item, task } from "./01-contract.ts";
import { notebook, readProject } from "./02-tools.ts";
import { guarded } from "./04-approval.ts";
import { snapshot, type Snapshot } from "./16-rewind.ts";

// 调用者持有分支，可以继续修改它。每次分叉都在完整的历史边界。
export function fork(parent: Snapshot) {
  return snapshot(parent.notes, parent.history);
}

// 旁问只返回回答。把本次读取放在独立的临时历史里，随后丢弃。
export async function btw(parent: Snapshot, question: string) {
  const branch = fork(parent);
  if (/上个问题|上次任务/.test(question)) {
    const previous = branch.history.findLast((item) => item.kind === "user");
    return previous?.text ?? "主线上尚无问题";
  }
  if (!/项目|笔记|project|发布/i.test(question))
    return "本例只支持查看项目笔记或上个问题";
  const user: Item = { kind: "user", text: question };
  const result = await guarded(branch.notes, async () => false)(readProject);
  branch.history.push(user, readProject, {
    kind: "result",
    id: readProject.id,
    result,
  });
  return result.text;
}

if (process.argv[1] === import.meta.filename) {
  const parent = snapshot(notebook(), [{ kind: "user", text: task }]);
  console.log("/btw", await btw(parent, "项目笔记写了什么？"));
  console.log("/btw", await btw(parent, "上个问题是什么？"));
  const branch = fork(parent);
  const write = {
    kind: "call",
    name: "write_note",
    id: "w1",
    args: '{"id":"summary","text":"分支草稿"}',
  } as const;
  const dispatch = guarded(
    branch.notes,
    async () => !process.argv.includes("--deny"),
  );
  const result = await dispatch(write);
  branch.history.push({ kind: "user", text: "准备分支草稿" }, write, {
    kind: "result",
    id: write.id,
    result,
  });
  console.log(
    "分支",
    result.text,
    JSON.stringify(branch.notes.summary),
    branch.history.length,
  );
  console.log(
    "主线",
    JSON.stringify(parent.notes.summary),
    parent.history.length,
  );
}
