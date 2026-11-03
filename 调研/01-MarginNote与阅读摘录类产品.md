# 01 MarginNote 深度拆解与"阅读→摘录→导图"类同类产品调研

> 调研日期：2026-11-02。所有结论标注来源与日期；未能核实的内容明确标"未核实"。
> 工具说明：中文搜索工具(metaso)额度中途耗尽，知乎、少数派部分页面被付费墙/反爬挡住，因此中文社区口碑部分以官方论坛 + 间接检索为主，样本偏少，结论需结合后续访谈验证。

---

## 0. 一页结论

1. **MarginNote 已进入 MN5（2026-10）**，仍然只有 iPhone / iPad / Mac（+ visionOS），**没有 Windows、Android、鸿蒙版本**。官方 2022 年论坛回复称 Windows 是"不可能的项目"，2023 年用户询问鸿蒙无官方回复。
2. MN 的核心设计是 **"一张卡片 = 原文高亮 = 脑图节点 = 复习闪卡"** 的单一数据单元，这是它与"Zotero + XMind"这类拼装方案的本质区别。
3. Windows 上的直接替代品只有 **BookxNote Pro**（Windows + Android，国产，买断约 66 元起，中文界面）和少量新产品（阅析笔记，未核实成熟度）；**鸿蒙原生上未找到任何"PDF摘录+脑图联动"产品**（未核实，非"确认不存在"，只是检索不到）。
4. 海外同类产品多数要么偏白板（Heptabase、Scrintal、Muse）、要么已停服/改名（Kosmik 2026-05-31 关停、Muse 改名 Allume）、要么状态不明（Polar）。**"阅读 + 摘录 + 脑图 + 复习"完整闭环且覆盖 Windows + 鸿蒙，是明确空白。**

---

## 1. MarginNote 版本演进、平台与定价

### 1.1 时间线（来源：官方 What's New 页 https://www.marginnote.com/en/whats-new/ ，抓取于 2026-11）

| 版本 | 时间 | 要点 |
|---|---|---|
| MN3 | 2018-07-31 | 以"读-批注-复习"重构；文档模式/学习模式；自动卡片、自动脑图、OCR、卡片牌组 |
| MN 3.6.4 | ~2020 初 | Title Link（标题链接）：卡片标题变成关键词，在新文档中自动高亮并链接回原卡片 |
| MN 3.6.7 | ~2020 中 | 插件系统（JavaScript addon） |
| MN 3.7 | ~2021-02 | 脑图手写（Pencil 笔迹转文字成节点）、子脑图 |
| MN4 | 2024-05 | 产品形态重构为 文档 / 学习集(Study Set) / 复习 三大模块；扩展笔记(Extended Note)、手写图层、概念连线图(Concept Link Map)、卡片墙(Card Wall)、B站/YouTube 视频导入、卡片内联编辑；三档定价 Basic/Pro/Max |
| MN 4.2 | 2025-10（论坛公告 2025-10-07） | AI 嵌入文档/脑图/卡片流程：Ask 悬浮窗、Chat 侧栏、AI 目录、全文问答、脑图大纲/子脑图/框架重排、挖空与批量润色、手写转 Markdown(含公式)、Markdown 卡片支持 Mermaid；所有 AI 操作有 Accept/Reject 确认 |
| Zotero Connector α | ~2026-02 | 官方双向集成 Zotero（回链、自定义字段），α 阶段 |
| MN 4.3 | ~2026-03 | 新数据架构：版本快照、定时自动备份、完整导出 |
| MN 4.4 | 2026-05 | 沉浸模式（阅读/书写/回忆三态）、Liquid Glass 视觉、基于苹果端侧智能的 AI 提示 |
| **MN5 5.0.0** | **2026-10** | 模板系统（Standard 模板含 摘录/手写/整理/回忆 四种场景界面，可切回经典 MN4 界面）；模板库；新首页；AI 回答可存入脑图；iCloud 同步状态更清晰；iPhone Duo 双栏；卡片截图批注；全卡片手写；**MarginNote CLI**（让用户电脑上的 AI 助手读取学习资料、辅助整理，在 Lab 中启用，编辑需 Max）；App Store 页显示 5.0.1 已于数日内发布（主页批量选择/合并学习集、全库 PDF 文本搜索、iCloud 优先同步笔记并把原文档排队、大库性能与崩溃修复） |

