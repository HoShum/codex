import { spawn } from "node:child_process";
import { notebook, type Notes } from "./02-tools.ts";

// 只有固定的字面量会被 Node 当作代码。摘要只是标准输入中的数据。
const checker = `
let summary="";
process.stdin.setEncoding("utf8");
process.stdin.on("data",chunk=>{summary+=chunk});
process.stdin.on("end",()=>{
 if (summary.trim() && summary.length<=120) console.log("长度合格");
 else {console.error("摘要为空或过长");process.exitCode=1}
});
`;
export type CheckEvent =
  | { kind: "start" }
  | { kind: "stdout" | "stderr"; text: string }
  | { kind: "close"; code: number | null; signal: NodeJS.Signals | null };

export function startCheck(notes: Notes) {
  const events: CheckEvent[] = [];
  const child = spawn(process.execPath, ["-e", checker], {
    shell: false,
    env: {},
    timeout: 5000,
  });
  let stdout = "",
    stderr = "";
  const done = new Promise<{
    code: number | null;
    stdout: string;
    stderr: string;
  }>((resolve, reject) => {
    child.once("error", reject);
    child.once("spawn", () => events.push({ kind: "start" }));
    child.stdout.setEncoding("utf8").on("data", (text: string) => {
      stdout += text;
      events.push({ kind: "stdout", text });
    });
    child.stderr.setEncoding("utf8").on("data", (text: string) => {
      stderr += text;
      events.push({ kind: "stderr", text });
    });
    // 取消时子进程可能已关闭输入流。
    child.stdin.once("error", (error: NodeJS.ErrnoException) => {
      if (error.code !== "EPIPE") reject(error);
    });
    child.once("close", (code, signal) => {
      events.push({ kind: "close", code, signal });
      resolve({ code, stdout, stderr });
    });
    child.stdin.end(notes.summary);
  });
  return { events, done, cancel: () => child.kill() };
}

if (process.argv[1] === import.meta.filename) {
  const notes = notebook();
  if (!process.argv.includes("--empty")) notes.summary = "北极星将于周五发布。";
  const check = startCheck(notes);
  console.log("后台已排队，前台可以继续检查来源");
  if (process.argv.includes("--cancel")) check.cancel();
  const result = await check.done;
  console.log(check.events);
  console.log("通过", result.code === 0);
}
