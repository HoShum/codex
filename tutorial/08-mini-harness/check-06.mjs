import assert from "node:assert/strict";
import { openAI, decode } from "./06-agent.ts";
import { notebook } from "./02-tools.ts";
import { loop } from "./03-loop.ts";
import { guarded } from "./04-approval.ts";
let requests = 0;
const local = openAI("offline-test", async (_url, init) => {
  const body = JSON.parse(init.body);
  const input = body.input;
  requests++;
  console.log(
    "第",
    requests,
    "次输入",
    input.map((i) => i.type ?? i.role),
  );
  assert.equal(body.parallel_tool_calls, false);
  assert.equal(body.store, false);
  if (requests === 1)
    return Response.json({
      status: "completed",
      output: [
        {
          type: "function_call",
          call_id: "server-9",
          name: "read_note",
          arguments: '{"id":"project"}',
        },
      ],
    });
  assert.equal(input.length, 3);
  assert.equal(input[1].call_id, input[2].call_id);
  const receipt = JSON.parse(input[2].output);
  assert.equal(receipt.text, notebook().project);
  return Response.json({
    status: "completed",
    output: [
      {
        type: "message",
        content: [
          { type: "output_text", text: "依据" },
          { type: "output_text", text: receipt.text },
        ],
      },
    ],
  });
});
const answer = await loop(
  "只读项目",
  local,
  guarded(notebook(), async () => assert.fail()),
);
assert.equal(answer, "依据\n" + notebook().project);
assert.equal(requests, 2);
console.log(answer);
assert.throws(
  () => decode({ status: "completed", output: [{}, {}] }),
  /只有一项/,
);
console.log("多项输出已拦截");
