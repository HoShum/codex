// 从课程数据生成 Markdown 讲义和离线资源。需要 Node.js 24 和 Python 3 标准库。
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { runInNewContext } from "node:vm";

import {
  assemble,
  collectExperiments,
  starterZips,
  sourceGuide,
  workbook,
} from "./compile-workshop.mjs";
import { labs } from "./08-mini-harness/experiment.mjs";
await import("./08-mini-harness/build-demo.mjs");
const course = import.meta.dirname;
const revision = "cfbdbdcc4a6308425c91e70d30fca332f1bdd530";
const github = `https://github.com/HoShum/codex/blob/${revision}`;
const read = (path) => readFileSync(path, "utf8").replaceAll("\r\n", "\n");
const number = (i) => String(i).padStart(2, "0");
const modules = readdirSync(course, { withFileTypes: true })
  .filter((entry) => entry.isDirectory() && /^0[1-8]-/.test(entry.name))
  .map((entry) => entry.name)
  .sort();
assert.equal(modules.length, 8);
modules.forEach((name, i) => assert.ok(name.startsWith(number(i + 1))));

// 页面直接引用普通脚本。构建时读取同一份数据，避免维护第二套课程文案。
const window = { lessons: [] };
function load(script) {
  runInNewContext(read(join(course, script)), { window }, { filename: script });
}
for (const name of modules.slice(0, 6)) load(`${name}/lesson.js`);
load(`${modules[6]}/source.js`);
load("07-source/cases.js");
load("07-source/boundaries.js");
load("shared/labs.js");
for (const name of modules.slice(0, 6)) load(name + "/labs.js");

let repo = course;
while (!existsSync(join(repo, "codex-rs"))) {
  assert.notEqual(repo, dirname(repo), "未找到仓库中的 codex-rs 目录");
  repo = dirname(repo);
}
const lines = (path) => read(join(repo, path)).split("\n");
assert.equal(window.sourceTour.length, 11);
const extra = [...window.sourceCases, ...window.boundaryCases];
assert.equal(extra.length, 16);
const branches = JSON.parse(read(join(course, "07-source/branches.json")));
const stations = [...window.sourceTour, ...extra];
for (const { path, start, code, focus } of [...stations, ...branches]) {
  if (focus)
    assert.ok(
      focus.length &&
        focus.every((n) => n >= start && n < start + code.split("\n").length),
      path + " 高亮越界",
    );
  assert.ok(start >= 1 && code.trim() && path.startsWith("codex-rs/"));
  const excerpt = lines(path).slice(
    start - 1,
    start - 1 + code.split("\n").length,
  );
  assert.equal(
    excerpt.join("\n"),
    code,
    `请重新核对源码摘录 ${path}#L${start}`,
  );
}
const sourceLines = {};
function sourceLink([path, symbol]) {
  const key = `${path}#${symbol}`;
  assert.match(symbol, /^\w+$/);
  const definition = new RegExp(
    `^\\s*(?:pub(?:\\([^)]*\\))?\\s+)?(?:async\\s+)?(?:fn|struct|enum)\\s+${symbol}\\b`,
  );
  const matches = lines(path).flatMap((line, i) =>
    definition.test(line) ? [i + 1] : [],
  );
  assert.equal(matches.length, 1, `找不到唯一定义 ${key}`);
  const [line] = matches;
  sourceLines[key] = line;
  return `- [\`${symbol}\` · ${path} 第 ${line} 行](${github}/${path}#L${line})`;
}