来源补充：App Store 美区页 https://apps.apple.com/us/app/marginnote-5-ai-notes-mindmap/id1531657269 （2026-11 抓取，5.0.1，评分 4.5/5，739 条）。

### 1.2 平台（已核实）

- iPhone / iPad：iOS/iPadOS 17+；Mac：macOS 14+（Mac App Store 或官网直装 DMG）；Apple Vision：visionOS 1.0+。官网 https://www.marginnote.com/ 与 App Store 均**未提及 Windows / Android / 鸿蒙**。
- 开发商态度：
  - 官方论坛 2022-05-04，客服称 Windows"not a question about will, and at the moment our team can't do this"，并称工作量可能超过现有所有项目总和，"an impossible project"（https://forum.marginnote.com/t/enough-marginnote-windows-and-android/5296）。
  - 2023-12-03 官方中文论坛有人问鸿蒙版，无官方回复，用户转述"开发者一直表示不考虑做"（来源为用户转述，非官方原话）（https://bbs.marginnote.com.cn/t/topic/47306）。
- 结论：**不要指望 MN 官方进入 Windows/鸿蒙**。其技术栈（原生 Apple 框架、Pencil、iCloud/CloudKit）与 Apple 深度绑定。

### 1.3 定价与商业模式（官方定价页 https://www.marginnote.com/pricing ，2026-11 抓取；价格因地区而异）

| 渠道/档位 | 价格 | 平台 | AI 额度 |
|---|---|---|---|
| App Store Pro（买断） | ¥88 / $12.99 | iPhone、iPad（不含 Mac） | 一次性 500 点，无月度赠送 |
| App Store Max 年订阅 | ¥118/年 / $16.99（1 个月试用） | iPhone、iPad、Mac | 起始 500 + 订阅期内每月 500 |
| App Store Max 买断 | ¥368 / $51.99 | 同上 | 起始 500 + 购买后 3 年内每月 500 |
| Mac 官网 DMG Standard | ¥249 买断（Paddle 激活码） | 仅 Mac | 不含月度 AI 额度 |
| Mac DMG Premium 加购 | +¥70 | 仅 Mac | 视渠道条款 |
| AI 点数充值 | 500点 ¥10 / 3000点 ¥52 / 20000点 ¥298 | — | — |

- MN5 对 MN4 用户免费；MN3 用户 iOS 需付费升级到 Pro（美区 $4.99），再升级 Max 需另付；App Store 与 DMG 授权互不通用。
- 模式总结：**"基础买断 + 高级买断/订阅 + AI 点数"**，买断为主、订阅为辅，AI 为主要新增变现点。Pro 不含 Mac、Mac 又单独卖，是用户最容易困惑的点（见第 3 节）。

---

## 2. 核心概念与交互（操作层面）

> 资料来源：官方 Features 页（https://www.marginnote.com/en/features/ ）、首页、论坛公告。MN 官方页面未写出每个手势的步骤，下面标注"（官方描述）"的是官方明确写的，"（推断/通用）"是根据 MN3/MN4 的一贯设计与第三方文章的概括，实现时请自己实机核对。

### 2.1 组织结构：文档 → 学习集 → 复习

