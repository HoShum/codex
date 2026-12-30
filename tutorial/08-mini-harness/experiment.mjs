import core from "./lab-core.mjs";
import runtime from "./lab-runtime.mjs";
import extensions from "./lab-extensions.mjs";
import capstone from "./lab-release.mjs";
export const labs = [...core, ...runtime, ...extensions, ...capstone];
if (process.argv[1] === import.meta.filename) {
  const args = process.argv.slice(2);
  const [n, a, b] = args.map(Number);
  const lab = labs[n - 1];
  if (
    !lab ||
    args.length !== 3 ||
    args.some((x) => !/^\d+$/.test(x)) ||
    a >= lab.controls[0].length - 1 ||
    b >= lab.controls[1].length - 1
  )
    throw new Error(
      "用法为 node experiment.mjs 步号 选项一 选项二。选项从 0 开始，范围见讲义。",
    );
  console.log(lab.title);
  console.log(
    lab.controls.map((c, i) => c[0] + " · " + c[(i ? b : a) + 1]).join("　"),
  );
  for (const [line, title, value, note] of await lab.run(a, b))
    console.log("L" + line, title, value, "\n ", note);
}
