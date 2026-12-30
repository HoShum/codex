// 单文件教学版。目录只暴露名称和用途，具体操作说明在选中后构造。
const catalog = [
  {
    name: "release",
    description: "整理发布摘要",
    body: () => [
      "读取 project 笔记，核对项目和日期。",
      "只准备一条内部摘要，写入前展示预览并等待批准。",
    ],
  },
  {
    name: "review",
    description: "复核已有草稿",
    body: () => [
      "对照原文检查日期与受众，不把计划当作测试通过的证明。",
      "只返回差异，不修改笔记。",
    ],
  },
];

export function listSkills() {
  return catalog.map(({ name, description }) => ({ name, description }));
}
export function loadSkill(name: string) {
  const skill = catalog.find((entry) => entry.name === name);
  if (!skill) throw new Error("技能未注册");
  return skill.body().join("\n");
}

// 真实的 1×1 RGB PNG，仅用来验证内容结构。图片来源固定，无外部下载。
const pixel =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGNgaEkGAAFvAOiMZqXKAAAAAElFTkSuQmCC";
export function imageInput(text: string) {
  if (!text.trim()) throw new Error("需要一段图片说明");
  return {
    role: "user",
    content: [
      { type: "input_text", text },
      {
        type: "input_image",
        image_url: "data:image/png;base64," + pixel,
        detail: "auto",
      },
    ],
  } as const;
}

if (process.argv[1] === import.meta.filename) {
  console.log(listSkills());
  const name = process.argv[2] ?? "release";
  if (listSkills().some((item) => item.name === name))
    console.log(loadSkill(name));
  else console.log("技能未注册");
  const image = imageInput("识别图中颜色，只报告观察。");
  console.log(
    image.content.map((item) => item.type),
    "图片字节",
    Buffer.from(pixel, "base64").length,
  );
}
