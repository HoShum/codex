import { type Model, type Call } from "./01-contract.ts";
import { notebook, prepare, readProject, type Notes } from "./02-tools.ts";
import { loop, type Dispatch } from "./03-loop.ts";

// 仅实现固定版本、整型请求 ID、单工具的本地教学子集。
const version = "2025-06-18";
const tool = {
  name: "mcp_read_note",
  description: "读取内部项目笔记",
  inputSchema: {
    type: "object",
    properties: { id: { type: "string", enum: ["project"] } },
    required: ["id"],
    additionalProperties: false,
  },
};
type Params = Record<string, unknown>;
type Request = { jsonrpc: "2.0"; method: string; id?: number; params?: Params };

export function localService(notes: Notes) {
  let state: "new" | "waiting" | "ready" = "new";
  return (message: Request) => {
    const { id, method, params } = message;
    const error = (code: number, text: string) => ({
      jsonrpc: "2.0",
      id,
      error: { code, message: text },
    });
    const reply = <T>(result: T) => ({ jsonrpc: "2.0", id, result });
    if (id === undefined) {
      if (method === "notifications/initialized" && state === "waiting")
        state = "ready";
      return;
    }
    if (method === "initialize" && state === "new") {
      if (params?.protocolVersion !== version)
        return error(-32602, "版本不匹配");
      state = "waiting";
      return reply({
        protocolVersion: version,
        capabilities: { tools: {} },
        serverInfo: { name: "notes", version: "1.0" },
      });
    }
    if (state !== "ready") return error(-32000, "尚未初始化");
    if (method === "tools/list")
      return reply({ tools: [structuredClone(tool)] });
    if (method !== "tools/call") return error(-32601, "未知方法");
    if (params?.name !== tool.name) return error(-32602, "工具未注册");
    // 转换成步骤 2 的调用，服务端仍然检查参数。
    const call: Call = {
      ...readProject,
      args: JSON.stringify(params.arguments ?? null),
    };
    const plan = prepare(notes, call);
    const ok = plan.kind === "read";
    return reply({
      content: [{ type: "text", text: ok ? plan.run() : "只允许读取 project" }],
      isError: !ok,
    });
  };
}

export function connectMcp(notes: Notes) {
  const service = localService(notes);
  let id = 0;
  function request(method: string, params?: Params) {
    const response = service({ jsonrpc: "2.0", id: ++id, method, params });
    if (!response || response.id !== id) throw new Error("响应编号不匹配");
    if ("error" in response) throw new Error(response.error.message);
    return response.result;
  }
  const hello = request("initialize", {
    protocolVersion: version,
    capabilities: {},
    clientInfo: { name: "mini", version: "1.0" },
  });
  if (!("protocolVersion" in hello) || hello.protocolVersion !== version)
    throw new Error("握手失败");
  service({ jsonrpc: "2.0", method: "notifications/initialized" });
  const list = () => {
    const result = request("tools/list");
    if (!("tools" in result)) throw new Error("缺少工具表");
    return result.tools;
  };
  const registered = list();
  const dispatch: Dispatch = async (call) => {
    if (!registered.some((entry) => entry.name === call.name))
      return { ok: false, text: "工具未注册" };
    let args: unknown;
    try {
      args = JSON.parse(call.args);
    } catch {
      return { ok: false, text: "参数必须是 JSON" };
    }
    const result = request("tools/call", { name: call.name, arguments: args });
    if (!("content" in result)) throw new Error("工具返回格式不符");
    return { ok: !result.isError, text: result.content[0].text };
  };
  return { list, dispatch };
}

if (process.argv[1] === import.meta.filename) {
  const client = connectMcp(notebook());
  console.log(
    "已注册",
    client.list().map((entry) => entry.name),
  );
  const reader: Model = async (history) => {
    const last = history.at(-1);
    if (last?.kind === "result")
      return { kind: "answer", text: last.result.text };
    return {
      ...readProject,
      name: "mcp_read_note",
      args: process.argv.includes("--invalid")
        ? '{"id":"private"}'
        : readProject.args,
    };
  };
  console.log(await loop("请查项目笔记", reader, client.dispatch));
}
