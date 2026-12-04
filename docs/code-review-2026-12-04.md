# Whole-repository review, 2026-12-04

A read-only review of the whole repository at `59bd0cd` (0.6.2-jw.13). The file:line references point at that commit; later commits move them.

| Finding | Status |
|---|---|
| 1 credentials reaching state unmasked | fixed in 0.6.2-jw.20 (`5b60b5b`) |
| 4 background tasks settled by quoted notice text | fixed in 0.6.2-jw.20 (`5b60b5b`) |
| 5 background start, event and end not claimed atomically | fixed in 0.6.2-jw.20 (`5b60b5b`); identical monitor events dedupe by a 10 s window, the notices carry no event id |
| 11 a pending ask past the 160-entry cap never settles | fixed in 0.6.2-jw.20 (`5b60b5b`) |
| 2, 3, 6–10, 12–18 | open |

The review follows as written.

---

# Flightdeck 全仓只读审查

审查覆盖指定的十个文件，以本地提交 `59bd0cd`（`0.6.2-jw.13`）为准。审查期间 HEAD 从 `cf5941e` 前进到 `59bd0cd`，报告已纳入新增的后台面板边框及测试改动。我没有修改文件，最后检查时工作区干净。

建议优先修复三处：**脱敏遗漏、发布时验证了错误的文件版本、检查脚本可能终止其他会话。**

## P1 · 优先修复

1. **凭据可以原样进入插件状态和面板。** 脱敏表达式漏掉 JSON 中带引号的 `authorization` 键所携带的 Basic 凭据，也会在含转义引号的密码值中途结束匹配。后台架构师的 `adviceLine()` 先取首行再脱敏，多行带引号的值因此只会遮掉首段。另有直接绕过脱敏的路径，包括原样保存 `agent.spawn` 的 `e.name`，以及把任务通知全文保存到 `seenNotices`，其中可能含命令输出。**修复方向**：在提取首行、截断和写入前对完整输入脱敏，补齐带引号字段及转义处理，清理 agent 名称等显示字段，并用事件标识或固定长度摘要去重，避免保留通知正文。前三种脱敏遗漏已用无敏感内容的本地探针确认。 `hooks/core.ts:426` · `hooks/core.ts:758` · `hooks/register.tsx:285` · `hooks/register.tsx:735`

2. **发布门禁验证的是工作区，推送的是另一份内容。** 部分暂存时，`bin/check.sh` 和 pre-push 都从当前工作区读文件，`git commit` 却提交索引。未暂存的修复能让本地检查通过，随后有缺陷的提交已被推到 `main`。普通 push 也能推送与当前检出内容不同的 ref。最后的安装比对同样读取工作区，可能在发布成功后误报不一致。**修复方向**：发布前固定并验证将提交的树，pre-push 按实际推送的对象验证，安装后按已推送 SHA 的文件内容比对。 `bin/ship.sh:22` · `bin/ship.sh:42` · `.githooks/pre-push:3`

3. **检查脚本会按路径匹配终止其他 Claude Code 进程，异常退出又可能留下自己的进程。** 两个 checkout 同时使用同一缓存版本时，一个检查结束就可能终止另一个检查或交互会话。`pkill -f` 匹配整条命令行的正则，无法证明进程属于这次运行。清理没有 `EXIT` 或信号 trap，`disown` 后也没有等待子进程退出。脚本还会提前删除共享的 `.claude-plugin/types`，并最终只检查四个预期文件中的一个。**修复方向**：在独立临时目录和可追踪的进程组中生成类型，安装 trap，按本次运行的 PID 清理并等待退出，再校验完整文件集和生成版本。 `bin/check.sh:45` · `bin/check.sh:51` · `bin/check.sh:58`

## P2 · 功能与状态错误

