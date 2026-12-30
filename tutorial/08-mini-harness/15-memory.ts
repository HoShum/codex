import {
  existsSync,
  mkdtempSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// 用户只授权持久化一项偏好。不能拿 key 拼路径。
export type Preference = {
  key: string;
  value: string;
  source: string;
  expiresAt: number;
};

function validate(entry: Preference) {
  if (
    entry?.key !== "style" ||
    !Number.isSafeInteger(entry.expiresAt) ||
    [entry.source, entry.value].some(
      (s) => typeof s !== "string" || !s.trim() || s.length > 80,
    )
  )
    throw new Error("只接受有来源、有效期限的短格式偏好");
}

export function memory(dir: string) {
  const path = join(dir, "style.json");
  return {
    save(entry: Preference, consent: boolean, now = Date.now()) {
      if (consent !== true) return false;
      validate(entry);
      const { key, value, source, expiresAt } = entry;
      if (expiresAt <= now) return false;
      // 在同一个私有目录先写完整文件，再替换旧值。只保存选中的字段。
      writeFileSync(
        path + ".tmp",
        JSON.stringify({ key, value, source, expiresAt }),
        { mode: 0o600 },
      );
      renameSync(path + ".tmp", path);
      return true;
    },
    recall(key: string, now = Date.now()): Preference | undefined {
      if (key !== "style" || !existsSync(path)) return;
      const saved = JSON.parse(readFileSync(path, "utf8"));
      validate(saved);
      if (saved.expiresAt > now) return saved;
    },
    forget() {
      rmSync(path, { force: true });
    },
  };
}

if (process.argv[1] === import.meta.filename) {
  const dir = mkdtempSync(join(tmpdir(), "mini-memory-"));
  try {
    const now = Date.now();
    const preference = {
      key: "style",
      value: "一句话",
      source: "用户选择",
      expiresAt: now + 60000,
    };
    console.log(
      "保存",
      memory(dir).save(preference, process.argv.includes("--remember"), now),
    );
    const reopened = memory(dir);
    console.log("重新打开", reopened.recall("style", now)?.value ?? "无");
    console.log("一分钟后", reopened.recall("style", now + 60000) ?? "无");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
