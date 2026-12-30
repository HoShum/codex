import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
const number = (n) => String(n).padStart(2, "0");
const fence = (lang, body) =>
  "\x60\x60\x60" + lang + "\n" + body + "\n\x60\x60\x60";
const readJson = (file) => JSON.parse(readFileSync(file, "utf8"));
const detail = (title, text) =>
  "<details>\n<summary>" + title + "</summary>\n\n" + text + "\n\n</details>";
const nonempty = (s) => typeof s === "string" && s.trim().length > 0;
const head = (name, words) => ["### " + name, ...words];

// The numbered files use named imports and standalone exported declarations.
// Validate both ends and the ordering while building the dependency explorer.
function importsOf(file, stages, files) {
  const refs = [];
  for (const [i, line] of files[file].split("\n").entries()) {
    if (!line.includes('from "./')) continue;
    const match = line.match(
      /^import (?:type )?\{ (.+) \} from "\.\/(.+\.ts)";$/,
    );
    assert.ok(match, file + " 无法识别导入行 " + line);
    const [, items, path] = match;
    const index = stages.indexOf(path);
    assert.ok(
      index >= 0 && index < stages.indexOf(file),
      file + " 只能引用已经写过的步骤",
    );
    const lines = files[path].split("\n");
    for (const item of items.split(", ")) {
      const name = item.replace(/^type /, "");
      assert.match(name, /^\w+$/);
      const definition = lines.findIndex((s) =>
        new RegExp(
          "^export (?:async )?(?:function\\*?|const|class|type) " +
            name +
            "\\b",
        ).test(s),
      );
      assert.ok(definition >= 0, file + " 找不到 " + path + " 的 " + name);
      refs.push({
        name,
        step: index + 1,
        at: i + 1,
        definition: definition + 1,
      });
    }
  }
  return refs;
}