4. **后台任务的状态可能被普通文本改写。** `turn.start` 会在整段文本里搜索任务标签，`session.append` 处理所有 `user` 行，未检查 `origin` 或 `agentId`。用户粘贴通知样例时，只要其中引用了当前任务 ID，面板就可能把任务标为结束，还可能丢掉同一条 prompt 的其他文字。**修复方向**：从带有可信 `task-notification` 来源的事件或 transcript 行接收通知，限制到正确的会话和 loop，并保留同一条消息里的普通文本。 `hooks/register.tsx:469` · `hooks/register.tsx:686` · `hooks/core.ts:129`

5. **后台任务的启动、事件与结束没有统一的原子状态转换。** 两次正文完全相同的 Monitor 事件会被当成一次。未知任务的通知也会在确认任务存在前被记为已见，后续副本到达时便可能被吞掉。任务若在 `tool.call` 写入开始记录之前结束，之后会留下仍在运行的条目。`TaskStop` 与结束通知同时到达时，两边也可能先读到同一条记录并各写一条结束日志。**修复方向**：按会话、任务与稳定的事件身份关联；为先到的结束事件保留有界记录；在一次 reducer 更新中认领结束，只由认领成功者写日志。用实际的 `Bash.backgroundTaskId`、`Monitor.taskId`、`TaskStop.task_id` 契约构造交错顺序测试。 `hooks/register.tsx:250` · `hooks/register.tsx:274` · `hooks/register.tsx:289` · `tests/flightdeck.test.ts:1647`

6. **日志滚动会接管没有日志的面板，并且使用了两套不同的滚动范围。** dock 有 `bodyRows` 就把 `isLogScrollable` 设为真，哪怕使用 `mini` 或配置隐藏了 `log`。查看单个 agent 时，滚动按全局日志长度限位，渲染却按过滤后的长度限位，因此可能滚动多次才重新看到内容变化。`offset` 是宿主已夹紧的目标，`offset - by` 在边界处无法还原原位置。模块级变量也会被最后一次渲染的 surface 覆写。**修复方向**：按面板实例和日志过滤条件保存滚动状态，仅接管实际显示且有溢出的日志，按可见行数限位，并用 `ui.scroll` 的消费语义阻止父面板移动。 `hooks/register.tsx:171` · `hooks/register.tsx:839` · `hooks/register.tsx:1495` · `hooks/register.tsx:1622`

7. **切换到其他 pane 后，Claude Code 的 StatusLine 仍可能隐藏。** hook 只检查 `isPlaced`，而宿主用 `isShown` 表示当前显示的 tab。Flightdeck 已放置但退到后台时，仍会返回空 `Box`。如果宿主没有 `$.ui.panes`，直接调用产生的同步错误也早于链上的 `.catch()`。**修复方向**：检查当前 terminal 上 Flightdeck 是否既已放置又正在显示，处理 tab 切换的重绘，并在读 API 前检查方法存在。测试加入 `isPlaced: true, isShown: false`，以及实际切换和关闭。 `hooks/register.tsx:823` · `tests/flightdeck.test.ts:1572`

8. **发布脚本可能等待错误的 GitHub Actions run。** 脚本在 push 之后读取 `HEAD`，再取该 SHA 的第一条 Actions run。若本地 HEAD 在 push 后移动，或者该 SHA 同时有 PR、手动触发或其他 workflow 的 run，脚本可能等待另一条记录并据此更新已安装插件。**修复方向**：push 前固定 SHA 并推送该对象，按 SHA、`CI` workflow、`main` 和 `push` 事件共同选择 run。 `bin/ship.sh:26` · `.github/workflows/ci.yml:1`

9. **恢复的 Advisor 和其他 loop 可能继续显示为已结束。** Advisor 用 agent ID 作为 consult ID，同一个 Advisor 经 SendMessage 恢复时，`startConsult()` 会忽略已经关闭的同 ID 记录。与此同时，hook 仍能写出新 consult 的日志并设置 reviewing。其他 loop 的 `stepLoop()` 更新步数时也保留旧的 `isDone: true`。并发 review 中，任一个 consult 结束就会清掉共享的 reviewing 标记。**修复方向**：用单次 run 的标识跟踪 consult 和 completion，从尚未结束的 consult 派生 reviewing，新 run 开始时重新激活 loop。Advisor 恢复后 `isAdvising` 仍为 false 和 loop 不重新激活，均已用 reducer 探针确认。 `hooks/core.ts:533` · `hooks/core.ts:625` · `hooks/register.tsx:214` · `hooks/register.tsx:721`