- **文档(Document)**：PDF、EPUB、网页、视频(mp4/m4v/mov，B站/YouTube)、音频(mp3/m4a)。**必须先导入 MN 沙盒再阅读**（少数派文章指出这会导致文档在各文件夹堆积、难查找；MN4 起加了"外部文件库/外部文件夹链接"，高级版可连硬盘、云盘）。
- **学习集(Study Set，MN3 叫"笔记本")**：一个学习项目的容器。**一个学习集可挂多本文档**，所有文档的摘录都进入同一棵脑图。MN5 首页支持批量选择、分类、删除、合并学习集。
- **复习(Review)**：独立模块，按牌组/今日复习，含间隔重复。MN5 首页把"今日复习"提到一次点击可达。
- 文档内有"折叠重组(Foldout Recomposition)"：通过目录重排章节、合并书籍、折叠章节；"Book Compile"可跨书拼接成自定义书（官方描述）。

### 2.2 摘录 → 卡片

- 工具：Excerpt（文字选区摘录）、Block Selection（框选，用于图片/公式/图表）、Title Link、Continuous Excerpt（连续摘录，跨段落/页累积为同一张卡）（官方描述）。
- **一张卡片是单一数据单元**：在文档里表现为高亮，在脑图里是节点，在复习里是闪卡（官方描述）。
- 卡片结构：摘录内容 + 标题(可作关键词) + 评论/批注（文字、图片、手写、语音）。
- 图片摘录可接 OCR（MN4 起 OCR 分为"快速 OCR"与"AI OCR"；高阶 OCR 在 Max 内）。
- **扩展笔记(Extended Note)**：长按 PDF 空白处创建不依附于某句话的书写空间，可内联、放页边或折叠（官方描述）。
- **Title Link**：把卡片标题当"关键词"、批注当"定义"，之后读新文档时匹配词会自动高亮，点击跳回概念卡片（官方描述）——这是 MN 区别于普通摘录工具的"概念网络"设计。

### 2.3 卡片 → 脑图 / 大纲（双视图）

- 摘录出来的卡片**自动进入学习集的"未整理/总览"脑图**，用户再拖拽到合适层级；层级由脑图树结构决定。
- **脑图与大纲是同一份数据的两个视图**：大纲视图是纯文本层级列表（官方描述："Outline: a plain-text, hierarchical view of the same map data"）。
- 脑图能力（官方描述）：无限画布、手绘笔迹随节点移动；多画布图层可引用已有卡片；脑图图层（只显示高亮层或草稿层）；子脑图；概念连线图；卡片墙/卡片盒看板（多级分组、过滤）。
- 卡片合并：拖动一张卡到另一张上可合并为一张（多个摘录并入同一张卡，推断/通用，MN4.1.8 App Store 更新说明另提到"学习集合并"）。

### 2.4 文档与脑图联动（分屏）

- 经典布局是**左文档、右脑图/大纲的分屏**，可调比例；iPad/Mac 有多窗口（MN5 有"文档窗口"和"整理布局 Arrange layout"，5.0.1）；iPhone 用 MN5 的 **Duo 模式**做原文 + 笔记双栏。
- **回跳原文定位**：点击脑图节点/卡片上的来源链接，左侧文档自动跳转到对应页并高亮摘录区域（核心体验，推断/通用，各第三方介绍一致）。
- 双文档并排对比，滚动同步，笔记回链到各自原页（官方描述 "Side-by-side comparison"）。

### 2.5 标签、颜色、链接、层级

- 颜色：高亮颜色是**语义标记**（如红=重点、黄=定义），用户可自定义；论坛评价中"给标注打标签"被称为 MN 最大创新之一（https://forum.marginnote.com/t/a-review-of-margin-note-after-a-first-test/716 ，年代较早）。
- 链接：卡片间"链接"(双向)，Title Link，MN 笔记链接可粘贴到 Obsidian 等外部工具实现反向跳转（见 marginnote-companion 插件）。
- 层级：脑图父子关系；"评论"区 vs "子节点"的区别是新手常见困惑点（推断，来自论坛"学习曲线"类吐槽）。

### 2.4b 手写与批注

