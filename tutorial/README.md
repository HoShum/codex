# Codex Harness 交互课

「读 NOTES.md，告诉我下个里程碑。」从第一次读取走到批准写入发布摘要，看看每一步由谁决定，用户能凭什么判断任务真的完成了。

直接打开 [index.html](index.html)。所有动画、实验、源码摘录和实战代码均可离线使用。若浏览器限制本地脚本，也可以从仓库根目录运行 `python3 -m http.server 4173 --bind 127.0.0.1 --directory tutorial`，在本机访问 `http://127.0.0.1:4173`。

- 前六课每课 10 节。用播放按钮或左右方向键看开场动画，点「3 段动画 · 3 个实验」按问题跳转。时序图每行都能点，选中一行可看接收方状态。尝试先预测下一步，再切换输入验证。
- 按 `/` 或打开「课程目录」查找课名、术语和函数。每课末尾可标记学完，保存位置是当前浏览器的本地存储。
- 顶部「讲义」可查看和下载 Markdown。每课目录内也有 README，下面是阅读路线。

| 阶段 | 课程                                                        | 试着回答                                 |
| ---- | ----------------------------------------------------------- | ---------------------------------------- |
| 原理 | [01 认识 Harness](01-harness/README.md)                     | 笔记刚刚被人改过，模型会知道吗？         |
| 原理 | [02 Agent 循环](02-loop/README.md)                          | 读到内容后为什么还要再调用模型？         |
| 原理 | [03 上下文管理](03-context/README.md)                       | 上下文放不下时，哪些证据要留下？         |
| 原理 | [04 工具路由与并行](04-tools/README.md)                     | 两次调用同一个工具，如何核对回执？       |
| 原理 | [05 审批与沙箱](05-permissions/README.md)                   | 为什么同意后，文件仍然没有写入？         |
| 原理 | [06 事件与恢复](06-recovery/README.md)                      | 没看到回复就中断，恢复时能直接重做吗？   |
| 走读 | [07 一次完整的 Turn 与 16 个源码专题](07-source/README.md)  | 哪几行让工具结果进入下一次请求？         |
| 实战 | [08 用 23 步写一个 Mini Harness](08-mini-harness/README.md) | 如何靠事件记录验证读写、审批和停止条件？ |

讲解基于 HoShum/codex 的 `cfbdbdcc4a6308425c91e70d30fca332f1bdd530`。图中笔记、调用编号、耗时和预算均为教学示例。[走读讲义](07-source/cases.md)的前 11 站聚焦常规直接工具调用，后 16 站按功能追踪分支和边界。每站有两处源码，可切换条件逐帧推演，点「定位源码」回到对应行。按文件名可以打开固定提交中的完整源码，需要网络和相应的 GitHub 读取权限。课程采用与 HoShum/swap_trade 的 tutorial 分支中 docs/evm 类似的分步演示、对照实验和讲义组织方式。使用的三套字体及其许可证在 [shared/fonts](shared/fonts/)。

## 按问题选路线

