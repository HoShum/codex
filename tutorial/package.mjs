// Rebuild first with node build.mjs. Packaging itself only reads the tutorial.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { runInNewContext } from "node:vm";

const dir = import.meta.dirname;
const out = join(dir, "dist");
mkdirSync(out, { recursive: true });
const read = (path) => readFileSync(join(dir, path), "utf8");

const fonts = ["inter", "space-grotesk", "jetbrains-mono"];
const copyright = read("../LICENSE") + "\n" + read("../NOTICE");
const licenses = fonts
  .map((name) => read("shared/fonts/" + name + "-LICENSE.txt"))
  .join("\n");
const page = read("index.html")
  .replace(
    /<link rel="stylesheet" href="(shared\/[\w.]+)"\s*\/?>/g,
    (_, path) => {
      const style = read(path).replace(
        /url\(["']?(fonts\/[\w-]+\.woff2)["']?\)/g,
        (_, font) => {
          const data = readFileSync(join(dir, "shared", font)).toString(
            "base64",
          );
          return "url(data:font/woff2;base64," + data + ")";
        },
      );
      return "<style>" + style + "</style>";
    },
  )
  .replace(
    /<script src="([\w./-]+)"><\/script>/g,
    (_, path) =>
      "<script>" +
      read(path).replace(/<\/script/gi, "<\\/script") +
      "</script>",
  )
  .replace(
    "</head>",
    () =>
      "<!-- Codex excerpts\n" +
      copyright +
      "\nEmbedded fonts\n" +
      licenses +
      "\n-->\n</head>",
  );
if (/<script src=|<link rel="stylesheet"|url\(["']?fonts\//.test(page))
  throw Error("离线文件仍引用本地资源");
writeFileSync(join(out, "Codex-Harness.html"), page);
const window = {};
runInNewContext(read("shared/files.js"), { window });
writeFileSync(
  join(out, "mini-harness.zip"),
  Buffer.from(window.miniZip.split(",")[1], "base64"),
);
execFileSync(
  "python3",
  [
    "-c",
    `
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED
with ZipFile("dist/Codex-Harness-course.zip", "w", compression=ZIP_DEFLATED) as z:
    z.write("../LICENSE", "LICENSE")
    z.write("../NOTICE", "NOTICE")
    for path in sorted(Path(".").rglob("*")):
        if any(part in ("dist", "node_modules") or part.startswith(".") for part in path.parts):
            continue
        if not path.is_symlink() and path.is_file() and path.suffix in {".ts",".md",".html",".js",".mjs",".css",".json",".woff2",".txt"}:
            z.write(path, Path("tutorial") / path)
`,
  ],
  { cwd: dir },
);
console.log("离线网页、课程文件与 Mini Harness 已打包到", out);