- 手写面向 Apple Pencil：页面直接手写、脑图手写、页边手写、问题卡手写；MN5 增加全卡片手写（官方描述）。
- 手写图层(Handwriting Layers)、手写笔记本（无限页，多种页面线格）、多层涂写(Multi-layer Scratch，同一本书多遍批注可切换)、场景录制(Scene Recording，记录笔顺、页面状态与交叉链接位置供回放)（官方描述）。
- 4.2 起可"手写转 Markdown（含公式）"。

### 2.6 复习 / 闪卡 / 间隔重复

- **Recall（回忆）**：官方的特色玩法——
  - Document Recall：隐藏高亮和手写，在书中做挖空(cloze)，折叠扩展笔记卡；
  - Mind Map Recall：逐步折叠脑图，隐藏附着手写，部分或全部隐藏卡片内容，逐步给提示（官方描述）。
- 另有传统间隔重复牌组；MN5 的 Recall 有新设置，复习时手写与选区显示改进。
- MN4.4 起的"AI 提示模式"用苹果端侧智能。
- 即：**不只是 Anki 式的问答卡，而是"沿着自己做的脑图去回忆"**，值得借鉴。

### 2.7 AI（MN4.2 起，MN5 强化）

- Ask/Chat、AI 目录、全文问答、AI 拆书(AI Breakdown)、翻译、摘要、问题提取、挖空、批量润色、脑图整理；MarginNote Agent（Max，耗点数）；MN5 的 CLI 允许外部 AI 助手读学习资料。
- AI 为"嵌入工作流 + 人工确认"，而非独立聊天框；联网模型发送文本/图片给服务商（App Store 隐私说明）。
- 定价：AI 点数制，见 1.3。

### 2.8 插件生态

- MN3.6.7 起提供 JS 插件系统（官方 What's New）。社区有 MN Toolbar、marginnote-companion（Obsidian 桥接）等。**MN4/MN5 下插件生态的现状与兼容性：未核实**；官方转向 Lab + CLI + Zotero Connector 的"官方集成"路线是可以确认的。
- Obsidian 桥接：marginnote-companion 与 marginnote-sync 插件，读取 MN4 SQLite 数据库，增量同步，可把层级脑图生成 `.canvas`（来源：https://community.obsidian.md/plugins/marginnote-sync ，该插件未经 Obsidian 官方人工审核）。

### 2.9 同步与备份

- 主同步：**iCloud/CloudKit**（学习集、笔记、复习进度）；MN5 将"笔记优先、原文档单独排队"以缓解大文件拖慢（5.0.1 更新说明）。
- 备份：本地 / WebDAV / 百度网盘 / Google Drive 四处自动备份；版本快照、完整导出（官方 Features 页、MN4.3）。
- 同步冲突与 iCloud 的不稳定是长期痛点（见第 3 节）。

### 2.10 导出

- 已核实：PDF、OmniOutliner、MindManager、iThoughts、Word（少数派等转述，年代较早，MN3 时期）；Markdown 导出（4.x 增强了公式渲染，App Store 更新说明）。
- **OPML 导出有、OPML/脑图导入没有**：官方论坛 2025 帖 "Request: Allow pasting OPML" 明确说 MN4 无法粘贴 OPML、不能导入脑图，需逐节点复制（https://forum.marginnote.com/t/request-allow-pasting-opml-make-marginnote-4-ai-friendly/10465）。
- Anki：无官方一键导出到 Anki 的明确来源，主要靠内置复习或第三方插件（未核实）。
- Zotero：官方 Connector（α，2026-02）+ 社区"外部文件夹 + Zotero 插件"方案；批注并不双向同步的旧结论存在于旧帖，最新 Connector 声称支持回链，状态需实测。

---

## 3. 用户口碑与痛点

**样本说明**：搜到的主要是官方论坛、Setapp、App Store 评价；少数派、知乎、小红书、B站的具体评价因反爬/付费墙基本没能读到，仅看到知乎 2026-03 的一条间接引用。

