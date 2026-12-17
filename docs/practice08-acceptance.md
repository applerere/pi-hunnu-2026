# 实践 08｜小组功能验收记录

- 小组：`applerere`（第 5 组）
- 小组仓库：<https://github.com/applerere/pi-hunnu-2026>
- 需求 Issue：<https://github.com/applerere/pi-hunnu-2026/issues/1>
- Project 看板：<https://github.com/orgs/applerere/projects/2>
- 验收日期：2026-12-17
- 验收人：`ChaPro657`（组长，非三项功能 PR 的主要实现者），按 README 在独立检出目录重新运行

## 1. 固定版本

| 版本 | 提交 | 说明 |
| --- | --- | --- |
| 课程版基线 | `c3cc91632d0a1950fb122605b190233f2aa0006e` | 课程仓库 `hunnuOpenSourceSoftware2026/pi-hunnu-2026` 的 `main` |
| 小组交付版本 | `5389c9672d0aa169596bba190a1aaa4fe7918489` | 小组仓库 `applerere/pi-hunnu-2026` 的 `main`（含 PR #5、#7、#8、#10、#11、#12） |

关键 PR：`#7`（/tree 全文索引）、`#8`（CollapsibleMarkdown）、`#10`（助手正文折叠 + Ctrl+O）、`#5`（回归基线测试）、`#11`（README 运行说明）、`#12`（20 行阈值回归测试修正）。

## 2. 运行环境与启动方法

- 环境：Windows 10/11，Node.js `v22.23.4`，npm `10.9.9`（根 `engines.node` 要求 `>=22.19.0`）
- 安装与构建（在仓库根目录）：

```bash
npm install --ignore-scripts
npm run build          # 首次需要联网拉取 models.dev 模型目录
# 若已有模型目录数据或网络受限：
npm run build:offline
```

- 启动与版本确认：

```bash
node packages/coding-agent/dist/cli.js --version
node packages/coding-agent/dist/cli.js
```

- 扩展加载方式：本次两项功能均通过小范围修改已有源码实现（`tree-selector.ts`、`assistant-message.ts`、`packages/tui` 的 `CollapsibleMarkdown`），**不需要加载额外扩展**。
- 示例输入与预期结果：
  - `/tree` 搜索：在一段超过 200 字符的回复中选一个只出现在 200 字符之后的关键词，输入 `/tree` 后在 `Type to search:` 中输入该词 → 小组版应列出该回复节点并在行尾显示关键词上下文；基线版返回 `No entries found`。
  - 长回复折叠：助手输出 20 行不折叠；输出 21 行时折叠为前 20 行，末尾出现 `... (1 more lines, ctrl+o to expand)`，按 `Ctrl+O` 展开为 21 行。

![小组合并版本地启动验证](images/practice08-quickstart.png)

*图 1　在小组交付提交 `5389c9672` 上构建并运行 CLI*

## 3. 验收用例与实际结果

验收探针在课程基线 `c3cc916` 与小组交付 `5389c9672` 两个检出上使用**相同的输入**运行：会话树中一条助手消息，开头含 `earlyword`，第 200 字符之后含 `lateword`；折叠用例为 20 行 / 21 行的普通多行助手正文。

| 用例 | 做什么 | 课程基线 c3cc916 实际结果 | 小组版 5389c9672 实际结果 |
| --- | --- | --- | --- |
| 正常使用：`/tree` 搜索正文 200 字符后的词 | 搜索 `lateword` | 命中 0 条（行尾无命中） | 命中 1 条，列表行显示关键词上下文片段 |
| 回归对照：搜索前 200 字符内的词 | 搜索 `earlyword` | 命中 1 条 | 命中 1 条（与基线一致） |
| 正常使用：21 行助手正文 | 渲染 21 行回复 | 21 行全部显示，无折叠 | 显示前 20 行 + `... (1 more lines, ctrl+o to expand)`；`setExpanded(true)` 后展开为 21 行 |
| 边界：恰好 20 行 | 渲染 20 行回复 | 20 行全部显示 | 20 行全部显示，不出现折叠提示 |
| 边界：21 行提示数量 | 统计隐藏行 | — | 提示 `1 more lines`，与实际隐藏 1 行一致 |
| 回归：流式输出不折叠 | 流式更新 21 行回复 | 不折叠 | 不折叠（回归用例通过） |
| 回归：仅工具调用/空正文 | 无文本文本块的助手消息 | — | 不显示折叠提示、不抛错（回归用例通过） |

![原版与小组版对比](images/practice08-compare.png)

*图 2　同一输入下课程基线与小组版的对比*

## 4. 回归验证

在小组交付提交 `5389c9672` 上运行：

```bash
cd packages/coding-agent
node ../../node_modules/vitest/dist/cli.js --run test/practice07-regression.test.ts test/tree-selector.test.ts test/assistant-message.test.ts
```

结果：3 个测试文件、**59 项全部通过**。覆盖：

- `/tree` 五种过滤模式可见节点数与基线一致：default 6、no-tools 5、user-only 3、labeled-only 1、all 7；
- 前 200 字符内关键词仍可命中、多词 AND、标签搜索与改名、回车跳转、`Esc` 逐级退出；
- `Ctrl+O` 对工具输出的预览行数不变（bash 20 行、read 错误输出 10 行、fallback 10 行）；
- 20 行正文不折叠、21 行正文折叠并提示、流式不折叠、仅工具调用/空正文无折叠提示。

![回归测试结果](images/practice08-tests.png)

*图 3　交付版本上 59 项测试全部通过*

构建与启动验证：`npm run build:offline` 退出码 0，输出 `Built packages\coding-agent\dist\bundle (84 files, 9.3 MiB)`；`node packages/coding-agent/dist/cli.js --version` 输出 `1.5.2`。

## 5. 结论

对照实践 06 的需求 Issue（#1）的三类验收条件，课程基线中 `/tree` 只能索引正文前 200 字符、长回复无折叠；小组交付版达到约定行为，边界与回归用例全部通过。需求 Issue 已在验收通过后关闭并标注交付版本。
