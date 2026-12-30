import {
  lstatSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { notebook, type Notes } from "./02-tools.ts";
import { route } from "./07-commands.ts";

function references(prompt: string) {
  const files = new Set<keyof Notes>();
  for (const token of prompt.trim().split(/\s+/)) {
    if (!token.startsWith("@")) continue;
    if (token === "@project" || token === "@NOTES.md") files.add("project");
    else if (token === "@summary" || token === "@SUMMARY.md")
      files.add("summary");
    else throw new Error("未知引用，请用空格分隔 @NOTES.md 或 @SUMMARY.md");
  }
  return files;
}

const names = { project: "NOTES.md", summary: "SUMMARY.md" };

// 保留来源，引用内容不再进入命令解析器。
export function inject(prompt: string, notes: Notes): string {
  const files = [...references(prompt)].map((key) => {
    const content = notes[key];
    if (content.length > 2048) throw new Error("引用材料过长");
    return { source: names[key], role: "data", content };
  });
  return JSON.stringify({ task: prompt, files });
}

// 仅用于本课独占的练习目录。先核对引用，再读取固定文件名。
export function fromFiles(prompt: string, dir: string): string {
  const notes = { project: "", summary: "" };
  for (const key of references(prompt)) {
    const file = join(dir, names[key]);
    const stat = lstatSync(file);
    if (!stat.isFile() || stat.size > 8192)
      throw new Error("只接受小型普通文件");
    notes[key] = readFileSync(file, "utf8");
  }
  return inject(prompt, notes);
}

if (process.argv[1] === import.meta.filename) {
  const dir = mkdtempSync(join(tmpdir(), "mini-files-"));
  try {
    writeFileSync(join(dir, "NOTES.md"), notebook().project);
    writeFileSync(join(dir, "SUMMARY.md"), "历史草稿，待核实");
    const input = route(
      process.argv.slice(2).join(" ") || "/run 对比 @NOTES.md 和 @SUMMARY.md",
    );
    console.log(
      input.kind === "help" ? input.text : fromFiles(input.task, dir),
    );
  } finally {
    rmSync(dir, { recursive: true });
  }
}
