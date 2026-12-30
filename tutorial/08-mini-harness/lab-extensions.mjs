// 打包时直接运行课程导出的函数。每次实验独立创建笔记、历史和协议连接。
import { notebook, readProject } from "./02-tools.ts";
import { guarded } from "./04-approval.ts";
import { snapshot, rewind } from "./16-rewind.ts";
import { compact } from "./17-compact.ts";
import { listSkills, loadSkill, imageInput } from "./18-skills.ts";
import { localService } from "./19-mcp.ts";
import { startCheck } from "./20-background.ts";
import { investigate, investigateOne } from "./21-subagent.ts";
import { fork, btw } from "./22-fork.ts";

const user = (text) => ({ kind: "user", text });
const write = (text) => ({
  kind: "call",
  id: "w1",
  name: "write_note",
  args: JSON.stringify({ id: "summary", text }),
});

async function record(history, dispatch, call) {
  const result = await dispatch(call);
  history.push(call, { kind: "result", id: call.id, result });
  return result;
}

export default [
  {
    title: "退回哪一刻，谁的修改会消失？",
    task: "分别在提问前、写入前保存快照。再插入一次新编辑或新提问，预测能否回退、会剩几条历史。",
    controls: [
      ["回退起点", "提问前", "写入前"],
      ["写完以后", "没有变化", "同事改稿", "用户追问"],
    ],
    async run(a, b) {
      const notes = { ...notebook(), summary: "待确认" };
      const history = [user("更新摘要")];
      const before = snapshot(notes, history.slice(0, a));
      const result = await record(
        history,
        guarded(notes, async () => true),
        write("周五发布"),
      );
      const expected = snapshot(notes, history);
      if (b === 1) notes.summary = "下周一";
      if (b === 2) history.push(user("谁确认了日期？"));
      const frames = [
        [
          35,
          "保存旧版本",
          `${before.notes.summary} · ${before.history.length} 条历史`,
          a ? "留下提问，只撤销后面的写入。" : "起点还没有提问，计划撤销整轮。",
        ],
        [69, "执行已批准写入", result.text, "工具在当前笔记里更新摘要。"],
        [
          71,
          "保存预期版本",
          `${expected.notes.summary} · ${expected.history.length} 条历史`,
          "一条提问、一条调用和一条回执组成了写完时的历史。",
        ],
        [
          45,
          "比较当前现场",
          `${notes.summary} · ${history.length} 条历史`,
          [
            "两份状态完全相同。",
            "同事改了文字，虽然历史长度没变。",
            "摘要没动，现场却多了一个问题。",
          ][b],
        ],
      ];
      try {
        const restored = rewind(before, expected, { notes, history });
        frames.push([
          56,
          "取得回退副本",
          `${restored.notes.summary} · ${restored.history.length} 条历史`,
          "历史前缀和项目原文都相符，可以使用返回的新副本。",
        ]);
      } catch (error) {
        if (!error.message.includes("现场已变化")) throw error;
        frames.push([
          46,
          "拒绝回退",
          error.message,
          b === 1 ? "撤销会删掉同事的新文字。" : "撤销会丢掉后来的用户输入。",
        ]);
      }
      return frames;
    },
  },
  {
    title: "写入失败后，证据留在了哪里？",
    task: "同一份七条历史，先拒绝写入再改变保留轮数。失败回执会进入摘要，还是继续留在原始条目中？",
    controls: [
      ["保留最近", "1 轮", "2 轮", "3 轮"],
      ["写入审批", "拒绝", "同意"],
    ],
    async run(a, b) {
      const notes = notebook();
      const dispatch = guarded(notes, async () => b === 1);
      const history = [user("查发布日")];
      await record(history, dispatch, readProject);
      history.push(user("更新摘要"));
      const result = await record(history, dispatch, write("周五发布"));
      history.push(user("先别外发"));
      const starts = history.flatMap((item, i) =>
        item.kind === "user" ? [i] : [],
      );
      const view = compact(history, a + 1);
      const cut = history.length - view.items.length;
      const frames = [
        [
          9,
          "检查工具配对",
          `${history.length} 条 · 写入${result.ok ? "成功" : "失败"}`,
          "两对调用都有回执，拒绝也会留下结果。",
        ],
        [
          10,
          "标记用户提问",
          starts.join("、"),
          "下标从零开始。两轮各有三条，最后一轮只有新问题。",
        ],
        [
          13,
          "从末尾数起",
          `保留 ${a + 1} 轮 · 从下标 ${cut} 开始`,
          "只从用户提问处切开，不把工具回执单独留下。",
        ],
        [
          14,
          "复制保留区",
          `${view.items.length} 条 · 起于「${view.items[0].text}」`,
          "这里返回一份独立视图，原来的七条记录仍然存在。",
        ],
      ];
      if (!cut)
        frames.push([
          15,
          "无需折叠",
          "摘要为空",
          "所有轮次都留下了，两次工具结果也都在保留区。",
        ]);
      else
        frames.push([
          30,
          "统计折叠区",
          view.summary.split("。")[0],
          "摘要中只统计切口之前的调用。",
        ]);
      const saved = view.items.find(
        (item) => item.kind === "result" && item.id === "w1",
      );
      if (saved) {
        frames.push([
          14,
          "核对保留区",
          saved.result.text,
          "第二轮还在，直接看写入调用旁边的原始回执。",
        ]);
      } else {
        frames.push([
          31,
          "核对摘要摘录",
          view.summary.split("摘录").at(-1),
          "第二轮已经折叠，最后一条工具结果留下了带来源的摘录。",
        ]);
      }
      return frames;
    },
  },
  {
    title: "技能选错和图片缺少说明，分别在哪里失败？",
    task: "分别测试技能选择与图片输入。试着只让一项出错，判断另一项是否仍能独立完成。",
    controls: [
      ["技能名称", "release", "review", "其他"],
      ["图片说明", "核对日期", "只有空格"],
    ],
    async run(a, b) {
      const name = ["release", "review", "unknown"][a];
      const menu = listSkills();
      const frames = [
        [
          22,
          "查看技能目录",
          menu.map((entry) => entry.description).join("、"),
          "目录只有名字和用途，尚未取得步骤正文。",
        ],
        [25, "按名称查找", name, "选中的名字必须已注册，不能当作任意路径。"],
      ];
      try {
        const body = loadSkill(name);
        frames.push([
          27,
          "取出技能步骤",
          body.split("\n").at(-1),
          "这段是工作说明，执行动作仍需工具权限。",
        ]);
      } catch (error) {
        if (error.message !== "技能未注册") throw error;
        frames.push([
          26,
          "加载停止",
          error.message,
          "没有替换成默认技能。下面单独检验图片消息的组装。",
        ]);
      }
      const prompt = b ? "  " : "核对图中日期";
      frames.push([
        34,
        "检查图片说明",
        `去掉空白后 ${prompt.trim().length} 字`,
        "本练习要求至少提供一段问题。",
      ]);
      try {
        const message = imageInput(prompt);
        const bytes = Buffer.from(
          message.content[1].image_url.split(",")[1],
          "base64",
        );
        frames.push([
          38,
          "组合内容",
          message.content.map((x) => x.type).join(" + "),
          "同一条用户消息同时带有问题和图片。",
        ]);
        frames.push([
          41,
          "解码图片",
          `${bytes.length} 字节 · ${bytes.readUInt32BE(16)}×${bytes.readUInt32BE(20)}`,
          "只验证输入结构。没有联系模型，单像素样例也没有日期。",
        ]);
      } catch (error) {
        if (error.message !== "需要一段图片说明") throw error;
        frames.push([
          34,
          "没有生成消息",
          error.message,
          "说明为空时在创建用户消息前抛错。",
        ]);
      }
      return frames;
    },
  },
  {
    title: "握手少了一步，业务调用还能成功吗？",
    task: "把初始化通知推迟到第一次发现工具之后，再选择不同调用。区分协议错误和工具返回的失败。",
    controls: [
      ["就绪通知", "及时发送", "推迟发送"],
      ["调用目标", "项目笔记", "受限笔记", "未知工具"],
    ],
    async run(a, b) {
      const send = localService(notebook());
      let id = 0;
      const request = (method, params) =>
        send({ jsonrpc: "2.0", id: ++id, method, params });
      const hello = request("initialize", {
        protocolVersion: "2025-06-18",
        capabilities: {},
        clientInfo: { name: "guide", version: "1" },
      });
      const frames = [
        [
          38,
          "协商版本",
          hello.result.protocolVersion,
          "服务器已经返回能力，仍在等待客户端确认。",
        ],
      ];
      if (a) {
        const early = request("tools/list");
        frames.push([
          45,
          "提前查询工具",
          `${early.error.code} · ${early.error.message}`,
          "查询被拦在就绪检查，先补发通知。",
        ]);
      }
      const ack = send({ jsonrpc: "2.0", method: "notifications/initialized" });
      if (ack !== undefined) throw new Error("初始化通知不应产生回复");
      const listed = request("tools/list");
      const name = listed.result.tools[0].name;
      frames.push([
        32,
        "发送就绪通知",
        "无回复",
        "通知不带请求编号，服务转入就绪状态。",
      ]);
      frames.push([
        47,
        "发现工具",
        `请求 ${listed.id} · ${name}`,
        "只公开了一个用于读取项目笔记的工具。",
      ]);
      const target = b === 2 ? "other" : name;
      const note = b === 1 ? "private" : "project";
      const response = request("tools/call", {
        name: target,
        arguments: { id: note },
      });
      frames.push([
        49,
        "核对工具名",
        `${target} · ${note}`,
        "这里直接发协议请求，观察服务端如何判断。",
      ]);
      if (response.error)
        frames.push([
          49,
          "协议错误",
          `${response.error.code} · ${response.error.message}`,
          "没有同名工具，调用尚未到达笔记处理器。",
        ]);
      else
        frames.push([
          59,
          response.result.isError ? "工具拒绝" : "工具成功",
          response.result.content[0].text,
          `协议正常回包，工具的 isError 为 ${response.result.isError}。`,
        ]);
      return frames;
    },
  },
  {
    title: "六十个表情，为什么加一个字就超长？",
    task: "改变摘要的内容和末尾一个字。预测子进程会走哪个输出通道，再核对实际退出码。",
    controls: [
      ["摘要内容", "60 个表情", "60 个汉字", "3 个空格"],
      ["最后一步", "原样提交", "追加一个字"],
    ],
    async run(a, b) {
      const notes = notebook();
      notes.summary =
        ["📌".repeat(60), "文".repeat(60), "   "][a] + (b ? "字" : "");
      const job = startCheck(notes);
      const result = await job.done;
      const close = job.events.at(-1);
      if (close.kind !== "close" || ![0, 1].includes(result.code))
        throw new Error("后台检查异常中断");
      const channel = result.stderr ? "stderr" : "stdout";
      const text = job.events
        .filter((event) => event.kind === channel)
        .map((event) => event.text)
        .join("");
      const explanation = !notes.summary.trim()
        ? "全是空白，缺少有效内容。"
        : notes.summary.length > 120
          ? "超过 120 个码元的限制。"
          : "有内容，且长度未超过 120 个码元。";
      return [
        [
          21,
          "启动固定程序",
          job.events[0].kind,
          "只运行写好的检查逻辑，不把摘要拼进命令。",
        ],
        [
          51,
          "发送摘要",
          `${Array.from(notes.summary).length} 个码点`,
          "通过标准输入发送本次文本，并关闭输入流。",
        ],
        [
          10,
          "计算长度",
          `${notes.summary.length} 个码元`,
          a === 0
            ? "每个图钉表情占两个 UTF-16 码元，追加的汉字占一个。"
            : "本组汉字和空格各占一个码元。去空白仅用来判断是否有内容。",
        ],
        [
          channel === "stderr" ? 41 : 37,
          `收到 ${channel}`,
          text.trim(),
          explanation,
        ],
        [
          48,
          "进程关闭",
          `退出码 ${close.code}`,
          "两路输出都已关闭，才收集最终结果。",
        ],
        [
          64,
          "判断检查结论",
          result.code === 0 ? "通过" : "未通过",
          "只验证长度和非空条件，没有核对日期与受众。",
        ],
      ];
    },
  },
  {
    title: "一位调查者成功，够不够合并？",
    task: "先单独检查日程，再让两位调查者共同工作。改变受众字段或在等待中改期，找出阻止合并的第一道检查。",
    controls: [
      ["受众字段", "仅团队内部", "限项目组", "缺失"],
      ["等待期间", "不改日期", "推迟到周一"],
    ],
    async run(a, b) {
      const notes = notebook();
      const audience = ["仅团队内部", "限项目组", ""][a];
      notes.project = "北极星 · 周五发布" + (audience ? " · " + audience : "");
      const schedule = await investigateOne(notes, "schedule");
      const frames = [
        [
          35,
          "先单独查日程",
          schedule.text,
          "日程可以独立成立，暂时没有受众结论。",
        ],
        [
          39,
          "父任务记录版本",
          notes.project,
          "重新发起联合调查前，保存这次核对依据。",
        ],
        [
          40,
          "启动两条循环",
          "日程 + 受众",
          "各自拿一份副本，父任务等待两项调查都结束。",
        ],
      ];
      const pending = investigate(notes);
      if (b) notes.project = notes.project.replace("周五", "周一");
      let report;
      try {
        report = await pending;
      } catch (error) {
        if (
          !["audience 缺少证据", "原文已更新，请重新调查"].includes(
            error.message,
          )
        )
          throw error;
        if (error.message.includes("缺少证据")) {
          frames.push([
            25,
            "受众分支失败",
            error.message,
            "不能把缺失的受众默认为公开。",
          ]);
          frames.push([
            45,
            "停止组稿",
            notes.project,
            "先传播调查错误。即使日期变化，也还没走到版本比较。",
          ]);
        } else {
          frames.push([
            48,
            "比较原始资料",
            notes.project,
            "两项都查到了，但查的是周五的旧版本。",
          ]);
          frames.push([
            48,
            "拒绝过期报告",
            error.message,
            "重新核对新日期，再考虑合并。",
          ]);
        }
      }
      if (report) {
        frames.push([
          49,
          "核对受众",
          report.evidence[1].text,
          "两个角色的证据齐全，原始文字也未变化。",
        ]);
        frames.push([
          50,
          "合并草稿",
          report.summary,
          "按任务顺序组合两份结论。",
        ]);
      }
      frames.push([
        62,
        "复查父任务",
        notes.summary || "摘要仍为空",
        "调查没有写入权限，父任务仍要决定是否采用草稿。",
      ]);
      return frames;
    },
  },
  {
    title: "问一句、另写一版，主线会多几条记录？",
    task: "切换旁问内容和草稿审批结果。比较旁问后、分支写入后两份笔记与历史的变化。",
    controls: [
      ["临时旁问", "项目笔记", "上个问题", "其他问题"],
      ["分支写入", "批准", "拒绝"],
    ],
    async run(a, b) {
      const parent = snapshot(notebook(), [user("核对周五发布日程")]);
      const question = [
        "项目笔记写了什么？",
        "上个问题是什么？",
        "今天天气怎样？",
      ][a];
      const answer = await btw(parent, question);
      const frames = [
        [
          13,
          "临时复制主线",
          question,
          "从一条用户输入开始，只把旁问答案带回来。",
        ],
        [
          [27, 16, 19][a],
          "旁问回答",
          answer,
          [
            "读取的是临时副本里的项目笔记。",
            "从末尾找最近一条用户记录，此时还没有把旁问加进去。",
            "离线规则不支持这类问题，没有请求外部服务。",
          ][a],
        ],
        [
          34,
          "再次分叉",
          `主线 ${parent.history.length} 条`,
          "这次保留分支，准备在副本里写入。",
        ],
      ];
      const branch = fork(parent);
      branch.history.push(user("准备分支草稿"));
      const receipt = await record(
        branch.history,
        guarded(branch.notes, async () => !b),
        write("分支草稿"),
      );
      frames.push([
        45,
        "检查写入许可",
        receipt.text,
        "工具只绑定到分支笔记，审批结果随调用记录。",
      ]);
      frames.push([
        51,
        "查看分支",
        `${branch.notes.summary || "摘要为空"} · ${branch.history.length} 条历史`,
        "拒绝也会增加一份工具回执，不能只看条数。",
      ]);
      frames.push([
        57,
        "回看主线",
        `${parent.notes.summary || "摘要为空"} · ${parent.history.length} 条历史`,
        "临时回答没有进入主线，试写也没有覆盖主线笔记。",
      ]);
      return frames;
    },
  },
];
