# 小组需求分析（实践 06）

- 小组：`applerere`
- 组号：第 5 组
- 基线提交：`c3cc91632d0a1950fb122605b190233f2aa0006e`（课程版 v1.5.2）
- 日期：2026-12-03

> 本文档由组内 5 人分工完成：组员 1 记录现状，组员 2 核对已有能力，组员 3 给出实现方案，组员 4 设计验收条件，组长汇总并提交 Issue。各部分均基于小组仓库源码（`c3cc916…`）与本机实测。

## 1. 现状分析

### 1.1 场景一：`/tree` 搜不到长回复正文里的关键词

**用户想完成什么**：在较长的对话历史中，快速定位某条长回复正文里的具体关键词。

**原版如何操作、实际结果**：

1. 输入 `/tree` 打开会话树，在 `Type to search:` 中输入界面列表中已显示的摘要词（如“面包”“基础骨架”）——能正常过滤出对应节点；
2. 改输入一个只出现在长回复正文中、列表里没有显示的词（如“性能优化”）——界面直接显示 `No entries found (0/0)`。

| 搜索词位置 | 结果 |
|---|---|
| 出现在消息开头 / 列表可见摘要 | 命中 |
| 出现在长回复正文较后位置 | 0 条，搜不到 |

![搜索可见摘要词可命中](images/scenario1-search-hit.png)

*图 1　搜索列表已显示的摘要词，能过滤出对应节点*

![搜索正文后段关键词无结果](images/scenario1-search-miss.png)

*图 2　搜索只存在于正文后段的关键词，返回 `No entries found (0/0)`*

**卡在哪里**：搜索只对“前 200 个字符”做字符串匹配，用户无法检索正文后段的信息；出现 0/0 后只能退出搜索、靠肉眼在长对话里翻找。

### 1.2 场景二：长正文不折叠，输出瞬间刷屏

**用户想完成什么**：在 Pi 输出长代码、长列表后，仍能快速回看上文，保持界面连贯。

**原版如何操作、实际结果**：让 Pi 写一个包含 5 种排序算法的 TypeScript 工具类，并要求先输出设计思路再输出代码。结果是：思考过程（thinking）有折叠/缩略处理，但**长篇正文与代码块没有任何折叠机制**，全量打印，瞬间铺满屏幕，前面的对话被顶到很远的位置。

![长正文全量打印导致刷屏](images/scenario2-long-output.png)

*图 3　长回复（设计思路 + 代码）全量输出，正文没有折叠，界面被占满*

**卡在哪里**：正文缺少折叠或独立查看机制，用户只能频繁滚动找回上文；工具输出能折叠、正文不能，能力覆盖不一致。

### 1.3 已有能力排查

核对依据：小组仓库主分支源码、`packages/coding-agent/docs/*` 文档，以及本地编译产物 `node .\packages\coding-agent\dist\cli.js --help` 的实际输出。

| 查验途径 | 发现 |
|---|---|
| `cli.js --help` 与交互命令列表 | 没有以“全文检索会话消息”为目的的命令；`--tools`、`tool_search` 搜的是工具定义，不是会话历史 |
| `docs/sessions.md`、`docs/cli.md`、`docs/keybindings.md` | 未提及会话树搜索的匹配范围，也没有消息全文检索的说明 |
| `tree-selector.ts` | `applyFilter()`（约 397 行）用 `getSearchableText()` 做 `includes` 匹配；`extractContent()`（890 行起）把正文 `slice(0, 200)` 截断后再参与匹配——这就是“只能搜到前 200 字符”的根因 |
| `tool-execution.ts` / `assistant-message.ts` | 工具输出有折叠（`setExpanded`，47–212 行）；助手正文没有任何折叠机制，只有一条截断错误提示 |
| 现有“变通”手段 | `--export` 导出 HTML 在浏览器里搜、`/compact` 压缩历史、终端滚动缓冲——都不是 Pi 原生的正文折叠能力 |

![命令与文档排查](images/check-help.png)

*图 4　`--help` 与命令列表排查：不存在会话消息全文检索能力*

![源码定位：正文前 200 字符截断](images/source-1-extract-content.png)

*图 5　`tree-selector.ts` 的 `extractContent()`：`extractFullContent(content).slice(0, 200)`*

![源码定位：工具输出的展开状态](images/source-2-expanded-flag.png)

*图 6　`tool-execution.ts` 的 `private expanded = false`：折叠只覆盖工具输出*

**结论**：两个场景都是真实的功能缺口，没有现成等价能力，可作为本次需求保留。

## 2. 场景与范围

**谁**：经常进行长对话、需要回看历史或阅读长代码的 Pi 使用者（本组同学在日常使用中均遇到）。

**需要什么结果**：