| 想弄清的问题                         | 先动手                            | 再找 Codex 代码               | 最后用 TypeScript 验证            |
| ------------------------------------ | --------------------------------- | ----------------------------- | --------------------------------- |
| JSON 完整时能不能马上执行？          | [事件分片](index.html#2/lab2)     | [记录调用](index.html#7/6)    | [逐步输出](index.html#8/8)        |
| 缓存和压缩怎样影响不同的内容？       | [移动时间戳](index.html#3/lab3)   | [压缩触发](index.html#7/18)   | [保留工具对](index.html#8/17)     |
| 已同意写入，还会丢掉别人的编辑吗？   | [模拟并发修改](index.html#5/lab3) | [局部编辑](index.html#7/15)   | [用旧稿校验替换](index.html#8/12) |
| 重启后会不会再写一次？               | [切换落盘时机](index.html#6/lab2) | [回放边界](index.html#7/25)   | [恢复日志](index.html#8/10)       |
| 子代理都交卷了，为什么仍要核对版本？ | [等待两份报告](index.html#6/lab3) | [等待与隔离](index.html#7/23) | [并行取证](index.html#8/21)       |

课程的章节设计参考 [bojieli/ai-agent-book](https://github.com/bojieli/ai-agent-book/tree/2531d2b58129fb6d625ddcb6f924e068b8fcd076/book)。可对读其中的「上下文工程」「工具」「Coding Agent 与通用 Agent」「Agent 的评估」与「多 Agent 协作」。本课用「北极星」发布任务重新设计案例，具体行为按上述 Codex 版本核对。

## 从空目录做到完整项目

从[第 8 课第一步](index.html#8)开始，先完成六步基础循环。点「运行基础循环」可在浏览器执行前五步的离线逻辑。允许写入，把上限调到 2 步，再调到 3 步。接下来继续新增同级文件，依次完成[运行与控制](08-mini-harness/runtime.md)、[记忆与协作](08-mini-harness/extensions.md)、[组合验收](08-mini-harness/capstone.md)。每一步均有完整源码和构建时保存的终端输出。点「回放组合验收」可逐行比较五种情形。

[逐段跟写讲义](08-mini-harness/workbook.md)把 23 步拆成 121 个片段。从「思路」读到「实验」，先对结果作出预测。切换条件前可以保留一帧作为对照。点「复现你的预测」可找出哪个条件会让另一个答案成立。试试在第 23 步展开「追踪导入」，选择 `stream`，接着选 `loop`，看主程序如何沿第 08 步找到第 03 步的循环。「跟写」里按顺序把片段追加到文件末尾，遇到跨段函数，整步写完再运行。「验收」里有程序输出和专门测试这一步的脚本。也可以在某一步下载起步包，用新目录试写，避免覆盖前面保存的练习。

已有完整课程文件时，在 `tutorial/08-mini-harness` 目录用 Node.js 24.2+ 运行以下命令。默认使用离线模型，项目笔记只存在于内存中。有些步骤会在临时目录中保存练习数据，后台检查运行固定的 Node 子进程。

```sh
node check-03.mjs
node experiment.mjs 05 0 1
node 06-agent.ts
node 06-agent.ts --approve
node 23-release.ts --approve --retry
node 23-release.ts --approve --conflict --undo
npm test
```

第 6 步另有可选的 Responses API 适配器。真实调用需单独提供 API 密钥，可能计费。第 7–23 步按照离线模型授课。流式输出模拟分片，工具服务使用内存传输的 MCP 子集，图片实验检查输入结构。练习没有开放任意命令执行，也不提供操作系统沙箱。

## 维护与打包

浏览课程无需构建。在包含对应 Codex 源码的仓库里，用 Node.js 24 和 Python 3 的标准库刷新课程。

```sh
cd tutorial
node build.mjs
node package.mjs
```

- 前六课的内容来自每个目录的 `lesson.js`，时序图和开场动画见 `shared/timeline.js` 与 `shared/scenes.js`。实验来自 `shared/labs.js` 和各课的 `labs.js`。修改讲解请编辑原始数据。
- 走读摘录来自 `07-source/` 下的 `source.js`、`cases.js`、`boundaries.js` 与 `branches.json`。构建会逐行对照工作区 Rust 源码并定位原理课引用。更换源码版本时同步核对摘录、说明、行号高亮和固定提交链接。
- 实战各步的设计与分段来自 `08-mini-harness/guides/`。`compile-workshop.mjs` 在临时目录按顺序拼出每个文件，与原文逐行比较，运行主程序和 `check-XX.mjs`，再用 `experiment.mjs` 中的实验检查不同条件下的结果。
- 构建生成前六课的 Markdown、`07-source/cases.md`、`08-mini-harness/workbook.md`、`shared/files.js` 和 `08-mini-harness/demo.js`。后者由前五步 TypeScript 转换，联网适配器只在本地 Node.js 中运行。
- 打包产物在 `dist/` 下，包含独立网页、课程源文件 ZIP 和可单独解压运行的实战 ZIP。