| 痛点 | 证据 | 备注 |
|---|---|---|
| 无 Windows / Android / 鸿蒙 | 论坛 "ENOUGH MARGINNOTE! (Windows and android)" 帖；2023-12 鸿蒙询问帖；知乎 2026-03 "MarginNote windows 上面有没有功能一样的替代软件？" 一类问题持续出现 | 官方 2022 明确表态做不了 |
| iCloud 同步 | 论坛评测称同步是两个主要弱点之一；不支持 Dropbox/OneDrive/Google Drive 同步；官方曾回应"新同步技术开发中" | MN5.0.1 仍在优化 iCloud（大文件排队），说明问题仍存在 |
| 学习曲线与 UX | 论坛帖 "Best app with worst bugs and manuals"；用户称其常与标准 UX 习惯不同，官方视频偏功能演示 | 2025-2026 官方通过模板/场景界面（MN5）正面应对此问题 |
| 脑图灵活性 | 论坛评价称脑图结构偏线性，不支持非线性自由排列 | MN4 加了概念连线图/卡片墙 |
| 导出扁平化 | 标注导出为 PDF 时被扁平化，官方称 MN 不是专业 PDF 编辑器 | |
| 付费 | 有用户反映第二台设备要再付钱（Pro 不含 Mac，Mac 单独卖）；MN3→MN4 需升级付费；订阅/买断混杂 | App Store 与 DMG 授权不互通 |
| 稳定性/大文件 | 论坛 "random bugs"；5.0.1 更新说明提到"大库性能优化和多个崩溃修复"，间接印证问题存在 | 具体大 PDF 卡顿的一手证据本次**未找到** |
| 优点 | 摘录体验、标注打标签被普遍认可 | |

---

## 4. 同类产品逐个对比

> 平台/价格来自官方页或可信二手来源，抓取日期 2026-11；"未核实"表示没拿到一手证据。