function sectionNotes(i, section, index, traceNumber) {
  const { heading, paragraphs, table, check, trace } = section;
  const body = [`## ${number(index + 1)} · ${heading}`, ...paragraphs];
  if (table) {
    const [head, ...rows] = table;
    assert.ok(
      head.length > 1 && rows.every((row) => row.length === head.length),
      heading,
    );
    const line = (row) =>
      "| " +
      row.map((s) => String(s).replaceAll("|", "\\|")).join(" | ") +
      " |";
    body.push(
      "<!-- prettier-ignore -->\n" +
        [line(head), line(head.map(() => "---")), ...rows.map(line)].join("\n"),
    );
  }
  if (trace) {
    const { actors, frames, title } = trace;
    assert.equal(actors.length, 4);
    assert.ok(frames.length >= 5);
    body.push(
      `### [时序动画 · ${title}](../index.html#${i}/trace${traceNumber})`,
    );
    for (const [j, [from, to, action, state, detail]] of frames.entries()) {
      assert.ok(actors[from] && actors[to] && action && state && detail, title);
      body.push(
        `${j + 1}. **${actors[from]} → ${actors[to]} · ${action}**　${detail}（${actors[to]} · ${state}）`,
      );
    }
  }
  for (const [k, activity] of window.activities[i].entries()) {
    if (activity.after === index + 1)
      body.push(
        `### [动手实验 · ${activity.title}](../index.html#${i}/lab${k + 1})`,
        activity.exercise,
      );
  }
  if (check) {
    assert.equal(check.length, 2);
    body.push(
      "**想一想**　" + check[0],
      "<details>\n<summary>展开推导</summary>",
      check[1],
      "</details>",
    );
  }
  return body;
}
function handout(i) {
  const { title, intro, steps, sections, quiz, refs } = window.lessons[i];
  const link = `../index.html#${i}`;
  const option = (text, n) => `${String.fromCharCode(65 + n)}. ${text}`;
  assert.ok(quiz.options[quiz.correct], `第 ${i} 课缺少正确选项`);
  assert.equal(window.activities[i].length, 3);
  assert.ok(
    window.activities[i].every(
      (a) =>
        a.after > 0 &&
        a.after <= sections.length &&
        a.exercise &&
        a.title &&
        a.run,
    ),
  );
  assert.equal(sections.filter((s) => s.trace).length, 2);
  let trace = 0;
  return (
    [
      `# ${number(i)} · ${title}`,
      `[返回动画课程](${link})`,
      intro,
      "## 跟着动画走一遍",
      steps
        .map(([action, detail], j) => `${j + 1}. **${action}**　${detail}`)
        .join("\n"),
      ...sections.flatMap((s, j) =>
        sectionNotes(i, s, j, s.trace ? ++trace : null),
      ),
      "## 自测",
      quiz.question,
      quiz.options.map((text, j) => `- ${option(text, j)}`).join("\n"),
      "<details>\n<summary>查看答案与解析</summary>",
      `**${option(quiz.options[quiz.correct], quiz.correct)}**`,
      quiz.why,
      "</details>",
      "## 对照 Codex 源码",
      refs.map(sourceLink).join("\n"),
      `[继续学习第 ${i + 1} 课](../${modules[i]}/README.md)`,
    ].join("\n\n") + "\n"
  );
}

const mini = join(course, modules[7]);
// 只收录示例源码、测试、说明和清单，跳过本地依赖与运行时配置。
const miniFiles = Object.fromEntries(
  readdirSync(mini, { withFileTypes: true })
    .filter(
      (entry) =>
        entry.isFile() &&
        /^(?:.+\.ts|README\.md|runtime\.md|extensions\.md|capstone\.md|package\.json)$/.test(
          entry.name,
        ),
    )
    .map((entry) => entry.name)
    .sort()
    .map((name) => [name, read(join(mini, name))]),
);
assert.ok(miniFiles["README.md"] && miniFiles["package.json"]);
const stageFiles = Object.keys(miniFiles).filter((f) =>
  /^\d\d-[a-z]+\.ts$/.test(f),
);
assert.equal(stageFiles.length, 23);
const notes8 =
  ["README.md", "runtime.md", "extensions.md", "capstone.md"]
    .map((name) => miniFiles[name].trim())
    .join("\n\n") + "\n";
