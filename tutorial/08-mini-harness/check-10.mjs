import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { task } from "./01-contract.ts";
import { notebook, readProject } from "./02-tools.ts";
import { offline } from "./04-approval.ts";
import { journal, logged, recorded } from "./10-session.ts";

const dir = mkdtempSync(join(tmpdir(), "guide-10-"));
try {
  const path = join(dir, "one.jsonl");
  const user = { kind: "user", text: task };
  const log = journal(path);
  log.append(user);
  log.append(readProject);
  log.append({
    kind: "result",
    id: "c1",
    result: { ok: true, text: notebook().project },
  });
  const write = await logged(offline, journal(path))([user]);
  assert.equal(write.name, "write_note");
  console.log("三行后继续", write.id, write.name);
  await assert.rejects(logged(offline, journal(path))([user]), /结果未知/);
  console.log("四行后暂停", journal(path).restore().length);
  let sends = 0;
  const dispatch = recorded(async () => {
    sends++;
    return { ok: false, text: "本次未获许可" };
  }, log);
  await assert.rejects(dispatch({ ...write, args: "{}" }), /不符/);
  assert.equal(sends, 0);
  await dispatch(write);
  const answer = await logged(offline, log)([user]);
  const replay = await logged(
    async () => assert.fail("不应再请求模型"),
    journal(path),
  )([user]);
  assert.deepEqual(replay, answer);
  assert.equal(log.restore().length, 6);
  assert.equal(sends, 1);
  console.log("六行后复用", replay.text, "工具共执行", sends, "次");
} finally {
  rmSync(dir, { recursive: true, force: true });
}
