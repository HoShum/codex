import assert from "node:assert/strict";
import { task } from "./01-contract.ts";
import { route } from "./07-commands.ts";
import { loop } from "./03-loop.ts";
let modelCalls = 0;
async function runLine(line) {
  const choice = route(line);
  if (choice.kind === "help") return choice.text;
  return loop(
    choice.task,
    async (h) => {
      modelCalls++;
      return { kind: "answer", text: h[0].text };
    },
    async () => assert.fail("本实验不应使用工具"),
  );
}
assert.match(await runLine("  /help\n"), /查看帮助/);
assert.equal(modelCalls, 0);
console.log("帮助用到的模型请求", modelCalls);
assert.equal(await runLine("/run"), task);
const text = await runLine("/run\t请保留  /help 和 /run");
assert.equal(text, "请保留  /help 和 /run");
console.log("模型收到的文字", JSON.stringify(text));
for (const input of [
  "/runbook",
  "/run-quiet",
  "请解释 /run",
  "/help now",
  "",
]) {
  await assert.rejects(runLine(input), /命令无效/);
}
assert.equal(modelCalls, 2);
console.log("两项合法任务、五条无效输入，模型总请求", modelCalls);
