import { release } from "./23-release.ts";

export default [
  {
    title: "最后都是空字符串，哪一次真的写过？",
    task: "先只打开批准，再开启回退。把现场改成已有草稿，观察哪一步阻止了回退。最后加入连接故障，核对模型尝试和日志数量。",
    controls: [
      ["本轮许可", "拒绝", "允许", "允许后撤回"],
      ["现场条件", "正常", "首次断线", "同事先改", "断线且有新稿"],
    ],
    async run(a, b) {
      const rows = [];
      const outcome = await release(
        {
          approve: a !== 0,
          undo: a === 2,
          conflict: b >= 2,
          retry: b % 2 === 1,
        },
        (...args) => rows.push(args),
      );
      const find = (title) => rows.find((row) => row[0] === title);
      const counts = find("主循环模型尝试");
      const response = rows.find((row) => row[0] === "回执" && row[1] === "c2");
      const frames = [
        [
          44,
          "生成草稿",
          find("拟稿")[1],
          "生成草稿在独立分支里完成，尚未尝试主线写入。",
        ],
        [
          52,
          "交叉核对",
          find("核对").slice(1).join(" · "),
          "时间与受众均符合预演约定，允许继续检查权限。",
        ],
        [
          65,
          "主循环首次请求",
          b % 2 ? "连接中断，重新请求" : "成功交回读取请求",
          b % 2 ? "新增一次模型尝试，仍未出现写请求。" : "这次没有故障注入。",
        ],
        [
          77,
          "写入回执",
          response[2],
          b >= 2
            ? "写入前同事插入了草稿。已有内容不符合自动审批的空白条件。"
            : a === 0
              ? "没有获得本轮写入许可。"
              : "本次动作符合受限审批，实际结果仍要核对。",
        ],
        [
          90,
          "复核主循环",
          "尝试 " + counts[1] + " 次 · 日志 " + counts[3] + " 条",
          "这里不计算分支和调查者的请求。只把完整决定、结果与用户消息放进日志。",
        ],
      ];
      if (find("后台校验退出码"))
        frames.push([
          96,
          "子进程退出",
          "退出码 " + find("后台校验退出码")[1],
          "说明送入检查器的文本非空、没有超长。当前内容还要与快照相同。",
        ]);
      const line =
        outcome.status === "未写入"
          ? 91
          : outcome.status === "已回退"
            ? 101
            : 103;
      frames.push([
        line,
        "交付状态",
        outcome.status + " · " + JSON.stringify(outcome.summary),
        line === 91
          ? "没有通过本轮写入验收。保留现场，跳过后台检查和撤回。"
          : line === 101
            ? "本轮曾写入成功，随后按要求返回早先的副本。"
            : "提交经过检查的内部摘要。本例不会对外发布。",
      ]);
      return frames;
    },
  },
];
