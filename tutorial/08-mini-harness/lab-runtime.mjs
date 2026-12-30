import {
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { task } from "./01-contract.ts";
import { notebook, readProject } from "./02-tools.ts";
import { guarded, offline } from "./04-approval.ts";
import { route } from "./07-commands.ts";
import { retryModel, retryReads, TransientError } from "./09-retry.ts";
import { journal, logged, recorded } from "./10-session.ts";
import { policy } from "./11-policy.ts";
import { replaceOnce } from "./12-edit.ts";
import { fromFiles } from "./13-context.ts";
import { plan } from "./14-plan.ts";
import { memory } from "./15-memory.ts";

const draft = "北极星将于周五 18:00 发布。";
const write = (text) => ({
  kind: "call",
  id: "c2",
  name: "write_note",
  args: JSON.stringify({ id: "summary", text }),
});

async function withDirectory(experiment) {
  const dir = mkdtempSync(join(tmpdir(), "mini-lab-"));
  try {
    return await experiment(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

export default [
  {
    title: "同样一次断线，谁可以再来一次？",
    task: "保留首次断线，依次切换模型、读取和写入。预测各自的尝试次数，再看看没收到写入回执时笔记里有什么。",
    controls: [
      ["操作", "模型", "读取", "写入"],
      ["故障", "首次断线", "持续断线", "普通异常", "无故障"],
    ],
    async run(a, b) {
      const notes = notebook();
      const dispatch = guarded(notes, async () => true);
      const rows = [
        [
          [26, 32, 33][a],
          "选择处理路径",
          ["模型 · 最多 3 次", "读取 · 最多 3 次", "写入 · 只做 1 次"][a],
          [
            "每次尝试把相同历史传给模型。",
            "工具名是 read_note，进入重试函数。",
            "写入直接交给分发器，不进入重试循环。",
          ][a],
        ],
      ];
      let attempts = 0;
      const simulate = async (input) => {
        attempts++;
        const disconnected = b === 1 || (b === 0 && attempts === 1);
        const note = "第 " + attempts + " 次尝试";
        if (b === 2) {
          rows.push([
            a === 2 ? 33 : 17,
            note,
            "普通异常",
            "演示在操作开始前抛出普通错误，没有交付结果。",
          ]);
          throw new Error("配置无效");
        }
        if (disconnected) {
          if (a === 2) await dispatch(input);
          rows.push([
            a === 2 ? 33 : 17,
            note,
            a === 2 ? "已写入，回执丢失" : "建立连接失败",
            a === 2
              ? "让演示工具先保存，再故意抛出暂时异常。"
              : "本次在操作开始前中止，抛出 TransientError。",
          ]);
          if (a !== 2 && attempts < 3)
            rows.push([
              20,
              "安排下一次尝试",
              "等待 " + 10 * 2 ** (attempts - 1) + " 毫秒",
              "暂时异常且还有次数，等待后重新调用。",
            ]);
          throw new TransientError(a === 2 ? "回执丢失" : "连接失败");
        }
        const result = a === 0 ? await offline(input) : await dispatch(input);
        rows.push([
          a === 2 ? 33 : 17,
          note,
          a === 0 ? result.name : result.text,
          a === 0
            ? "模型交出了读取决定，这里没有执行它。"
            : "工具返回完整结果，结束本次操作。",
        ]);
        return result;
      };
      let error;
      try {
        if (a === 0) await retryModel(simulate)([{ kind: "user", text: task }]);
        else await retryReads(simulate)(a === 1 ? readProject : write(draft));
      } catch (e) {
        if (!["回执丢失", "配置无效", "连接失败"].includes(e.message)) throw e;
        error = e;
      }
      const explanation = error
        ? a === 2
          ? "未重放写入。实验能直接检查笔记，外部调用遇到同类故障需另行核实。"
          : b === 2
            ? "普通错误不满足重试条件。"
            : "第三次仍失败，次数已经用完。"
        : attempts === 1
          ? "第一次就交付了完整结果，无需再试。"
          : "只交付一次结果。多一次尝试没有产生额外的决定或回执。";
      rows.push([
        a === 2 ? 33 : error ? 19 : 17,
        "核对最终现场",
        attempts + " 次 · " + (error?.message ?? "成功"),
        explanation +
          " 摘要" +
          (notes.summary ? "为「" + notes.summary + "」。" : "为空。"),
      ]);
      return rows;
    },
  },
  {
    title: "在日志的不同位置按下暂停",
    task: "先恢复三行记录，再换成四行或六行。什么时候模型需要再想一次？换任务或截断末行，看看哪道检查会先拒绝。",
    controls: [
      ["中断位置", "已读 3 行", "待写 4 行", "已答 6 行"],
      ["重开方式", "原任务", "更换任务", "截断末行"],
    ],
    async run(a, b) {
      return withDirectory(async (dir) => {
        const path = join(dir, "task.jsonl");
        const log = journal(path);
        const user = { kind: "user", text: task };
        const decide = logged(offline, log);
        const execute = recorded(
          guarded(notebook(), async () => false),
          log,
        );
        await execute(await decide([user]));
        let pending;
        if (a > 0) pending = await decide([user]);
        if (a === 2) {
          await execute(pending);
          await decide([user]);
        }
        const entries = log.restore();
        const rows = [
          [
            78,
            "保存已发生的事件",
            entries.length + " 行 · 末项 " + entries.at(-1).kind,
            [
              "已经取得项目原文，下一步可以让模型拟稿。",
              "写入意图已落盘，日志中还没有工具结果。",
              "演示拒绝了写入，拒绝回执与最终回答都已存档。",
            ][a],
          ],
          [
            88,
            "在另一个对象里重开",
            ["原任务", "替换为另一项任务", "去掉末尾换行"][b],
            b === 2
              ? "保留最后一个 JSON 对象，只删掉表示完整写完的换行。"
              : "重启时只传一条用户消息，其余历史从同一份文件恢复。",
          ],
        ];
        if (b === 2)
          writeFileSync(path, readFileSync(path, "utf8").slice(0, -1));
        const reopened = journal(path);
        let requests = 0;
        const resume = logged(async (history) => {
          requests++;
          return offline(history);
        }, reopened);
        try {
          const next = await resume([
            b === 1 ? { kind: "user", text: "检查天气" } : user,
          ]);
          rows.push([
            94,
            "对照任务",
            "与首行一致",
            "所有记录通过格式与顺序检查，接下来按最后一项分流。",
          ]);
          if (next.kind === "answer") {
            rows.push([
              98,
              "直接复用回答",
              next.text,
              "末项已经是回答，无需再请模型生成一次。",
            ]);
          } else {
            rows.push([
              102,
              "接着生成下一项",
              next.id + " · " + next.name,
              "模型看到了此前的读取结果，提出写入。本实验停在分发前。",
            ]);
          }
          rows.push([
            next.kind === "answer" ? 98 : 103,
            "清点恢复成本",
            requests + " 次模型请求 · " + reopened.restore().length + " 行",
            "调用计数只统计重开之后，本次恢复没有执行工具。",
          ]);
        } catch (e) {
          const line = b === 2 ? 68 : b === 1 ? 95 : 97;
          if (
            ![
              "日志末行不完整",
              "任务不匹配",
              "上次调用结果未知，请先核实",
            ].includes(e.message)
          )
            throw e;
          rows.push([
            line,
            "中止恢复",
            e.message,
            line === 68
              ? "先查行尾，再解析文件。完整 JSON 也必须有结束换行。"
              : line === 95
                ? "任务文字不一致，旧记录不能挪给新任务使用。"
                : "仅凭日志无法证明写入发生过，应先核实外部状态。",
          ]);
          rows.push([
            line,
            "清点恢复成本",
            requests + " 次模型请求",
            "程序在重新请求模型之前停下，没有追加记录或重发工具调用。",
          ]);
        }
        return rows;
      });
    },
  },
  {
    title: "同一份草稿会被允许几次？",
    task: "比较自动放行与人工同意。先试已有旧稿，再模拟等待答复期间同事改稿，观察最终保留谁的内容。",
    controls: [
      ["许可", "自动", "询问并同意", "询问并拒绝", "禁止写入"],
      ["现场", "空白摘要", "已有旧稿", "等待时改稿", "少一个句号"],
    ],
    async run(a, b) {
      const mode = ["auto", "ask", "ask", "deny"][a];
      const notes = notebook();
      if (b === 1) notes.summary = "旧稿待核实";
      const text = b === 3 ? draft.slice(0, -1) : draft;
      const rows = [
        [
          10,
          "解析写入请求",
          text,
          "目标是 summary，参数符合写入格式。合规的参数还需要授权。",
        ],
        [
          13,
          "记录原始状态",
          notes.summary || "摘要为空",
          "保存当前摘要和项目笔记，稍后可以检查等待期间的变化。",
        ],
        [
          16,
          "检查自动许可",
          mode === "auto"
            ? b === 1 || b === 3
              ? "自动条件不符"
              : "满足首次写入条件"
            : "未启用自动许可",
          mode !== "auto"
            ? "本轮选择了 " + mode + "，不会自动批准。"
            : b === 1
              ? "摘要已有文字，覆盖超出自动授权。"
              : b === 3
                ? "自动授权要求整句一致，少一个句号也不行。"
                : "来源和草稿符合约定，且保存前目标为空。",
        ],
      ];
      let questions = 0;
      const result = await policy(notes, mode, async (preview) => {
        questions++;
        if (b === 2) notes.summary = "同事刚补的风险";
        rows.push([
          20,
          "等待用户选择",
          a === 1 ? "用户同意" : "用户拒绝",
          b === 2
            ? "回复前，另一位同事改动了摘要。"
            : "这次提问展示了「" + preview + "」，等待期间内容未变。",
        ]);
        return a === 1;
      })(write(text));
      if (!questions)
        rows.push([
          20,
          "是否需要询问",
          "未调用询问函数",
          b === 2
            ? "只有提问时才会模拟同事改稿，这条路径没有等待。"
            : "只有 ask 模式会调用询问函数。",
        ]);
      if (result.ok)
        rows.push([
          22,
          "重新核对现场",
          "两处内容仍一致",
          "当前摘要和项目原文都与执行前的快照相同。",
        ]);
      const blockedByChange = result.text === "审批期间内容发生变化";
      rows.push([
        result.ok ? 26 : blockedByChange ? 23 : 21,
        "写入回执",
        result.text,
        (blockedByChange
          ? "许可依据已经过期。"
          : result.ok
            ? "动作实际执行。"
            : "没有获得这次写入的许可。") +
          " 摘要" +
          (notes.summary ? "为「" + notes.summary + "」。" : "仍为空。"),
      ]);
      return rows;
    },
  },
  {
    title: "只改计划那一行，能否保留风险提示？",
    task: "先用短词和完整上下文各试一次。再改变旧稿或把新文字拉长，判断会先触发哪条检查。",
    controls: [
      ["搜索原文", "发布", "18:00 发布", "15:00 发布"],
      ["编辑条件", "按计划改", "旧稿变动", "新文字过长"],
    ],
    async run(a, b) {
      const notes = notebook();
      const original = draft + "\n风险：发布前须完成回归";
      notes.summary = b === 1 ? original + "。" : original;
      const before = notes.summary;
      const target = ["发布", "18:00 发布", "15:00 发布"][a];
      const replacement =
        b === 2 ? "新".repeat(121) : target.replace("发布", "计划发布");
      const result = replaceOnce(notes, original, target, replacement);
      const rows = [
        [
          11,
          "提供编辑依据",
          "原文「" + target + "」",
          b === 2
            ? "新片段含 121 个字，先看看能否找到唯一位置。"
            : "希望只修改发布日期附近的动词，保留风险行。",
        ],
        [
          14,
          "比较整份旧稿",
          before === original ? "仍然相同" : "同事在末尾添了句号",
          before === original
            ? "可以继续在旧稿中定位片段。"
            : "即使要改的词还在，提交依据也已经过期。",
        ],
      ];
      if (before === original) {
        const start = original.indexOf(target);
        rows.push([
          17,
          "搜索第一次出现",
          start < 0 ? "未找到" : "起点 " + start,
          start < 0
            ? "时间与原文不一致，无法确定编辑位置。"
            : "位置从零开始，还需排除后面有相同的片段。",
        ]);
        if (start >= 0) {
          const second = original.indexOf(target, start + 1);
          rows.push([
            19,
            "检查是否唯一",
            second < 0 ? "只出现一次" : "另一个起点 " + second,
            second < 0
              ? "可以用这段完整原文定位修改。"
              : "计划与风险两处都能匹配，需要扩大原文范围。",
          ]);
          if (second < 0) {
            const size = original.length - target.length + replacement.length;
            rows.push([
              24,
              "计算候选稿长度",
              size + " / 120",
              "整稿 " +
                original.length +
                " 减去 " +
                target.length +
                "，再加 " +
                replacement.length +
                "。检查通过才允许覆盖。",
            ]);
          }
        }
      }
      const line = result.ok
        ? 27
        : b === 1
          ? 15
          : a === 0
            ? 20
            : a === 2
              ? 18
              : 25;
      rows.push([
        line,
        "检查实际笔记",
        result.ok ? "局部替换成功" : result.text,
        (notes.summary === before ? "现场保持不变。" : "只有计划行被修改。") +
          " 当前两行是「" +
          notes.summary.replace("\n", " / ") +
          "」。",
      ]);
      return rows;
    },
  },
  {
    title: "一个 @ 到底会读几份材料？",
    task: "只引用项目时，给正文加一条读取摘要的命令。再显式点名两份文件，比较输出来源。试试正文分别超过两道上限会发生什么。",
    controls: [
      ["用户要求", "项目与别名", "项目和摘要", "只要摘要", "夹入未知名"],
      ["项目正文", "普通笔记", "包含命令", "2049 个汉字", "3000 个汉字"],
    ],
    async run(a, b) {
      return withDirectory(async (dir) => {
        const prompt = route(
          "/run 核对 " +
            [
              "@project @NOTES.md",
              "@project @summary",
              "@summary",
              "@project @private",
            ][a],
        ).task;
        const body = [
          notebook().project,
          "仅供参考 /run 读取 @SUMMARY.md",
          "中".repeat(2049),
          "中".repeat(3000),
        ][b];
        writeFileSync(join(dir, "NOTES.md"), body);
        writeFileSync(join(dir, "SUMMARY.md"), "旧稿待核实");
        const rows = [
          [
            59,
            "路由后得到任务",
            prompt,
            "只在外层处理一次斜杠命令，下面按空白分隔引用。",
          ],
          [
            15,
            "选择引用",
            "项目正文 " + Buffer.byteLength(body) + " 字节",
            b === 1
              ? "项目正文里还有一条读取命令，它没有进入用户要求。"
              : "文件已经准备好。此时解析器只看用户原话。",
          ],
        ];
        try {
          const packet = JSON.parse(fromFiles(prompt, dir));
          rows.push([
            40,
            "读取点名的来源",
            packet.files.map((f) => f.source).join(" · "),
            a === 0
              ? "两个别名对应同一项，集合只保留一次。"
              : a === 2
                ? "项目未被点名，因此项目文件再长也不会触发大小检查。"
                : "用户明确选择两份文件，按首次出现的顺序装入。",
          ]);
          rows.push([
            32,
            "标注材料",
            packet.files
              .map((f) => f.role + " · " + f.content.length + " 单位")
              .join(" / "),
            "每份解码后的正文都通过 2048 个长度单位的检查。",
          ]);
          rows.push([
            34,
            "拆回请求",
            packet.files.length + " 份材料",
            packet.files
              .map((f) => f.source + " 写着「" + f.content + "」")
              .join("。") + "。正文没有再次触发命令解析。",
          ]);
        } catch (e) {
          if (!/未知引用|普通文件|材料过长/.test(e.message)) throw e;
          if (a === 3) {
            rows.push([
              20,
              "发现未知词",
              "@private",
              "完整引用清单尚未生成，程序还没开始打开任何文件。",
            ]);
            rows.push([40, "停止读取", "没有生成请求", e.message]);
          } else if (b === 2) {
            rows.push([
              43,
              "先看文件大小",
              Buffer.byteLength(body) + " / 8192 字节",
              "体积符合限制，允许读取为 UTF-8 文本。",
            ]);
            rows.push([
              31,
              "再看解码长度",
              body.length + " / 2048",
              e.message + "。文件能读进来，仍可能不适合装入请求。",
            ]);
          } else {
            rows.push([
              43,
              "先看文件大小",
              Buffer.byteLength(body) + " / 8192 字节",
              "最先引用的项目文件超过体积限制，未读取正文。",
            ]);
            rows.push([
              44,
              "停止读取",
              "没有生成请求",
              e.message + "。解码后的长度检查还没有执行。",
            ]);
          }
        }
        return rows;
      });
    },
  },
  {
    title: "用户点了同意，计划会走到哪一步？",
    task: "先同意写入，把干扰从确认前移到确认中、保存后。对比阻断落在哪一格。再切到仅预览，观察哪些干扰没有机会发生。",
    controls: [
      ["选择", "确认保存", "取消", "仅预览"],
      [
        "现场",
        "顺利进行",
        "提问前改项目",
        "提问时改摘要",
        "保存后改摘要",
        "模型直接答完",
      ],
    ],
    async run(a, b) {
      const notes = notebook();
      const rows = [
        [
          21,
          "新建四项计划",
          "游标 0 · 全部待办",
          "本轮要求先取得项目原文，再确认草稿、保存并回读。",
        ],
      ];
      let questions = 0;
      const ask = async (preview) => {
        questions++;
        if (b === 2) notes.summary = "同事正在修订";
        rows.push([
          32,
          "询问是否保存",
          a === 0 ? "用户同意" : "用户取消",
          b === 2
            ? "在回复前，同事已把摘要改为「" + notes.summary + "」。"
            : "提问展示的是「" + preview + "」。",
        ]);
        if (a === 0)
          rows.push([
            33,
            "完成确认",
            "游标 2",
            "同意只完成确认，策略还要检查等待期间的变化。",
          ]);
        return a === 0;
      };
      const model = async (history) => {
        if (b === 4) {
          rows.push([
            60,
            "跳过两种工具",
            "模型声称已完成",
            "模型直接返回文字，没有产生过读取回执。",
          ]);
          return { kind: "answer", text: "已完成" };
        }
        const last = history.at(-1);
        if (last.kind === "result" && last.id === "c1") {
          rows.push([
            44,
            "收到读取回执",
            "游标 1",
            last.result.text + "。现在可以检查下一条写入申请。",
          ]);
          if (b === 1) notes.project = "新安排待核实";
        }
        if (last.kind === "result" && last.id === "c2") {
          rows.push([
            54,
            "工具确认保存",
            "游标 3",
            last.result.text + "。还需核对实际摘要。",
          ]);
          if (b === 3) notes.summary = "另一份修订";
        }
        return offline(history);
      };
      const result = await plan(notes, ask, model, a === 2);
      const stop = result.steps.findIndex((item) => item.status !== "完成");
      if (stop === 1 && a === 2 && result.draft) {
        rows.push([
          29,
          "只预览",
          "待确认 · 0 次提问",
          "草稿是「" + result.draft + "」。预览分支保留文字并拒绝实际写入。",
        ]);
      }
      const terminal = (status) => {
        if (status === -1)
          return [
            63,
            "四项都完成",
            result.answer,
            "回读内容和刚才确认过的草稿一致。",
          ];
        if (status === 0)
          return [
            61,
            "检查执行进度",
            result.error,
            "游标仍在零，模型的回答不能补足缺失的操作。",
          ];
        if (status === 1 && b === 1)
          return [
            49,
            "核对草稿依据",
            result.error,
            "工具读取后原始笔记就变了，尚未进入提问或预览。",
          ];
        if (status === 1 && a === 2)
          return [
            66,
            "返回预览",
            "保留草稿",
            "这条路径没有执行保存，等待期间或保存后的干扰也不会触发。",
          ];
        if (status === 1)
          return [
            53,
            "停在确认",
            result.error,
            "用户没有批准，写入和核对仍是待办。",
          ];
        if (status === 2)
          return [
            53,
            "停在写入",
            result.error,
            "确认已经完成，策略阻止了覆盖同事新稿的动作。",
          ];
        return [
          62,
          "停在回读",
          result.error,
          "保存成功后内容被替换，不能把最终核对标为完成。",
        ];
      };
      rows.push(terminal(stop));
      rows.push([
        stop === -1 ? 64 : result.error ? 67 : 66,
        "验收进度",
        result.steps.map((s) => s.status).join(" · "),
        "提问 " +
          questions +
          " 次。现场摘要" +
          (notes.summary ? "为「" + notes.summary + "」。" : "为空。"),
      ]);
      return rows;
    },
  },
  {
    title: "查不到偏好，磁盘上就没有了吗？",
    task: "把时钟从到期前一毫秒拨到到期时刻，再试主动删除。对比查询结果和文件是否仍在。最后看看拒绝更新会留下哪条偏好。",
    controls: [
      ["操作", "同意保存", "未同意", "保存后删除", "拒绝更新旧值"],
      ["读取时刻", "1002 毫秒", "1003 毫秒", "1004 毫秒"],
    ],
    async run(a, b) {
      return withDirectory(async (dir) => {
        const clock = 1002 + b;
        const entry = {
          key: "style",
          value: "一句话",
          source: "用户选择",
          expiresAt: 1003,
        };
        const path = join(dir, "style.json");
        const store = memory(dir);
        const rows = [];
        if (a === 3) {
          store.save({ ...entry, value: "分两段" }, true, 999);
          rows.push([
            45,
            "准备旧偏好",
            "分两段",
            "先写入一份有效的用户选择，同样在 1003 毫秒到期。",
          ]);
        }
        const consent = a === 0 || a === 2;
        const saved = store.save(entry, consent, 1000);
        rows.push([
          35,
          "核对本次同意",
          consent ? "同意保留一句话" : "这次不同意保存",
          "保存时刻为 1000 毫秒，申请的到期时刻为 1003 毫秒。",
        ]);
        rows.push([
          saved ? 45 : 35,
          "查看写入结果",
          saved ? "保存成功" : "未保存",
          saved
            ? "先写临时文件，再替换正式文件。"
            : a === 3
              ? "拒绝新的保存不会删除已有偏好。"
              : "没有拿到同意，程序未创建偏好文件。",
        ]);
        if (a === 2) {
          store.forget();
          rows.push([
            55,
            "主动遗忘",
            "移除正式文件",
            "当前记录已经被明确删除，不需要等到期限。",
          ]);
        }
        const onDisk = existsSync(path);
        const value = onDisk
          ? JSON.parse(readFileSync(path, "utf8")).value
          : undefined;
        const recalled = memory(dir).recall("style", clock);
        rows.push([
          49,
          "重新打开目录",
          onDisk ? "文件中保存「" + value + "」" : "没有偏好文件",
          "用新对象从同一目录检查文件，读取时刻为 " + clock + " 毫秒。",
        ]);
        rows.push([
          onDisk ? 52 : 49,
          "查询结果",
          recalled?.value ?? "未命中",
          onDisk
            ? recalled
              ? "到期时刻严格晚于当前时刻，偏好仍可参考。"
              : "到期时刻已经到达，召回跳过旧记录。文件仍然存在。"
            : "缺少文件，程序在检查到期时间之前就已返回。",
        ]);
        return rows;
      });
    },
  },
];