- 功能 A：`/tree` 搜索能命中消息正文任意位置的关键词，而不只是前 200 字符，并且能在结果行里看到命中片段；
- 功能 B：助手正文超过 20 个视觉行时自动折叠，按 `Ctrl+O` 展开/收起，与现有工具输出折叠的交互保持一致。

**如何触发**：功能 A 在 `/tree` 的搜索框输入即生效；功能 B 在助手消息渲染完成后自动生效，无需新命令。

**用户会看到**：

- A：搜索后列表出现原本搜不到的节点，行尾显示“关键词前后约 20 字”的片段，回车可跳转；
- B：长回复默认只显示前 20 行，末尾提示“还有 N 行（ctrl+o 展开）”，展开后显示全文，再按一次恢复折叠。

**本次交付范围**：

- 做：`tree-selector.ts` 的全文索引改造；助手正文的折叠组件；
- 不做：不改会话文件格式与持久化、不做跨会话全局搜索、不改模型调用逻辑、不调整工具输出的既有折叠阈值。

## 3. 实现思路

**总体结论：两处都采用“小范围修改现有源码”，不使用扩展接口。**

- 功能 A 的搜索逻辑在 TUI 组件 `tree-selector.ts` 内部。扩展虽然能通过 `ctx.sessionManager.getEntries()` 读会话，但无法替换 `/tree` 的界面，只能另起一个面板并重写列表渲染、过滤、标签等逻辑，工作量更大且与 `/tree` 割裂。
- 功能 B 的正文渲染发生在 `assistant-message.ts`。扩展可以通过 `pi.registerMarkdownTransformer` 改写文本，但拿不到渲染宽度与展开状态，无法注入“按宽度截断 + 可展开”的组件，因此仍需改核心代码。

### 3.1 功能 A：为 `/tree` 建立全文索引

| 步骤 | 改动内容 | 涉及位置 |
|---|---|---|
| 1 | 预建全文索引：新增 `searchIndex: Map<string, string>`，在 `flattenTree()` 中为每条记录写入小写全文。覆盖范围与现有 `getSearchableText()` 完全一致（message、custom_message、branch_summary、compaction、session_info、model_change、thinking_level_change、custom、context_edit、label 及节点标签），message 正文改用 `extractFullContent()`（894 行，不截断） | `tree-selector.ts` / `getSearchableText()` / `flattenTree()` |
| 2 | 限制索引长度：单条记录最多索引 20000 字符，超出部分不参与搜索，并在文档中写明限制 | `tree-selector.ts` |
| 3 | 修改过滤逻辑：`applyFilter()` 改为从 `searchIndex` 取文本匹配；列表显示仍用 200 字符截断，保证行长度不失控 | `tree-selector.ts` 约 397 行 |
| 4 | 标签同步：`updateNodeLabel()` 修改标签后同步更新索引，否则改完标签仍会命中旧值 | `tree-selector.ts` / `updateNodeLabel()` |
| 5 | 命中上下文提示：命中位置超过前 200 字符时，在行尾追加“前后各约 20 字”的片段 | `getEntryDisplayText()` |

成本估计：约 40–50 行，集中在 `tree-selector.ts` 一个文件；不改数据格式与持久化，兼容风险低。前提是索引覆盖范围与原 `getSearchableText()` 一致，否则会出现搜索回归。

### 3.2 功能 B：助手正文折叠

根因：`assistant-message.ts` 第 149–168 行把正文 `text` 块直接交给 `new Markdown(...)` 全量渲染，没有行数上限；而 thinking 块、工具输出都能折叠。

可复用的现成实现：`visual-truncate.ts` 的 `truncateToVisualLines()`（按视觉行截断并返回 `skippedCount`）；`bash-execution.ts` 的宽度缓存 + 截断写法（`PREVIEW_LINES = 20`）。

| 步骤 | 改动内容 | 涉及位置 |
|---|---|---|
| 1 | 新增折叠状态：`private expanded = false` 与 `setExpanded(v: boolean)`，状态变化时触发重渲染 | `assistant-message.ts` |
| 2 | 复用现有 `Ctrl+O`：`isExpandable()` 采用鸭子类型判断，只要实现 `setExpanded` 即自动纳入展开逻辑，无需新增快捷键 | `interactive-mode.ts`（仅需兼容） |
| 3 | 新增轻量组件 `CollapsibleMarkdown`，内部持有原 `Markdown` 组件，在 `render(width)` 后决定是否截断 | 新增文件 |
| 4 | 截断策略：非流式、视觉行数 > 20 且未展开时，保留前 20 行并追加提示“... 还有 N 行（ctrl+o 展开）”，提示样式复用 `keyHint("app.tools.expand")`；工具输出仍保持 10 行阈值不变 | `CollapsibleMarkdown` |
| 5 | 流式阶段不折叠，避免输出过程中内容反复跳动 | `CollapsibleMarkdown` |
| 6 | 宽度缓存：`cachedWidth` / `cachedLines`，因为 transcript 每帧都会重渲染 | `CollapsibleMarkdown` |