10. **迟到的 hook 可以把旧会话或旧 run 的状态写进当前视图。** `resetAll()` 分多次 `await` 清理 atom，`tool.call`、`turn.step` 和 `turn.complete` 在异步返回后仍按当时的当前状态写入。比如 `/flightdeck reset` 后，早已开始的 Bash 调用才返回，就会把旧任务及其日志重新加回来。类似地，agent 若在 `agent.spawn` 返回前完成，完成路径找不到 card，随后 spawn 又会创建一张 `running` 卡。**修复方向**：为重置和会话切换增加 generation，写入时检查所属 generation 和 run ID；按 agent ID 暂存先到的完成状态并在建卡时合并。 `hooks/register.tsx:311` · `hooks/register.tsx:636` · `hooks/register.tsx:721` · `hooks/register.tsx:760`

11. **Gate 的待决权限计数可以永久卡住。** `trimRecent()` 最后有 160 条硬上限。第 161 个未决 `ask` 会逐出最旧的一条，但 `totals.ask` 未同步处理，之后即使收到该调用的结算，`settleCheck()` 也找不到它。现有测试只在一个 `ask` 后加入大量已结算记录。**修复方向**：独立保存待决索引和有界展示历史，为确需淘汰的待决项定义计数语义。已用 161 条合成记录确认最早的 `ask` 无法结算。 `hooks/core.ts:468` · `hooks/core.ts:491` · `tests/flightdeck.test.ts:167`

12. **日志行数预算与实际布局脱节。** `used` 为隐藏或为空的 main、gate、receipt 继续计费，wide 也累加左右栏而非用两栏高度的最大值。相反，窄屏换行、长展开详情以及桌面 SVG 的额外高度没有完整计入。只显示 `log` 的 40 行桌面 pane 也只预算出 15 条日志。终端 flex 路径虽然绘制更多，但仍用同一估算决定滚动条拇指的位置。**修复方向**：按实际可见面板与当前列宽计算高度，wide 取两列最大值，并让日志及滚动条使用同一个可见高度；覆盖 log-only、短屏、宽屏和长详情组合。 `hooks/register.tsx:1487` · `hooks/register.tsx:1699` · `hooks/core.ts:681`

13. **窄屏换行仍会丢内容或溢出。** 24 列强制 `wide` 会产生两个 11 列子栏，单张 agent card 却至少 20 列。`rowsOf()` 仅给超宽的单 span piece 设置 `fill`，超宽多 span piece 到 `line()` 会被丢掉。带 `fill` 的后台行又绕过预算，事件数和倒计时就能占满标题之外的空间。`cellWidth()` 按码点计数，中文宽字符和组合字符会让实际宽度与预算进一步偏离。**修复方向**：两栏不足最小内宽时改用单栏，按终端显示宽度切分或截断 piece，明确给 `fill` 留出的空间，并把中文、极窄 `wide` 和带计数的 Monitor 加入覆盖。 `hooks/register.tsx:882` · `hooks/register.tsx:968` · `hooks/register.tsx:1299` · `hooks/register.tsx:1387` · `hooks/core.ts:697`

14. **日志折叠会丢掉工具身份，200 行上限也没有限制字节数。** `Agent` 和 `SubagentHandback` 在通用日志分支前返回，因此拒绝或失败的调用也可能没有工具日志。两个不同 MCP server 的同名工具会合并成同一个计数，较长的工具名还会在解析前被截断。长时间的一组调用可以持续向单行加入不同名字。展开卡片也保存了完整 agent 描述，通知去重缓存虽然限制了条目数，单条正文仍不限长。**修复方向**：从完整工具 ID 维护有界的结构化计数，渲染时再缩写；为提前返回的调用补齐终态日志；对脱敏后的字段设字节预算。 `hooks/register.tsx:177` · `hooks/register.tsx:645` · `hooks/register.tsx:740` · `hooks/core.ts:100`

