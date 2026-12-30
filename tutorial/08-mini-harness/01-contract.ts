// 一次模型调用只产生一个决定。工具调用的参数仍是未经验证的字符串。
export type Call = { kind: "call"; id: string; name: string; args: string };
export type Answer = { kind: "answer"; text: string };
export type Result = { ok: boolean; text: string };
export type Item =
  | { kind: "user"; text: string }
  | Call
  | { kind: "result"; id: string; result: Result };

export type Model = (history: readonly Item[]) => Promise<Call | Answer>;
export const task =
  "读取 project 笔记，把一句话发布摘要写入 summary，报告写入结果。";

// 导入此文件时不运行演示。
if (process.argv[1] === import.meta.filename) {
  const hello: Model = async () => ({
    kind: "answer",
    text: "尚未读取笔记，无法确认发布时间。",
  });
  console.log(await hello([{ kind: "user", text: task }]));
}