风险提示：不能在 `AssistantMessageComponent.render()` 返回的合并 `lines` 数组上做后处理式截断（该数组已混合正文、thinking 与错误提示），必须把截断包在单个 text 块外层。

### 3.3 模块划分（供实践 07 使用）

| 模块 | 负责内容 |
|---|---|
| 会话树全文索引 | `tree-selector.ts` 的索引构建、过滤、标签同步、命中片段 |
| 正文折叠组件 | 新增 `CollapsibleMarkdown`，接入 `assistant-message.ts` |
| 交互与键位 | 确认 `Ctrl+O` 复用路径、流式阶段行为 |
| 测试与回归 | `/tree` 过滤模式、标签搜索、工具输出折叠对比 |
| 文档与演示 | README 增补、验收脚本与演示素材 |

## 4. 验收条件

计数约定：终端宽度不小于 60 列；测试行均短于 40 列，1 个逻辑行 = 1 个视觉行；正文行数不含首尾空行。

### 4.1 正常使用：`/tree` 命中正文第 200 字符之后的关键词

- 前置：新会话中让 Pi 输出一段明显超过 200 字符的回复（例如“详细说明 Python 的 GIL，至少 6 段、每段不少于 80 字”），从正文第 200 字符之后选一个未在提问和其他消息开头出现的词 K；
- 基线版：`/tree` 搜索 K → `No entries found (0/0)`；
- 小组版：同样操作 → 至少出现该回复节点，行尾显示含 K 的上下文片段；回车可跳转并高亮；`Esc` 清空搜索、再 `Esc` 关闭面板。

**判定**：基线 0 条、小组版命中且可跳转，即通过。

### 4.2 边界情况：正文折叠的 20 行阈值

- 恰好 20 行：全部可见，无折叠提示，`Ctrl+O` 前后内容不变；
- 21 行：只显示前 20 行，L21 不可见，末尾提示含隐藏行数与 `ctrl+o`；按 `Ctrl+O` 后 L21 可见，再按恢复；
- 流式阶段：不截断、不折叠，不出现行数跳动；
- 无正文消息（仅工具调用）：不显示折叠提示。

**判定**：阈值两侧行为均符合即通过；20 行被折叠或 21 行未折叠均判不通过。

### 4.3 回归检查

- `/tree` 既有能力：搜索前 200 字符内的词仍命中；`Ctrl+D`/`Ctrl+T`/`Ctrl+U`/`Ctrl+L`/`Ctrl+A` 各过滤模式下可见节点数与基线一致；设置标签后按标签过滤、改标签后旧标签不再命中；回车跳转、`Esc` 逐级退出正常；
- `Ctrl+O` 工具输出折叠：30 行 bash 输出仍按原版预览行数折叠，展开/收起正常；`read` 工具输出仍按 10 行预览；不超过 20 行的普通回复不出现折叠提示。

**判定**：过滤模式节点数、标签搜索、跳转、两种工具输出的预览行数与基线一致，即通过；任何差异记为回归失败并附对比截图。

## 5. 分工与交付物

| 成员 | 负责 | 交付物 | 状态 |
|---|---|---|---|
| 组长 | 基线、范围、汇总、Issue | 提交号、本文档、Issue | 完成 |
| 组员 1 | 现状记录（场景一、场景二） | 操作步骤、结果、3 张截图 | 完成 |
| 组员 2 | 已有能力核对 | 命令与文档排查、源码定位（3 张源码截图） | 完成 |
| 组员 3 | 实现方案 | 两个功能的改动清单、成本与风险 | 完成 |
| 组员 4 | 验收设计 | 三条验收条件与判定标准 | 完成 |

## 6. 交付与后续

- 本次（实践 06）交付：本文档 + 小组仓库需求 Issue；
- 实践 07：按第 3 节的模块划分进入实现，沿用本文档的验收条件；
- 实践 08：按第 4 节执行验收，提交基线版与小组版的对比证据。

## 附录：证据截图索引

| 文件 | 说明 |
|---|---|
| `images/scenario1-search-hit.png` | 场景一：搜索可见摘要词可命中 |
| `images/scenario1-search-miss.png` | 场景一：搜索正文后段关键词返回 0/0 |
| `images/scenario2-long-output.png` | 场景二：长正文全量打印、刷屏 |
| `images/check-help.png` | 已有能力排查：`--help` 与命令列表 |
| `images/source-1-extract-content.png` | 源码：`extractContent()` 前 200 字符截断 |
| `images/source-2-expanded-flag.png` | 源码：工具输出的折叠状态 |
| `images/source-3.png` | 源码：正文渲染相关定位 |
