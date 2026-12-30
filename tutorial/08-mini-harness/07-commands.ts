import { task } from "./01-contract.ts";
import { notebook } from "./02-tools.ts";
import { loop } from "./03-loop.ts";
import { guarded, offline } from "./04-approval.ts";

type Route = { kind: "help"; text: string } | { kind: "run"; task: string };

// 路由只解释用户最外层的命令，不执行字符串中的代码。
export function route(line: string): Route {
  const text = line.trim();
  if (text === "/help") {
    return { kind: "help", text: "/help 查看帮助，/run 运行发布摘要练习" };
  }
  if (/^\/run(?:\s|$)/.test(text))
    return { kind: "run", task: text.slice(4).trimStart() || task };
  throw new Error("命令无效，请使用 /help 或 /run");
}

if (process.argv[1] === import.meta.filename) {
  const choice = route(process.argv.slice(2).join(" ") || "/help");
  if (choice.kind === "help") {
    console.log(choice.text);
  } else {
    const dispatch = guarded(notebook(), async () => false);
    console.log(await loop(choice.task, offline, dispatch));
  }
}
