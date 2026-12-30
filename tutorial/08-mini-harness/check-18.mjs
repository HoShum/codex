import assert from "node:assert/strict";
import { listSkills, loadSkill, imageInput } from "./18-skills.ts";

const menu = listSkills();
assert.ok(menu.every((row) => !("body" in row)));
menu[0].name = "菜单别名";
assert.equal(listSkills()[0].name, "release");
assert.match(loadSkill("review"), /不修改笔记/);
assert.throws(() => loadSkill("菜单别名"), /未注册/);
console.log(
  "仍可选",
  listSkills()
    .map((row) => row.name)
    .join(", "),
);

const message = imageInput("核对图片中的日期");
const [text, photo] = message.content;
assert.equal(text.type, "input_text");
assert.equal(photo.type, "input_image");
const [header, encoded] = photo.image_url.split(",");
assert.equal(header, "data:image/png;base64");
const bytes = Buffer.from(encoded, "base64");
assert.equal(bytes.subarray(0, 8).toString("hex"), "89504e470d0a1a0a");
assert.equal(bytes.subarray(12, 16).toString(), "IHDR");
const size = [bytes.readUInt32BE(16), bytes.readUInt32BE(20)];
assert.deepEqual(size, [1, 1]);
console.log(
  "编码字符",
  encoded.length,
  "文件字节",
  bytes.length,
  "尺寸",
  size.join("×"),
);