// Check each lesson against only the files taught so far.
export function assemble(mini, files, stages) {
  const dir = mkdtempSync(join(tmpdir(), "mini-workbook-"));
  try {
    const manifest = JSON.stringify({ private: true, type: "module" }) + "\n";
    writeFileSync(join(dir, "package.json"), manifest);
    return stages.map((file, i) => {
      const guide = readJson(join(mini, "guides", number(i + 1) + ".json"));
      guide.imports = importsOf(file, stages, files);
      const probe = "check-" + number(i + 1) + ".mjs";
      guide.probe = readFileSync(join(mini, probe), "utf8").trimEnd();
      const lines = files[file].split("\n");
      assert.equal(lines.pop(), "", file + " 末尾缺少换行");
      let offset = 0;
      const copied = [];
      assert.ok(guide.chunks.length >= 3 && guide.challenge.length === 2, file);
      for (const chunk of guide.chunks) {
        const { before, after, end, title } = chunk;
        assert.ok(
          title &&
            end > offset &&
            end <= lines.length &&
            before.length &&
            after.length,
          file + " 分段有误",
        );
        chunk.start = offset + 1;
        const slice = lines.slice(offset, end);
        assert.ok(slice.some(nonempty), file);
        copied.push(...slice);
        offset = end;
      }
      const rebuilt = copied.join("\n") + "\n";
      assert.equal(rebuilt, files[file], file + " 分段未覆盖全文");
      writeFileSync(join(dir, file), rebuilt);
      const args = {
        cwd: dir,
        env: { PATH: process.env.PATH, NO_COLOR: "1" },
        encoding: "utf8",
        timeout: 15000,
      };
      guide.sample = execFileSync(process.execPath, [file], args).trim();
      assert.ok(nonempty(guide.sample), file);
      writeFileSync(join(dir, probe), guide.probe + "\n");
      guide.output = execFileSync(process.execPath, [probe], args).trim();
      assert.ok(nonempty(guide.output), file);
      return guide;
    });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

// Derive each possible answer from actual runs, retaining the location of
// alternative scenarios for the reader to reproduce their prediction.
function prediction([question, target, field = 2], runs) {
  const options = new Map();
  runs.forEach((row, a) =>
    row.forEach((frames, b) => {
      const index =
        typeof target === "string"
          ? frames.findIndex((f) => f[1] === target)
          : frames.length + target;
      assert.ok(index > 0 && index < frames.length, question);
      const answer = frames[index][field];
      if (!options.has(answer)) options.set(answer, []);
      options.get(answer).push([a, b, index]);
    }),
  );
  assert.ok(options.size >= 2, question);
  return {
    question,
    options: [...options].sort(([a], [b]) => a.localeCompare(b, "zh-CN")),
  };
}

export async function collectExperiments(labs, stages, files) {
  const questions = readJson(
    join(import.meta.dirname, "08-mini-harness", "predictions.json"),
  );
  assert.equal(questions.length, stages.length);
  assert.equal(labs.length, stages.length);
  const examples = [];
  for (const [i, { title, task, controls, run }] of labs.entries()) {
    const file = stages[i],
      n = files[file].split("\n").length - 1;
    assert.ok(
      nonempty(title) &&
        nonempty(task) &&
        controls.length === 2 &&
        controls.every((c) => c.length >= 3 && c.every(nonempty)),
      file,
    );
    const runs = [];
    for (let a = 0; a < controls[0].length - 1; a++) {
      runs[a] = [];
      for (let b = 0; b < controls[1].length - 1; b++) {
        const frames = await run(a, b);
        const label = file + " 组合 " + a + " " + b;
        assert.ok(frames.length >= 3, label);
        for (const [line, ...words] of frames)
          assert.ok(
            Number.isInteger(line) &&
              line >= 1 &&
              line <= n &&
              words.length === 3 &&
              words.every(nonempty),
            label + " 第 " + line + " 行",
          );
        runs[a][b] = frames;
      }
    }
    examples.push({
      title,
      task,
      controls,
      runs,
      prediction: prediction(questions[i], runs),
    });
  }
  return examples;
}

export function sourceGuide(stations, branches, github) {
  assert.equal(stations.length, branches.length);
  const excerpt = (t) => [
    "[`" +
      t.path +
      "` · 第 " +
      t.start +
      " 行](" +
      github +
      "/" +
      t.path +
      "#L" +
      t.start +
      ")",
    fence("rust", t.code),
  ];
  return (
    [
      "# 拆解 Codex · 27 站双片段走读",
      "[回到走读路线](README.md)",
      "每站先看第一处高亮代码，再找关联的调用者、下游实现或失败分支。以下路径是按给定输入手工推演的关键节点，行号指向对应片段，并非 Rust 运行时跟踪记录。",
      ...stations.flatMap((t, i) => {
        const alt = branches[i];
        assert.equal(alt.cases.length, 2);
        return [
          "## " + number(i + 1) + " · " + t.title,
          t.lead,
          ...excerpt(t),
          ...t.explain,
          "### " + alt.title,
          ...excerpt(alt),
          ...alt.explain,
          ...alt.cases.flatMap(([label, ...frames]) => [
            "#### 推演 · " + label,
            frames
              .map(([line, state, why], j) => {
                const source = [t, alt].find(
                  (s) =>
                    line >= s.start &&
                    line < s.start + s.code.split("\n").length,
                );
                assert.ok(
                  source && nonempty(state) && nonempty(why),
                  t.title + " 路径有误",
                );
                return (
                  j +
                  1 +
                  ". [" +
                  source.path.split("/").pop() +
                  " L" +
                  line +
                  "](" +
                  github +
                  "/" +
                  source.path +
                  "#L" +
                  line +
                  ") **" +
                  state +
                  "**　" +
                  why
                );
              })
              .join("\n"),
          ]),
          "**回到源码**　" + t.watch,
          detail("想一想 · " + t.question, t.answer),
        ];
      }),
    ].join("\n\n") + "\n"
  );
}

export function workbook(
  guides,
  exercises,
  miniFiles,
  stageFiles,
  stepTitles,
  stepData,
  base,
) {
  const stages = guides.flatMap((g, i) => {
    const file = stageFiles[i],
      code = miniFiles[file].split("\n");
    const lab = exercises[i];
    const note = stepData[i].split("\n\n")[0];
    const check = "check-" + number(i + 1) + ".mjs";
    return [
      "## " + number(i + 1) + " · " + stepTitles[i],
      note,
      ...head("本步要解决的问题", g.problem),
      ...head("为什么这样设计", g.design),
      ...(g.imports.length
        ? [
            detail(
              "本步引用了哪些旧文件？",
              g.imports
                .map(
                  ({ name, step, at, definition }) =>
                    "- 第 " +
                    at +
                    " 行的 `" +
                    name +
                    "` 来自 `" +
                    stageFiles[step - 1] +
                    "` 第 " +
                    definition +
                    " 行。",
                )
                .join("\n"),
            ),
          ]
        : []),
      "### 先预测 · " + lab.title,
      lab.task,
      ...lab.controls.map(
        (c) =>
          "**" +
          c[0] +
          "**　" +
          c
            .slice(1)
            .map((x, j) => j + " = " + x)
            .join("，"),
      ),
      "**试着预测**　" +
        lab.prediction.question +
        "先在纸上记下两项选择和你的理由，再对照命令输出中对应的一帧。",
      "在完整项目中可以更换最后两个数字，复现实验中两项选择对应的轨迹。手工搭建时可先跳到下一节。",
      fence("sh", "node experiment.mjs " + number(i + 1) + " 0 0"),
      "### 动手写 " + file,
      "创建空文件 `" +
        file +
        "`，按顺序在末尾加入下列片段。每段可能包含尚未闭合的函数或表达式，拼完所有片段再执行。",
      ...g.chunks.flatMap(({ start, end, title, before, after }, j) => [
        "#### " +
          (j + 1) +
          " · " +
          title +
          "（第 " +
          start +
          "–" +
          end +
          " 行）",
        ...before,
        // A chunk can start inside a block or contain an unmatched brace.
        // Keep source indentation and blank lines identical to the original.
        "<!-- prettier-ignore -->\n" +
          fence("ts", code.slice(start - 1, end).join("\n")),
        ...after,
      ]),
      "### 运行与验收",
      fence("sh", "node " + file),
      "本次离线运行的输出如下。",
      fence("text", g.sample.replace(/[ \t]+$/gm, "")),
      "将下面的独立验收脚本保存为 `" +
        check +
        "`，和编号文件放在同一目录。完整项目已经包含此文件。",
      fence("js", g.probe),
      fence("sh", "node " + check),
      fence("text", g.output),
      ...g.verify,
      detail("再试一步 · " + g.challenge[0], g.challenge[1]),
    ];
  });
  return (
    [
      "# Mini Harness · 从第一行到组合验收",
      "使用 Node.js 24.2 或更新版本。手工搭建时在 Bash 执行以下命令。若已下载完整项目，从项目目录内直接开始阅读对应步骤。",
      fence(
        "sh",
        base.match(
          /\x60\x60\x60sh\n(mkdir mini-harness[\s\S]+?)\n\x60\x60\x60/,
        )[1],
      ),
      ...guides[0].setup,
      "从第 01 步开始保留同一目录中的旧文件。每步主程序和验收脚本均可单独执行。若断言失败，先对照报错行的实际值、预期值和前一段产生的状态。所有练习默认离线，实验工具只在完整项目中使用。",
      ...stages,
    ].join("\n\n") + "\n"
  );
}

// A small, answer-free starting point for each stage. No later modules.
export function starterZips(guides, stageFiles, files) {
  const result = execFileSync(
    "python3",
    [
      "-c",
      `
import base64,sys,json,io,zipfile
data=json.load(sys.stdin)
zips=[]
files={"package.json":'{"type":"module","private":true}\\n'}
for i,(name,src,check) in enumerate(data,1):
    raw=io.BytesIO()
    with zipfile.ZipFile(raw,"w") as z:
        for path,text in {**files, f"check-{i:02}.mjs":check, name:""}.items():
            entry=zipfile.ZipInfo(path)
            entry.external_attr=0o100644<<16
            z.writestr(entry,text,compress_type=zipfile.ZIP_DEFLATED)
    zips.append("data:application/zip;base64,"+base64.b64encode(raw.getvalue()).decode("ascii"))
    files[name]=src
print(json.dumps(zips))
`,
    ],
    {
      input: JSON.stringify(
        guides.map((g, i) => [
          stageFiles[i],
          files[stageFiles[i]],
          g.probe + "\n",
        ]),
      ),
      maxBuffer: 8 * 1024 * 1024,
    },
  );
  return JSON.parse(result.toString("utf8"));
}