| 产品 | 平台 | 核心能力 | 与 MN 差异 | 短板 |
|---|---|---|---|---|
| **BookxNote Pro** | Windows + Android（无 Mac/iOS）；中文界面；鸿蒙：**未核实**（Android 版是否可在鸿蒙上运行未测） | PDF/EPUB 划线→自动生成大纲→脑图；双窗口并排；文字/手写/图片/语音笔记；回链跳转；导出 Anki(保留回链)/XMind/PDF/OPML/大纲HTML；OCR 需自配 API（如百度）；WebDAV 同步 | 目标就是"Win/安卓版 MarginNote"；买断约 66 元起（二手推广来源，2024-2026，含返利链接，需官方核实）；最多 5 台激活 | 功能丰富度/细节打磨落后 MN（2021 年效果图评论）；中文界面；同步靠 WebDAV，需自配；无 AI；移动端手写体验未核实；官网访问失败，最新版本与更新频率未核实 |
| **阅析笔记**（国产新品） | macOS + Windows 已上线；Web/Linux/Android/iOS "开发中"（知乎 2026-03 个人文章，未核实成熟度） | 脑图卡片节点含"标题/摘要/评论"，评论可含图片/手写/公式；卡片颜色标签；卡片互链；原文⇄卡片双向关联 | 概念上最接近 MN 的"卡片=节点" | 一手资料缺失（本次未找到官网），不可作为结论依据 |
| **LiquidText** | iPadOS、Windows 10、macOS（官网 liquidtext.net）；Android 未见；价格页未取到（Capterra 2026 称 Pro $49.99/月与官网历史价不一致，不可信） | 捏合提取摘录、多文档、笔记链接、可导出 PDF/Docx | "空间式整理"而非脑图树，更适合分析型阅读；Windows 有版本 | 无标准脑图/大纲双视图；无间隔复习；Android/鸿蒙无 |
| **Heptabase** | Mac/Windows/Linux/iOS/Android（官网定价页）；web 有登录入口 | 白板 + 卡片 + PDF 高亮，AI Agent，YouTube 字幕 | 白板为中心，不是"文档分屏+脑图"；PDF 高亮在 Pro，无限 PDF 与 OCR 在 Premium | 订阅贵（Pro $8.99/月，Premium $17.99/月）；无间隔复习；国内访问/中文需验证；鸿蒙无 |
| **Scrintal** | macOS（Intel/ARM）、Windows 桌面（官网）；无移动端 | 卡片+画布+双链，Gobu.ai 研究助手 | 笔记/白板型，不是阅读摘录型 | PDF 能力官网未明说；订阅制 |
| **Kosmik** | macOS、Windows | 无限画布+内置浏览器+AI 搜索/自动标签 | 灵感板 | **官网声明 2026-05-31 关停**（可导出数据）——说明该赛道有生存风险 |
| **Muse（已改名 Allume）** | iPad、Mac（iPhone 受批评），Setapp 页 2026 版本 4.0 | 空间画布、嵌套板、墨迹、PDF | 手写白板 | Apple 专属；二手来源，官网域名重定向后未取到一手页 |
| **Polar Bookshelf** | 桌面/Web（开源，SourceForge 镜像 GPLv3） | PDF 标注+间隔复习 | 偏阅读管理 | **当前维护状态未核实**（原域名重定向到无关站点） |
| **Zotero + 插件** | Windows/Mac/Linux；iOS 官方；Android/鸿蒙：Zotero 无官方版（鸿蒙未核实） | 文献管理 + PDF 批注；Better Notes（windingwind）提供大纲、链接、脑图视图，并支持导出 Markdown/Docx/PDF/FreeMind(mm)/SVG | 文献管理强、免费开源；MN 官方也在做 Zotero Connector | 脑图是"笔记的脑图"，不是"摘录进脑图再回跳原文"的一体流；学习曲线高；无复习；Zotero 8 下 Better Notes 为 beta（来源：GitHub README） |
| **Xmind + PDF 阅读器** | Xmind 全平台，含鸿蒙（亿图脑图是首批鸿蒙原生上架脑图应用，Xmind 鸿蒙原生**未核实**） | 手工拼装：PDF 里选字→复制→粘到 Xmind | 无来源回链/联动 | 割裂工作流，正是用户痛点 |
| **鸿蒙应用市场** | — | 搜索未发现"PDF 摘录+脑图联动"产品；社区有 HarmonyMind、HarmonyNote 之类个人开源项目（chinadbo/harmonyos-apps 列表，未核实是否上架/是否支持 PDF） | — | 亿图脑图为鸿蒙原生脑图的代表；**阅读摘录脑图方向为空白（本次检索结论，未穷尽）** |

补充资料：Obsidian 社区对 MN 数据桥接工作已经不少，说明"摘录→长期知识库"是强需求。

---

## 5. 总结

### 5.1 值得借鉴的设计

1. **单一数据单元**：卡片 = 原文高亮 = 脑图节点 = 复习卡。所有视图都是同一数据的投影，这样才有"回跳原文"的稳定性。新产品的数据模型应以"摘录(锚点) + 笔记 + 位置"为核心，而不是以"脑图文件"为核心。
2. **脑图 + 大纲双视图共用一份数据**。
3. **文档/脑图分屏 + 双向定位**；多文档进同一学习集。
4. **Title Link / 概念自动高亮**：把笔记变成"活"的概念网络。
5. **Recall（沿脑图回忆）**：比单纯导出到 Anki 更贴合"导图+笔记联动"，也是差异化卖点。
6. **场景模板（MN5）**：按"摘录/手写/整理/回忆"切换工具集，直接缓解学习曲线。
7. **买断 + AI 点数**的付费结构被国内用户接受度高（BookxNote 买断 ~66 元，MN Pro ¥88）。
8. **开放集成**：Zotero、Obsidian、CLI（让外部 AI 读写数据）。

### 5.2 公认的坑

