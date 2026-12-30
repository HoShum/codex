// 仅在构建课程时运行，输出供离线页面逐帧展示的数据。
import { spawnSync } from "node:child_process";
import { task } from "./01-contract.ts";
import { notebook, prepare, readProject } from "./02-tools.ts";
import { loop } from "./03-loop.ts";
import { guarded, offline } from "./04-approval.ts";
import { openAI } from "./06-agent.ts";
import { route } from "./07-commands.ts";
import { stream } from "./08-stream.ts";

export default [
  {
    title: "同一项任务，第一步能回答什么？",
    task: "选择模型收到的材料和它的处理方式。先预测会得到调用单还是回答，再检查回答依据。",
    controls: [
      ["历史末项", "仅用户任务", "成功回执", "失败回执"],
      ["离线模型", "只会直接回答", "依据记录决定"],
    ],
    async run(a, b) {
      const history = [{ kind: "user", text: task }];
      const call = {
        kind: "call",
        id: "c1",
        name: "read_note",
        args: '{"id":"project"}',
      };
      if (a)
        history.push(call, {
          kind: "result",
          id: call.id,
          result: {
            ok: a === 1,
            text: a === 1 ? "项目计划周五发布" : "无权读取项目笔记",
          },
        });
      // 第一步的类型在运行时被擦除，用两种实现演示同一个函数约定。
      const model = async (items) => {
        if (!b)
          return { kind: "answer", text: "尚未读取笔记，无法确认发布时间。" };
        const last = items.at(-1);
        return last.kind === "result"
          ? { kind: "answer", text: last.result.text }
          : call;
      };
      const choice = await model(history);
      return [
        [
          11,
          "读入目标",
          "读取计划并保存摘要",
          "三个动作出现在任务文字里，程序尚未执行任何工具。",
        ],
        [
          5,
          "整理记录",
          history.map((h) => h.kind).join(" → "),
          a ? "为这次实验预置一对调用和对应回执。" : "这里只有用户交代的任务。",
        ],
        [
          10,
          "取得一次决定",
          choice.kind,
          b
            ? "这个模型替身检查最后一条记录。"
            : "跟文件内的 hello 一样，固定回答忽略历史。",
        ],
        choice.kind === "call"
          ? [
              2,
              "交出操作请求",
              choice.id + " · " + choice.name,
              "请求中没有文件正文。要获取信息，下一步还要执行读取。",
            ]
          : [
              3,
              "检查回答",
              choice.text,
              b
                ? a === 1
                  ? "转述了读取结果，尚未保存摘要。"
                  : "拒绝回执带来了失败原因，不能据此猜日期。"
                : a
                  ? "虽然已有工具记录，固定回答仍不使用它。"
                  : "没有笔记材料，不能确认发布日期。",
            ],
      ];
    },
  },
  {
    title: "改动一个参数，计划还能执行吗？",
    task: "给读写工具分别指定目标。哪些组合会得到执行函数？预览时哪一页已经发生变化？",
    controls: [
      ["工具", "读取", "写入"],
      ["目标", "项目页", "摘要页", "其他页"],
    ],
    async run(a, b) {
      const notes = notebook();
      const id = ["project", "summary", "private"][b];
      const args = a ? { id, text: "周五发布" } : { id };
      const call = {
        ...readProject,
        name: a ? "write_note" : "read_note",
        args: JSON.stringify(args),
      };
      const action = prepare(notes, call);
      const frames = [
        [3, "创建笔记", "摘要为空", "本次实验单独创建一份笔记。"],
        [
          17,
          "解析参数",
          call.name + " · " + id,
          "参数成功解析只说明拿到了一个对象。",
        ],
        [
          a ? 30 : 26,
          "对照允许的目标",
          action.kind,
          a
            ? "写入只接受 summary 和合法文本。"
            : "读取只接受 project，且不能夹带多余参数。",
        ],
      ];
      if (action.kind === "invalid")
        return [...frames, [47, "拒绝请求", "没有执行入口", action.reason]];
      if (action.kind === "write")
        frames.push([
          39,
          "查看草稿",
          action.preview,
          "现在摘要仍是" +
            JSON.stringify(notes.summary) +
            "。本实验随后模拟允许这次写入。",
        ]);
      const result = action.run();
      return [
        ...frames,
        [
          a ? 41 : 27,
          "运行计划",
          result,
          a
            ? "回读摘要得到“" + notes.summary + "”。"
            : "读出项目页，摘要仍为" + JSON.stringify(notes.summary) + "。",
        ],
      ];
    },
  },
  {
    title: "重复提议能跑几次？",
    task: "限制模型决定次数，改变收到第一次结果后的行为。比较模型请求数和真正执行的工具数。",
    controls: [
      ["步数上限", "1", "2", "3"],
      ["读取后", "立即回答", "复用编号", "再读一次"],
    ],
    async run(a, b) {
      let decisions = 0,
        executions = 0;
      const frames = [
        [
          12,
          "核对预算",
          String(a + 1) + " 步",
          "上限按模型请求计数，最后一步仍可能执行工具。",
        ],
      ];
      const model = async (history) => {
        decisions++;
        const choice =
          decisions === 1
            ? readProject
            : decisions === 2 && b
              ? { ...readProject, id: b === 1 ? "c1" : "c2" }
              : { kind: "answer", text: "读取完成" };
        frames.push([
          19,
          "第 " + decisions + " 次决定",
          choice.id ?? choice.text,
          "模型看到 " + history.length + " 条记录。",
        ]);
        return choice;
      };
      let outcome;
      try {
        await loop(
          "读项目",
          model,
          async (call) => {
            executions++;
            return { ok: true, text: "收到 " + call.id };
          },
          a + 1,
        );
        outcome = [20, "收到答案", "正常返回"];
      } catch (error) {
        outcome = [
          error.message.includes("重复") ? 23 : 29,
          "停止原因",
          error.message,
        ];
      }
      return [
        ...frames,
        [
          ...outcome,
          `模型请求 ${decisions} 次，实际读取 ${executions} 次。对照编号和上限找出差异。`,
        ],
      ];
    },
  },
  {
    title: "拒绝以后旧摘要去哪了？",
    task: "修改读取来源和审批结果。超长草稿能否进入审批？拒绝和保存分别留下什么？",
    controls: [
      ["项目内容", "北极星 · 周五", "晨曦 · 周一", "名称超长"],
      ["写入决定", "拒绝", "批准"],
    ],
    async run(a, b) {
      const notes = notebook();
      notes.summary = "原有摘要";
      notes.project = [
        notes.project,
        "晨曦 · 周一 09:00 发布 · 仅团队内部",
        "甲".repeat(121) + " · 周五发布 · 内部",
      ][a];
      let preview;
      const dispatch = guarded(notes, async (text) => {
        preview = text;
        return b === 1;
      });
      const answer = await loop(task, offline, dispatch);
      return [
        [
          21,
          "读取来源",
          a === 2 ? "121 字的项目名" : notes.project,
          "第一次决定发出 c1，读取不需写入许可。",
        ],
        [
          25,
          "生成第二次提议",
          "c2 · write_note",
          "模型提取前两段，第三段不进入拟保存的文字。",
        ],
        preview
          ? [
              11,
              "审批发生",
              b ? "同意" : "拒绝",
              "本次提交审批的是“" + preview + "”。",
            ]
          : [
              10,
              "校验未通过",
              "询问 0 次",
              "写入计划超出长度上限，预设的选择没有机会生效。",
            ],
        [23, "根据回执作答", answer, "离线模型在失败或 c2 回执后交出答案。"],
        [
          41,
          "直接检查存储",
          notes.summary,
          notes.summary === "原有摘要"
            ? "原有文字还在。"
            : "实际内容与被批准的草稿一致。",
        ],
      ];
    },
  },
  {
    title: "退出码能说明摘要是否保存吗？",
    task: "用真实 CLI 对照最大请求次数与写入许可。找出进程报错但摘要已经保存的组合。",
    controls: [
      ["最大请求数", "1", "2", "3"],
      ["写入许可", "拒绝", "批准"],
    ],
    async run(a, b) {
      const args = ["05-events.ts", "--max-steps=" + (a + 1)];
      if (b) args.push("--approve");
      const child = spawnSync(process.execPath, args, {
        cwd: import.meta.dirname,
        encoding: "utf8",
      });
      if (child.error) throw child.error;
      const rows = child.stdout
        .trim()
        .split("\n")
        .map((line) => JSON.parse(line));
      const approval = rows.find((e) => e.event === "approval");
      const state = rows.at(-1);
      const frames = [
        [
          16,
          "解析步数",
          String(a + 1),
          "控制模型请求总次数，审批和回执沿用同一个步号。",
        ],
        [36, "第一次回执", rows[1].data.text, "第一步完成了读取。"],
      ];
      if (approval)
        frames.push([
          31,
          "记录决定",
          approval.data.approved ? "允许保存" : "拒绝保存",
          rows.find((e) => e.event === "result" && e.step === 2).data.text,
        ]);
      const answer = rows.find((e) => e.event === "answer");
      if (answer)
        frames.push([
          26,
          "获得回答",
          answer.data.text,
          "第三步已产生最终文字。",
        ]);
      frames.push([
        44,
        "收尾时的真实摘要",
        JSON.stringify(state.data.summary),
        `标准输出共 ${rows.length} 条事件，最后一条来自 finally。`,
      ]);
      frames.push([
        child.status === 0 ? 50 : 53,
        "程序退出",
        "退出码 " + child.status,
        child.stderr.trim() || "程序成功取得最终回答，写入结果要另查摘要。",
      ]);
      return frames;
    },
  },
  {
    title: "把服务响应还原成一次决定",
    task: "模拟一次本地 HTTP 返回。哪些返回值会通过状态检查，哪些能形成工具调用？",
    controls: [
      ["响应内容", "读取请求", "文本回答", "两项输出"],
      ["返回状态", "已完成", "未完成", "HTTP 429"],
    ],
    async run(a, b) {
      const call = {
        type: "function_call",
        call_id: "c1",
        name: "read_note",
        arguments: readProject.args,
      };
      const text = {
        type: "message",
        content: [{ type: "output_text", text: "只回复文字" }],
      };
      const output = [[call], [text], [call, text]][a];
      const status = b === 1 ? "incomplete" : "completed";
      const frames = [];
      const model = openAI("offline-test", async (_url, init) => {
        const body = JSON.parse(init.body);
        frames.push([
          116,
          "转换内部历史",
          body.input[0].role,
          "本地模拟函数收到一条用户消息。",
        ]);
        frames.push([
          117,
          "附上工具清单",
          body.tools.length + " 种工具",
          "请求仅发送到这个模拟函数，未访问网络。",
        ]);
        if (b !== 2)
          frames.push([
            58,
            "模拟服务回包",
            status + " · " + output.length + " 项",
            "请求通信成功后还需核对响应正文。",
          ]);
        return b === 2
          ? new Response(null, { status: 429 })
          : Response.json({ status, output });
      });
      try {
        const item = await model([{ kind: "user", text: task }]);
        frames.push(
          item.kind === "call"
            ? [
                75,
                "得到调用单",
                item.id + " · " + item.name,
                "下一步交给循环与工具分发器检查。",
              ]
            : [95, "得到回答", item.text, "文本分支没有发起工具调用。"],
        );
      } catch (error) {
        frames.push([
          b === 2 ? 122 : 65,
          "停止解析",
          error.message,
          b === 2
            ? "HTTP 失败，不能把返回体当成模型决定。"
            : "单项、完成状态两条约束必须同时满足。",
        ]);
      }
      return frames;
    },
  },
  {
    title: "哪一个斜杠可以启动任务？",
    task: "在命令末尾加文字或另一条斜杠命令。试着让程序只处理最外层的一次选择。",
    controls: [
      ["开头", "/help", "/run", "/runner"],
      ["追加内容", "无", "解释用途", "/help"],
    ],
    async run(a, b) {
      const line =
        ["/help", "/run", "/runner"][a] + ["", " 解释用途", " /help"][b];
      const frames = [
        [10, "读取整行", line, "只清理首尾空白。"],
        [
          11,
          "核对本地帮助",
          line === "/help" ? "完整匹配" : "不匹配",
          "帮助入口只接受独立的 /help。",
        ],
      ];
      try {
        const result = route(line);
        if (result.kind === "help")
          frames.push([
            12,
            "本地帮助",
            result.text,
            "不需要向模型发送任何内容。",
          ]);
        else
          frames.push(
            [
              14,
              "识别边界",
              b ? "空格" : "行尾",
              "完整的运行命令后接分隔符或行尾。",
            ],
            [
              15,
              "任务原文",
              result.task,
              b
                ? "剩余文字只作为输入，不再解析为命令。"
                : "没有提供自定义问题，使用第一步的默认任务。",
            ],
          );
      } catch (error) {
        frames.push([16, "拒绝命令", "没有启动任务", error.message]);
      }
      return frames;
    },
  },
  {
    title: "一条调用被拆成几段？",
    task: "让读端展示所有片段或只接收完整内容。比较草稿长短、事件数量和实际执行次数。",
    controls: [
      ["项目名称", "北极星", "北极星冬季特别发布版"],
      ["面板显示", "逐段预览", "只看完整项"],
    ],
    async run(a, b) {
      const notes = notebook();
      if (a)
        notes.project = notes.project.replace("北极星", "北极星冬季特别发布版");
      let preview = "",
        parts = 0,
        shown = 0;
      const actions = [];
      const frames = [];
      const dispatch = guarded(notes, async () => true);
      for await (const e of stream(task, offline, async (call) => {
        actions.push(call.id);
        return dispatch(call);
      })) {
        if (e.event === "delta" && e.step === 2) {
          parts++;
          if (!b) {
            shown++;
            preview += e.data;
          }
        }
        if (e.event === "item" && e.step === 2) {
          frames.push([
            30,
            "拆分写入参数",
            parts + " 段",
            "每批最多八个码点，项目名称会改变总长度。",
          ]);
          frames.push([
            33,
            "读端展示",
            shown + " 段预览",
            b
              ? "面板忽略增量，仍在消费同一个流。"
              : "片段已拼成 " +
                [...preview].length +
                " 个码点，尚未用它执行工具。",
          ]);
          frames.push([
            37,
            "收到完整项",
            e.data.name,
            "传给界面的是独立副本，循环继续使用原始决定。",
          ]);
        }
        if (e.event === "result" && e.step === 2)
          frames.push([
            44,
            "确认写入",
            e.data.text,
            "回执对应 " + e.data.id + "，实际摘要为“" + notes.summary + "”。",
          ]);
        if (e.event === "done")
          frames.push([
            54,
            "结束",
            actions.join(" → "),
            "总计 " +
              actions.length +
              " 次工具执行，最后一次事件用于标记结束。",
          ]);
      }
      return frames;
    },
  },
];