const steps = notes8.split(/^## \d+ · /m).slice(1);
assert.equal(steps.length, stageFiles.length);
const stepTitles = steps.map((s) => s.split("\n")[0]);
const stepData = steps.map((s, i) => {
  const body = s.slice(s.indexOf("**动手任务**"));
  assert.ok(
    body.startsWith("**动手任务**") && body.includes("node " + stageFiles[i]),
    stageFiles[i],
  );
  return body;
});

// 只运行固定的离线教学入口。回放面板展示构建时的真实输出。
const guides = assemble(mini, miniFiles, stageFiles);
const exercises = await collectExperiments(labs, stageFiles, miniFiles);
const starters = starterZips(guides, stageFiles, miniFiles);
const nodeExamples = stageFiles.map((file, i) => {
  assert.ok(file.startsWith(number(i + 1) + "-"));
  const variants = {
    4: ["", "--approve"],
    5: ["", "--approve"],
    6: ["", "--approve"],
    7: ["", "/run"],
    14: ["", "--plan", "--approve"],
    16: ["", "--conflict"],
    17: ["", "--all"],
    18: ["", "review"],
    19: ["", "--invalid"],
    20: ["", "--empty"],
    21: ["", "--missing"],
    22: ["", "--deny"],
    23: [
      "",
      "--approve",
      "--approve --retry",
      "--approve --conflict --undo",
      "--approve --undo",
    ],
  };
  return (variants[i + 1] ?? [""]).map((flags) => {
    const args = [file, ...flags.split(" ").filter(Boolean)];
    const output =
      flags === ""
        ? guides[i].sample
        : execFileSync(process.execPath, args, {
            cwd: mini,
            encoding: "utf8",
            timeout: 12000,
            env: { PATH: process.env.PATH, NO_COLOR: "1" },
          }).trim();
    assert.ok(output, file);
    return { command: "node " + args.join(" "), output };
  });
});
const extraNotes = sourceGuide(stations, branches, github);
const workbookNotes = workbook(
  guides,
  exercises,
  miniFiles,
  stageFiles,
  stepTitles,
  stepData,
  notes8,
);
writeFileSync(join(mini, "workbook.md"), workbookNotes);
writeFileSync(join(course, modules[6], "cases.md"), extraNotes);
const handouts = [
  null,
  ...modules.slice(0, 6).map((_, index) => handout(index + 1)),
  read(join(course, modules[6], "README.md")) + "\n" + extraNotes,
  workbookNotes.replaceAll("<!-- prettier-ignore -->\n", "") +
    "\n# 补充练习与排错\n\n" +
    notes8,
];

// 指定条目元数据以免每次构建仅因时间戳变化而改动 ZIP。
const standaloneReadme = miniFiles["README.md"]
  .replace("[上一模块](../07-source/README.md)", "上一模块的源码走读")
  .replaceAll("../../codex-rs/", github + "/codex-rs/")
  .replace(
    "如果你已经检出仓库，可以从仓库根目录运行以下命令，先体验基础循环。",
    "解压后进入含有 06-agent.ts 的目录，执行以下命令。",
  )
  .replace("cd tutorial/08-mini-harness\n", "")
  .replace(/如果使用本仓库已经安装好的 TypeScript[\s\S]*?\n\| 现象/, "| 现象");
const included = { "workbook.md": workbookNotes };
for (const name of [
  "experiment",
  "lab-core",
  "lab-runtime",
  "lab-extensions",
  "lab-release",
]) {
  const f = name + ".mjs";
  included[f] = read(join(mini, f));
}
for (const [i, g] of guides.entries())
  included["check-" + number(i + 1) + ".mjs"] = g.probe + "\n";
const archive = execFileSync(
  "python3",
  [
    "-c",
    `
from io import BytesIO
from zipfile import ZipFile, ZipInfo, ZIP_DEFLATED
import json, sys
buffer = BytesIO()
with ZipFile(buffer, "w") as out:
    for name, text in json.load(sys.stdin.buffer).items():
        info = ZipInfo(name)
        info.create_system = 3
        info.external_attr = 0o100644 << 16
        out.writestr(info, text, compress_type=ZIP_DEFLATED)
sys.stdout.buffer.write(buffer.getvalue())
`,
  ],
  {
    input: JSON.stringify({
      ...miniFiles,
      ...included,
      "README.md": standaloneReadme,
    }),
  },
);
const miniZip = `data:application/zip;base64,${archive.toString("base64")}`;
const data = {
  branches,
  guides,
  starters,
  exercises,
  sourceLines,
  miniFiles,
  handouts,
  miniZip,
  nodeExamples,
  stageFiles,
  stepTitles,
  stepData,
};
const script = Object.entries(data)
  .map(
    ([key, value]) =>
      `// prettier-ignore\nwindow.${key} = ${JSON.stringify(value)};\n`,
  )
  .join("");
for (let i = 1; i <= 6; i++) {
  writeFileSync(join(course, modules[i - 1], "README.md"), handouts[i]);
}
writeFileSync(
  join(course, "shared/files.js"),
  "// 由 build.mjs 生成，请修改对应的课程源文件。\n" + script,
);
console.log(
  `已按顺序运行 23 个入口与验收脚本，实测 ${exercises.reduce((a, e) => a + e.runs.flat().length, 0)} 组实验，核对 54 段摘录和 ${Object.keys(sourceLines).length} 个源码位置，生成 8 份讲义和实战压缩包。`,
);