1. 平台锁定：Windows/Android/鸿蒙用户长期被拒之门外。
2. **iCloud 单一同步** + 文档必须先导入沙盒 → 同步慢、文件堆积。要提供可选后端（WebDAV/自建/华为云空间等）与"外部文件库"。
3. 学习曲线陡、概念多（文档/学习集/复习/评论/子节点…）。
4. 付费分层混乱（Pro 不含 Mac、DMG 与 App Store 不通用、升级收费）。
5. 导入导出残缺：不能导入 OPML/脑图，导出 PDF 扁平化。
6. 脑图偏线性，自由排列弱。
7. 同类产品生存风险高（Kosmik 关停、Muse 改名、Polar 不明），应控制范围。

### 5.3 Windows + 鸿蒙的空白

- **Windows**：只有 BookxNote（中文、WebDAV、无 AI、细节粗）和少量新品，缺一个体验达到 MN 水平、带 AI 与复习闭环的产品。
- **鸿蒙**：未找到任何同类原生产品；MatePad + 手写笔 + 鸿蒙电脑的组合，在能力上对应 iPad + Pencil + Mac，但没有对应软件。
- **跨 Win+鸿蒙的数据互通**：现有产品都没有；需要独立于 iCloud 的同步方案。
- **本土 AI/OCR**：BookxNote 让用户自配百度 OCR，说明内置 OCR/AI 是明显的机会。

### 5.4 待跟进（本次未核实）

- BookxNote 官网最新版本、更新日志、安卓版是否能在鸿蒙上安装运行、手写体验。
- 阅析笔记官网与成熟度。
- Xmind、WPS、幕布等是否已有鸿蒙原生版。
- MN 插件生态在 MN4/MN5 下的实际可用性；大 PDF 性能的一手评价。
- 少数派/知乎/小红书/B站的口碑样本，建议人工补充。

---

## 来源清单

- MarginNote 官网：https://www.marginnote.com/ 、https://www.marginnote.com/en/whats-new/ 、https://www.marginnote.com/en/features/ 、https://www.marginnote.com/pricing （均 2026-11 抓取）
- App Store MN5：https://apps.apple.com/us/app/marginnote-5-ai-notes-mindmap/id1531657269
- MN 4.2 AI 公告（2025-10-07）：https://forum.marginnote.com/t/intelligent-refresh-comprehensive-upgrade-marginnote-ai-is-now-available/11037
- Windows/Android 官方态度（2022-05-04）：https://forum.marginnote.com/t/enough-marginnote-windows-and-android/5296
- 鸿蒙询问帖（2023-12-03）：https://bbs.marginnote.com.cn/t/topic/47306
- OPML 导入请求：https://forum.marginnote.com/t/request-allow-pasting-opml-make-marginnote-4-ai-friendly/10465
- Obsidian marginnote-sync：https://community.obsidian.md/plugins/marginnote-sync ；marginnote-companion：https://github.com/pazerW/marginnote-companion/
- BookxNote 推广评测（含返利链接，需谨慎）：https://github.com/esx9999/bookxnote-pro 、https://lizhi.shop/products/bookxnote-pro 、https://zhuanlan.zhihu.com/p/643511901 、https://www.ifree6.cn/2308.html
- LiquidText：https://www.liquidtext.net/ ；Heptabase 定价：https://heptabase.com/pricing ；Scrintal：https://scrintal.com/pricing ；Kosmik：https://kosmik.app ；Setapp Allume：https://setapp.com/apps/allume/customer-reviews
- Zotero Better Notes：https://github.com/windingwind/zotero-better-notes ；Zotero 插件说明：https://www.zotero.org/support/plugins
- 少数派 MN 系列：https://sspai.com/post/78724 （付费墙，仅读到开头）
- 知乎（间接引用，页面未能读取）：https://www.zhihu.com/tardis/jm/ans/2014654523940038137 、https://www.zhihu.com/tardis/jm/art/2013302426942321230
