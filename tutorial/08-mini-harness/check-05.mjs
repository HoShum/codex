import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
for (const args of [
  [],
  ["--approve", "--max-steps=1"],
  ["--approve", "--max-steps=2"],
  ["--approve", "--max-steps=3"],
]) {
  const result = spawnSync(process.execPath, ["05-events.ts", ...args], {
    encoding: "utf8",
  });
  const rows = result.stdout
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line));
  const limit = args.length ? Number(args[1].split("=")[1]) : 6;
  const state = rows.at(-1);
  assert.equal(state.event, "state");
  assert.equal(result.status, limit < 3 ? 1 : 0);
  assert.equal(
    Boolean(state.data.summary),
    args.includes("--approve") && limit >= 2,
  );
  assert.equal(
    rows.some((e) => e.event === "answer"),
    limit >= 3,
  );
  console.log(
    args.join(" ") || "默认拒绝",
    "退出码",
    result.status,
    "顺序",
    rows.map((e) => e.event).join("→"),
    "摘要",
    JSON.stringify(state.data.summary),
  );
}
