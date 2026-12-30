import assert from "node:assert/strict";
import { notebook } from "./02-tools.ts";
import { localService, connectMcp } from "./19-mcp.ts";

const notes = notebook();
const send = localService(notes);
const rpc = (id, method, params) =>
  send({ jsonrpc: "2.0", id, method, params });
const hello = rpc(1, "initialize", {
  protocolVersion: "2025-06-18",
  capabilities: {},
  clientInfo: { name: "guide", version: "1.0" },
});
assert.ok(hello.result.capabilities.tools);
const early = rpc(2, "tools/list");
assert.equal(early.error.code, -32000);
assert.equal(
  send({ jsonrpc: "2.0", method: "notifications/initialized" }),
  undefined,
);
const name = rpc(3, "tools/list").result.tools[0].name;
assert.equal(rpc(4, "unknown").error.code, -32601);
console.log("确认前", early.error.message, "确认后", name);

const client = connectMcp(notes);
const read = (id) =>
  client.dispatch({
    kind: "call",
    id: "c1",
    name,
    args: JSON.stringify({ id }),
  });
const good = await read("project");
const denied = await read("private");
assert.deepEqual(good, { ok: true, text: notes.project });
assert.equal(denied.ok, false);
console.log("业务结果", good.ok, denied.ok, denied.text);