## P3 · 脚本边界、测试与文档

15. **macOS Bash 的错误传播和字符串处理有缺口。** `claude=$(engine "$v")` 中 Bash 3.2 默认不继承 `errexit`，`npm install` 失败后函数还会 `echo` 路径，原始失败因此丢失。缓存只检查二进制是否能运行，未核对版本。Types 启动配置用 `printf` 直接插入路径，带引号或反斜杠的合法目录名可生成无效 JSON。`ship.sh` 用 `sed` 直接替换版本，未校验版本或替换结果，安装校验也按换行读取 `git ls-files`。**修复方向**：显式传播失败并比较实际版本，用 JSON 工具生成配置和更新 manifest，以 NUL 分隔处理 Git 路径。 `bin/check.sh:17` · `bin/check.sh:48` · `bin/ship.sh:19` · `bin/ship.sh:42`

16. **几项测试可以通过而没有验证标题所称的行为。** “8 行”测试数的是树的一级 children，文字多行也只算一个。“窄标题截断”只查找完整字符串，没有断言 `wrap="truncate"` 或实际显示结果。“无 architect”搜索旧标签且未启用或观测 StatusLine。“隐藏 panels”没有先制造可见的 Gate。后台去重用例吞掉 append 错误，也没有证明第二份 Monitor 通知成功走过预期路径。StatusLine 和 Advisor 设置用例还可提前 `return`。**修复方向**：为每项测试加入可见的正对照，检查关键 render props 与事件输入，明确标记跳过，并确保至少有一条 CI 运行真正进入新 API 的断言。 `tests/flightdeck.test.ts:345` · `tests/flightdeck.test.ts:515` · `tests/flightdeck.test.ts:556` · `tests/flightdeck.test.ts:1578` · `tests/flightdeck.test.ts:1617` · `tests/flightdeck.test.ts:1631` · `tests/flightdeck.test.ts:1669`

17. **轮中 prompt 日志读取的是改写前的文本。** `prompt.submit` 等待 `next(e)` 返回并检查是否被丢弃，但仍从 `e.text` 生成日志。下游 hook 改写或掩码的 prompt 因此会在 Flightdeck 上显示原始措辞。**修复方向**：从成功结果的 `r.text` 生成日志并继续执行自己的脱敏，测试下游改写及拒绝。 `hooks/register.tsx:447` · `tests/flightdeck.test.ts:614`

18. **README、manifest 和贡献指南有多处行为说明已过时。** README 顶部描述按模型完整窗口计算上下文，面板表和推断章节却仍写按 compaction window。`panels` 默认值漏了 `background`，而 manifest 与实现都包含它。`motion` 仍宣称会控制连接线，但 fork 固定 `showRails = false`。README 说按配置顺序显示各 panel，wide 实际将它们分组并把 cache、log 放到底部。fork 的安装示例也仍指向上游。贡献指南的「所有输入先脱敏」「hook 从不改写或延迟」与上述数据路径、`ui.scroll` 改写及多个 `next(e)` 前的等待不符。**修复方向**：按当前 fork 的实现更新这些说明，分别解释两个 StatusLine 行为及其宿主版本要求，并明确安装 fork 的入口。 `README.md:30` · `README.md:71` · `README.md:93` · `README.md:145` · `README.md:158` · `.claude-plugin/plugin.json:42` · `CONTRIBUTING.md:49`

**验证范围。** 三个 shell 文件通过 macOS Bash 3.2 语法检查和 ShellCheck。另用只读 Bun 探针核对了脱敏、待决计数、恢复状态、工具折叠和布局计算，并查阅了本机 Claude Code 生成的 API 类型。未运行完整插件测试矩阵、交互式 TUI 或发布流程。涉及真实通知投递顺序、跨 hook 竞争和宿主渲染的条目基于代码及 API 契约分析。