# Docs Librarian Agent

<!--BADGES-START-->
[![Version](https://img.shields.io/badge/version-7.0.0-blue)](https://github.com/Emasoft/docs-librarian-agent/releases)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)
<!--BADGES-END-->

面向 Claude Code 的 Apple 开发者文档：搜索 iOS、macOS、watchOS、tvOS 和 visionOS 文档、框架、API、SwiftUI、UIKit 和 WWDC 视频，并直接在 Claude Code 会话中获取 Swift/Objective-C 代码示例、API 参考和技术指南。插件内置了命令行工具 `docs-librarian`，因此只需安装插件即可使用。

插件还附带 14 个技能（`/docs-librarian-agent:dla-<name>`）：Apple 文档搜索、按平台划分的 Apple SDK 发行说明、Claude Code 文档搜索和更新日志，以及 `/dla-ask-the-librarian`（见[技能](#技能)和[图书管理员智能体](#图书管理员智能体)）。

本插件（`docs-librarian-agent`）基于 kimsungwhee 的 [kimsungwhee/apple-docs-mcp](https://github.com/kimsungwhee/apple-docs-mcp)（MIT 许可证）。它是一个独立的 fork，已重新打包为 Claude Code 插件，不会发布到 npm。

[English](README.md) | [日本語](README.ja.md) | [한국어](README.ko.md) | **简体中文**

**目录**

- [快速开始](#快速开始)
  - [要求](#要求)
  - [在 Claude Code 会话中](#在-claude-code-会话中)
  - [在终端中](#在终端中)
  - [更新和卸载](#更新和卸载)
  - [从 5.x 升级](#从-5x-升级)
  - [故障排除](#故障排除)
- [功能特性](#功能特性)
- [使用示例](#使用示例)
  - [搜索和文档访问](#搜索和文档访问)
  - [Apple Design 和 HIG](#apple-design-和-hig)
  - [框架、API 和平台](#框架api-和平台)
  - [更新、概览和示例代码](#更新概览和示例代码)
  - [WWDC 视频](#wwdc-视频)
  - [高级用法](#高级用法)
- [技能](#技能)
  - [发布说明技能](#发布说明技能)
  - [图书管理员智能体](#图书管理员智能体)
- [工具](#工具)
- [技术架构](#技术架构)
  - [性能特性](#性能特性)
  - [缓存策略](#缓存策略)
- [WWDC 数据](#wwdc-数据)
- [配置](#配置)
  - [Jev 语义筛选（设置密钥后默认开启，付费）](#jev-语义筛选设置密钥后默认开启付费)
- [Claude Code 文档搜索（需要 Jev）](#claude-code-文档搜索需要-jev)
- [开发](#开发)
- [贡献](#贡献)
- [许可证](#许可证)
- [免责声明](#免责声明)

## 快速开始

### 要求

- [Claude Code](https://code.claude.com/docs/en/overview)
- `PATH` 中的 `node`（Node.js 22 或更高版本）。内置的 `docs-librarian` 命令使用 `node` 运行，而 Claude Code 的原生安装程序不附带 Node.js。可用 `node --version` 检查。
- WWDC 数据约占 11 MB 磁盘空间，在首次使用 WWDC 工具时下载一次（见 [WWDC 数据](#wwdc-数据)）。

### 在 Claude Code 会话中

```text
/plugin marketplace add Emasoft/emasoft-plugins
/plugin install docs-librarian-agent@emasoft-plugins
```

### 在终端中

```bash
claude plugin marketplace add Emasoft/emasoft-plugins
claude plugin install docs-librarian-agent@emasoft-plugins --scope user
```

重启 Claude Code（或运行 `/reload-plugins`）以激活插件，然后请 Claude 运行 `docs-librarian list`：它会列出本插件的所有工具。

### 更新和卸载

```bash
claude plugin update docs-librarian-agent@emasoft-plugins
claude plugin uninstall docs-librarian-agent
```

**从旧插件名升级。** 插件已更名为 `docs-librarian-agent`（仓库 https://github.com/Emasoft/docs-librarian-agent）。其技能现在以 `dla-` 开头，工具以 `docs-librarian` 命令运行（见[工具](#工具)）。请以新名称安装插件（见上文），然后卸载旧插件（`claude plugin list` 会显示它的名称）。WWDC 数据会再下载一次，存入新的缓存文件夹（见[从 5.x 升级](#从-5x-升级)）。

### 从 6.x 升级

- **MCP 服务器已移除。** 由 `docs-librarian` 命令取代，工具和参数相同：`mcp__plugin_docs-librarian-agent_apple-docs__search_apple_docs` 现在是 `docs-librarian search_apple_docs --query "..."`。请从权限规则和代理的 `tools:` 列表中删除旧的工具名称。若要免确认运行该命令，请允许 `Bash(docs-librarian:*)`。
- **需要 shell。** 无法运行命令的宿主不能使用本插件。
- **下载的数据会在一小时后删除**，包括 WWDC 数据。可用 `DOCS_LIBRARIAN_CACHE_MAX_AGE_S` 更改时限。

### 从 5.x 升级

插件现在名为 `docs-librarian-agent`；请以 `docs-librarian-agent@emasoft-plugins` 安装。

**缓存。** 升级后第一次调用工具时，`docs-librarian` 命令会一次性删除早期版本的缓存文件夹：`~/Library/Caches/apple-docs-mcp`、`~/.cache/apple-docs-mcp`、`$XDG_CACHE_HOME/apple-docs-mcp`、系统临时文件夹中的 `apple-docs-mcp` 和 `apple-docs-mcp-design-*`，以及旧插件数据文件夹中的 `wwdc-data` 文件夹。它们只是缓存：其内容会重新下载到新文件夹 `~/.cache/docs-librarian-cache`（见[缓存策略](#缓存策略)）。如果某个文件夹无法删除，会在下次启动时重试。

**环境变量。** 以下变量已更名。旧名称不再被读取。`APPLE_DOCS_MCP_CACHE_DIR` 已移除：请使用 `DOCS_LIBRARIAN_CACHE_DIR`。

| 旧名称 | 新名称 |
|--------|--------|
| `APPLE_DOCS_MCP_JEV_RERANK` | `DOCS_LIBRARIAN_JEV_RERANK` |
| `APPLE_DOCS_MCP_JEV_PROVIDER` | `DOCS_LIBRARIAN_JEV_PROVIDER` |
| `APPLE_DOCS_MCP_RANKING` | `DOCS_LIBRARIAN_RANKING` |
| `APPLE_DOCS_MCP_WWDC_DATA_DIR` | `DOCS_LIBRARIAN_WWDC_DATA_DIR` |
| `APPLE_DOCS_MCP_REPORTS_DIR` | `DOCS_LIBRARIAN_REPORTS_DIR` |
| `APPLE_DOCS_MCP_CACHE_MAX_BYTES` | `DOCS_LIBRARIAN_CACHE_MAX_BYTES` |
| `APPLE_DOCS_MCP_JEV_LIVE` | `DOCS_LIBRARIAN_JEV_LIVE` |
| `APPLE_DOCS_MCP_CC_CHANGELOG_CACHE_DIR` | `DOCS_LIBRARIAN_CC_CHANGELOG_CACHE_DIR` |
| `APPLE_DOCS_MCP_CC_EXTENDED_CHANGELOG_CACHE_DIR` | `DOCS_LIBRARIAN_CC_EXTENDED_CHANGELOG_CACHE_DIR` |
| `APPLE_DOCS_MCP_CC_DOCS_CORPUS_CACHE_DIR` | `DOCS_LIBRARIAN_CC_DOCS_CORPUS_CACHE_DIR` |
| `APPLE_DOCS_MCP_CACHE_DIR` | `DOCS_LIBRARIAN_CACHE_DIR`（已移除，见上文） |

### 故障排除

- **`docs-librarian` 无法启动？** 该命令使用 `node` 运行。GUI 应用不一定会继承 shell 的 `PATH`：请在终端运行 `which node`，并确认该目录在启动 Claude Code 的进程的 `PATH` 中。插件需要 Node.js 22 或更高版本。
- **`search_apple_docs` 没有返回结果或报错？** 它依赖 developer.apple.com 搜索页面内部使用的未公开 Apple 搜索后端（`devintserv.msc.sbz.apple.com`）。如果 Apple 更改了响应格式，在本插件跟进之前 `search_apple_docs` 可能无法工作。`get_apple_doc_content`、`search_framework_symbols` 和 WWDC 工具不依赖该端点，仍可正常使用。
- **`search_apple_docs` 很慢？** Apple 以流式方式返回完整结果集，因此一次搜索通常需要 5 到 25 秒（中位数约 10 秒）。

## 功能特性

- **智能搜索**: 智能搜索 SwiftUI、UIKit、Foundation、CoreData、ARKit 等 Apple 开发者文档
- **完整文档访问**: 完全访问 Apple JSON API，获取 Swift、Objective-C 和框架文档
- **Apple Design 和 HIG 访问**: 读取 Human Interface Guidelines JSON、Apple Design 页面和 Design Resources 目录条目
- **设计资源预览**: 返回 Apple 提供的 HIG 图片和资源缩略图；`docs-librarian` 将每张图片保存为文件并打印其路径
- **可下载的设计资源**: 将 Apple 直接托管的模板、字体、工具和压缩包下载到本地缓存；`docs-librarian` 打印每个缓存文件的路径
- **框架索引**: 浏览 iOS、macOS、watchOS、tvOS、visionOS 框架的分层 API 结构
- **技术目录**: 探索包括 SwiftUI、UIKit、Metal、Core ML、Vision 和 ARKit 在内的 Apple 技术
- **文档更新**: 跟踪 WWDC 2025/2026 公告、iOS 27、macOS 27 和最新 SDK 发布
- **技术概览**: Swift、SwiftUI、UIKit 和所有 Apple 开发平台的综合指南
- **示例代码库**: iOS、macOS 和跨平台开发的 Swift 和 Objective-C 代码示例
- **WWDC 视频库**: 搜索 WWDC 2014-2026 会议，包含文字记录、Swift/SwiftUI 代码示例和资源 (数据在首次使用时下载一次)
- **相关 API 发现**: 查找 SwiftUI 视图、UIKit 控制器和框架特定的 API 关系
- **平台兼容性**: iOS 13+、macOS 10.15+、watchOS 6+、tvOS 13+、visionOS 兼容性分析
- **高性能**: 针对 Xcode、Swift Playgrounds 和 AI 驱动的开发环境进行优化
- **智能 UserAgent 池**: 轮换 Safari-on-macOS User-Agent 字符串（池中共 25 个），具备自动故障恢复和性能监控
- **多平台**: 完整的 iOS、iPadOS、macOS、watchOS、tvOS 和 visionOS 文档支持
- **Beta 和状态跟踪**: Beta 和新发布的 API、已弃用的 UIKit 方法、新 SwiftUI 功能跟踪

## 使用示例

用自然语言询问 Claude，它会选择合适的工具。示例：

### 搜索和文档访问

```text
"搜索 SwiftUI 动画"
"查找 withAnimation API 文档"
"查询 Swift 中的 async/await 模式"
"显示 UITableView 的代理方法"
"搜索 Core Data NSPersistentContainer 示例"
"查找 AVFoundation 视频播放 API"
"获取 SwiftUI 框架的详细信息"
"显示 withAnimation API 及相关 API"
"获取 SwiftData 的平台兼容性"
"访问 UIViewController 文档及类似 API"
"显示 NSManagedObjectContext 文档"
"获取 URLSession 的 async/await 方法"
```

### Apple Design 和 HIG

```text
"搜索关于布局的 Apple Design 文档"
"阅读关于颜色的 HIG 页面"
"列出适用于 iOS 模板的 Apple Design Resources"
"下载此 resourceId 对应的 Apple Design 资源"
"显示布局 HIG 页面的 Apple Design 示例"
```

### 框架、API 和平台

```text
"显示 SwiftUI 框架 API 索引"
"列出名称匹配 UIView* 的 UIKit 类"
"浏览 ARKit 框架结构"
"获取 WeatherKit API 层次结构"
"探索 Core ML 模型加载 API"
"显示 Vision 框架图像分析 API"
"查找与 UIViewController 相关的 API"
"显示与 withAnimation 类似的 API"
"获取 SwiftData 文档中的所有引用"
"发现 Core Data NSManagedObject 的替代方案"
"列出 iOS 最新版本中的所有 Beta 框架"
"显示 Graphics & Games 技术"
"有哪些机器学习框架可用？"
"分析 Vision 框架的平台兼容性"
```

### 更新、概览和示例代码

```text
"显示最新的 WWDC 更新"
"SwiftUI 有什么新功能？"
"获取 iOS 的技术更新"
"显示 Xcode 的发布说明"
"查找最新更新中的 beta 功能"
"显示应用设计和 UI 的技术概览"
"获取游戏开发的综合指南"
"探索 AI 和机器学习概览"
"显示 iOS 特定的技术指南"
"获取数据管理技术概览"
"显示 SwiftUI 示例代码项目"
"查找机器学习示例代码"
"获取 UIKit 示例项目"
"显示精选 WWDC 示例代码"
"查找 Core Data 示例实现"
"仅显示测试版示例代码项目"
```

### WWDC 视频

```text
"搜索关于 SwiftUI 的 WWDC 视频"
"查找机器学习的 WWDC 会议"
"显示 WWDC 2026 视频"
"搜索 async/await WWDC 演讲"
"查找关于 Swift 并发的 WWDC 视频"
"显示无障碍主题的 WWDC 会议"
"获取 WWDC 会议 10176 的详情"
"显示 WWDC23 SwiftData 会议的文字记录"
"获取 WWDC 视频 10019 的代码示例"
"显示 Vision Pro WWDC 会议的资源"
"获取 Meet async/await in Swift 会议的文字记录"
"列出所有 WWDC 主题"
"显示 Swift 主题的 WWDC 视频"
"获取关于开发者工具的 WWDC 视频"
"列出 2023 年的 WWDC 视频"
"显示所有 SwiftUI 和 UI 框架会议"
"获取机器学习 WWDC 内容"
```

### 高级用法

```text
"查找 @State 相关 API 及平台分析"
"解析 SwiftUI 文档中的所有引用"
"获取 Vision 框架的平台兼容性分析"
"深度搜索与 UIViewController 类似的 API"
```

## 技能

插件内置 14 个技能：13 个文档技能和 `dla-ask-the-librarian`。以 `/docs-librarian-agent:dla-<name>` 的形式调用（`dla` 是 Docs Librarian Agent 的缩写）。除 `dla-the-skills-menu`（供智能体加载以挑选技能的目录）和 `dla-ask-the-librarian`（把问题交给图书管理员智能体，见[图书管理员智能体](#图书管理员智能体)）外，每个技能都通过内置的 `docs-librarian` 命令实时读取文档，并引用所依据的页面，而不是凭记忆回答。

| 技能 | 调用方式 | 功能 |
|------|----------|------|
| `dla-apple-docs-search` | `/docs-librarian-agent:dla-apple-docs-search` | 查询 Apple 官方文档：Swift、SwiftUI、UIKit、AppKit 和 Objective-C API，可用性与弃用信息，Human Interface Guidelines，设计资源，示例代码，技术概览和 WWDC 会议 |
| `dla-apple-ios-sdk-changelog` | `/docs-librarian-agent:dla-apple-ios-sdk-changelog` | iOS SDK 发行说明（自 13.1 起，每个版本共用一个“iOS & iPadOS”页面） |
| `dla-apple-ipados-sdk-changelog` | `/docs-librarian-agent:dla-apple-ipados-sdk-changelog` | iPadOS SDK 发行说明（共用“iOS & iPadOS”页面的别名；iPadOS 16 有自己的页面） |
| `dla-apple-macos-sdk-changelog` | `/docs-librarian-agent:dla-apple-macos-sdk-changelog` | macOS SDK 发行说明（AppKit 和 Foundation 主题页面被排除，并计入标题行） |
| `dla-apple-safari-sdk-changelog` | `/docs-librarian-agent:dla-apple-safari-sdk-changelog` | Safari 发行说明（不涵盖 Safari Technology Preview） |
| `dla-apple-swift-sdk-changelog` | `/docs-librarian-agent:dla-apple-swift-sdk-changelog` | 从 Xcode 发行说明中读取的 Swift 工具链说明；参数是 Xcode 版本，而不是 Swift 版本 |
| `dla-apple-tvos-sdk-changelog` | `/docs-librarian-agent:dla-apple-tvos-sdk-changelog` | tvOS SDK 发行说明 |
| `dla-apple-visionos-sdk-changelog` | `/docs-librarian-agent:dla-apple-visionos-sdk-changelog` | visionOS SDK 发行说明（第一个页面是 visionOS 1.0；Apple 没有发布过 visionOS 补丁版本页面） |
| `dla-apple-watchos-sdk-changelog` | `/docs-librarian-agent:dla-apple-watchos-sdk-changelog` | watchOS SDK 发行说明 |
| `dla-apple-xcode-sdk-changelog` | `/docs-librarian-agent:dla-apple-xcode-sdk-changelog` | Xcode 发行说明，包括其中的 Swift 工具链部分 |
| `dla-ask-the-librarian` | `/docs-librarian-agent:dla-ask-the-librarian` | 向图书管理员智能体提一个问题（`/dla-ask-the-librarian <question>`），只返回附有来源 URL 的答案（见[图书管理员智能体](#图书管理员智能体)） |
| `dla-cc-changelog` | `/docs-librarian-agent:dla-cc-changelog` | 某个版本、某个版本区间或最新版本的 Claude Code 更新日志 |
| `dla-cc-docs-search` | `/docs-librarian-agent:dla-cc-docs-search` | 查询 Claude Code 官方文档（code.claude.com/docs），而不是凭记忆回答 |
| `dla-the-skills-menu` | 不可由用户调用 | 本插件的技能目录；智能体通过 `Skill()` 加载它，以便在运行时挑选下游技能 |

### 发布说明技能

九个 Apple SDK 更新日志技能（`dla-apple-*-sdk-changelog`）都接受一个版本（`18`、`18.4`）、一个版本区间（`17-18`）、`latest N`，或留空表示最新版本，并通过唯一的工具 `get_apple_sdk_changelog` 读取发行说明。这是确定性的读取：不使用 Jev，不产生费用。该版本必须存在于该平台（例如 watchOS 没有 18）。Swift 技能接受 Xcode 版本（例如 `26`），并从 Xcode 发行说明中读取 Swift 工具链部分。

`/docs-librarian-agent:dla-cc-changelog <semver 版本或版本区间，留空为最新版本>` 通过 `get_claude_code_changelog` 读取单个版本（`2.1.300`）、版本区间（`2.1.300-2.1.310`）或最新版本的 Claude Code 更新日志。

### 图书管理员智能体

插件还附带一个调研智能体 `docs-librarian-main-agent`（图书管理员，运行在 Haiku 上）。它只回答一个关于 Apple 开发者文档（API、Human Interface Guidelines、WWDC 会议、SDK 与 Xcode 发行说明）或 Claude Code（功能、设置、钩子、插件、更新日志）的问题：它在自己的上下文中运行搜索并阅读页面，然后只返回答案，并附上每条事实的来源 URL（对 Claude Code 还有章节路径），或者返回 "Not found in the documentation" 以及它尝试过的查询。原始搜索输出不会到达调用方，因此其他智能体可以启动它来节省自己的上下文。它的调用名称是 `docs-librarian-agent:docs-librarian-main-agent`，定义文件是 `agents/docs-librarian-main-agent.md`。

要自己提问，请运行 `/dla-ask-the-librarian <question>`（完整形式 `/docs-librarian-agent:dla-ask-the-librarian`）。不带问题时，它只打印用法行。

## 工具

这些工具以 `docs-librarian` 命令运行。搜索时，Apple 开发者文档用 `docs-librarian apple "NavigationStack"`，Claude Code 文档用 `docs-librarian claude "hooks"`。其他操作先运行 `docs-librarian list`、`docs-librarian help <tool>`，再运行 `docs-librarian <tool> --flag value`。插件的 `bin/docs-librarian` 在 Claude Code 的 Bash 工具中位于 PATH 上，需要 Node 22 或更高版本。您无需输入这些命令：描述您的需求，Claude 会运行相应工具。

**启动提示。** 插件的一个钩子会在每个会话和子代理开始时加入一段简短说明（约 100 个 token），指出哪个命令搜索 Claude Code 文档，哪个命令搜索 Apple 文档。没有它时，代理常常去搜索网页，或在 Apple 文档中查找 Claude Code 的功能。设置 `DOCS_LIBRARIAN_ROUTING_NOTE=0` 可将其关闭。

| 工具 | 描述 | 主要功能 |
|------|------|----------|
| `search_apple_docs` | 搜索 Apple 开发者文档 | 官方搜索 API，查找特定 API、类、方法 |
| `get_apple_doc_content` | 获取详细文档内容 | JSON API 访问，可选增强分析（相关/类似 API，平台兼容性） |
| `search_apple_design_docs` | 搜索 Apple Design 和 HIG 内容 | HIG JSON 引用，Design 页面，Design Resources 目录 |
| `get_apple_design_content` | 读取 Apple Design 和 HIG 页面 | HIG JSON 渲染，`/design/` 页面的 HTML 回退 |
| `list_apple_design_resources` | 列出 Apple Design Resources | 稳定的资源 ID，类别/平台/格式过滤，预览和链接 |
| `download_apple_design_resource` | 直接下载 Apple Design 资源 | 本地缓存，`docs-librarian` 打印每个资源链接，文件已缓存时同时打印其路径 |
| `get_apple_design_examples` | 返回 Apple Design 视觉示例 | 图像保存为文件，`docs-librarian` 打印每个路径 |
| `list_technologies` | 浏览所有 Apple 技术 | 类别过滤，语言支持，beta 状态 |
| `search_framework_symbols` | 在特定框架中搜索符号 | 类、结构体、协议，通配符模式，类型过滤 |
| `get_related_apis` | 查找相关 API | 继承、遵循、"参见"关系 |
| `resolve_references_batch` | 批量解析 API 引用 | 从文档中提取和解析所有引用 |
| `get_platform_compatibility` | 平台兼容性分析 | 版本支持，beta 状态，弃用信息 |
| `find_similar_apis` | 发现类似 API | Apple 官方推荐，主题分组 |
| `get_documentation_updates` | 跟踪 Apple 文档更新 | WWDC 公告，技术更新，发布说明 |
| `get_technology_overviews` | 获取技术概览和指南 | 综合指南，分层导航，平台过滤 |
| `get_sample_code` | 浏览 Apple 示例代码项目 | 框架过滤（有限制），关键词搜索，beta 状态 |
| `list_wwdc_videos` | 浏览 WWDC 视频会议 | 离线文字记录和代码，主题/年份过滤 |
| `search_wwdc_content` | 全文搜索 WWDC 文字记录和代码 | 特定讨论，API 提及，实现示例 |
| `get_wwdc_video` | 获取完整的 WWDC 会议内容 | 完整文字记录，代码示例，资源 |
| `get_wwdc_code_examples` | 浏览 WWDC 会议中的代码示例 | 带会议上下文的实现模式 |
| `browse_wwdc_topics` | 列出 WWDC 主题类别及其 ID | 可用于 `list_wwdc_videos` 过滤的主题 ID |
| `find_related_wwdc_videos` | 发现与某个视频相关的会议 | 先修会议，后续会议，类似演讲 |
| `list_wwdc_years` | 列出所有可用的 WWDC 年份 | 会议年份及视频数量和统计信息 |
| `search_claude_code_docs` | 搜索 Claude Code 文档 | code.claude.com/docs 实时索引和 llms-full.txt，返回简短回答和包含完整章节正文的报告文件（可选参数 `reportsDir`：存放这一次搜索报告的绝对路径文件夹；每次搜索写入一份报告，两个默认文件夹各保留最新 50 份，因此该工具不是只读的），需要 Jev |
| `get_claude_code_doc_content` | 读取 Claude Code 文档页面或章节 | 页面 URL，或按 sectionId 读取单个章节 |
| `get_claude_code_changelog` | 读取 Claude Code 更新日志中指定的版本 | `latest`、`version`（X.Y.Z）、`fromVersion`/`toVersion`（X.Y.Z 或 X.Y；X.Y 涵盖该小版本的所有 X.Y.z）三种方式中选一种（可另加 `fromDate`/`toDate`：YYYY-MM-DD，含两端；可单独使用，与其他方式同用时取交集），另可加 `tags`（如 VSCode 的方括号标签，忽略大小写、整词匹配）和 `categories`（Added、Changed、Improved、Fixed；Fixed 同时匹配 "N bug fixes"，Improved 同时匹配 "N improvements"），只保留这些版本中匹配的条目；可选 `source`（默认 `official`，或 `extended`：非官方的 Piebald-AI 更新日志，CC BY 4.0，可配合 `badges` `documented`/`wrong-version`/`undocumented` 与分页参数 `page`，从 1 开始），只返回对应版本块，无需 Jev |
| `search_claude_code_changelog` | 按语义搜索 Claude Code 更新日志，返回最匹配的版本 | `query`，可选 `latest`、`version`、`fromVersion`/`toVersion`、`allVersions` 之一（默认搜索最新 50 个版本），另可加 `fromDate`/`toDate`（YYYY-MM-DD，含两端；指定日期后不再套用默认最新 50 个，并与版本方式取交集），另可加 `tags`/`categories`（同上；在范围确定之后应用，Jev 只评分保留的条目），可选 `source`（默认 `official`，或 `extended`：非官方的 Piebald-AI 更新日志，CC BY 4.0，按完整条目窗口搜索；默认 extended 范围为最新 50 个版本，候选池将超出上限时更少；与之同用时 `tags`、`categories`、`fromDate`/`toDate` 和 `page` 会被拒绝；默认 extended 搜索约 3 美分，达到上限时估计最多约 4 美分（未实测），Jev 报告，2026-11-28），可配合 `badges` `documented`/`wrong-version`/`undocumented` 只保留这些条目；列出的每个版本都附带现成的 `get_claude_code_changelog` 调用；`maxResults` 按版本数计数（1 到 20，默认 5），需要 Jev |

## 技术架构

```text
docs-librarian-agent/
├── .claude-plugin/plugin.json        # Claude Code 插件清单
├── bin/docs-librarian                # 命令行工具，在 Claude Code 的 Bash 工具中位于 PATH 上
├── servers/apple-docs/
│   └── index.js                      # docs-librarian 运行的文件，它加载的模块也在同一位置（已提交的 src/ 构建结果）
├── src/                              # 打包文件的 TypeScript 源码
│   ├── index.ts                      # 入口点，包含所有工具
│   ├── cli.ts                        # 命令行前端 (docs-librarian)
│   ├── tools/                        # 工具实现 (docs、design、WWDC 等)
│   └── utils/                        # 缓存、HTTP 客户端、UserAgent 池、错误处理
├── scripts/                          # build-bundle.mjs 和 publish.py
├── tests/                            # Jest 测试套件
└── package.json                      # 开发依赖和脚本 (private)
```

### 性能特性

- **基于内存的缓存**: 自定义缓存实现，具有自动清理和 TTL 支持；每次调用都是新进程，因此内存缓存只在一次 `docs-librarian` 调用期间有效
- **智能 UserAgent 池**: 轮换 25 个 Safari-on-macOS User-Agent 字符串，具备自动故障恢复和性能监控（见[配置](#配置)）
- **动态请求头**: 生成与所选 User-Agent 相匹配的浏览器风格请求头 (Accept、Accept-Encoding、Accept-Language、DNT、Cache-Control)
- **无预热流量**: 每次调用在工具调用结束后立即退出，因此 `docs-librarian` 从不运行 Apple 缓存预热（见[缓存策略](#缓存策略)）
- **智能搜索**: 官方 Apple 搜索 API，具有增强的结果格式化
- **增强分析**: 可选的相关 API、平台兼容性和相似性分析
- **错误恢复**: 优雅降级，全面的错误处理
- **类型安全**: 完整的 TypeScript，使用 Zod 进行运行时验证
- **零运行时依赖**: `docs-librarian` 命令以仅使用 Node 内置模块的 JavaScript 发布，无需安装 node_modules

### 缓存策略

| 内容类型 | 缓存时长 | 缓存大小 | 原因 |
|----------|----------|----------|------|
| API 文档 | 30 分钟 | 500 项 | 频繁访问，适度更新 |
| 搜索结果 | 10 分钟 | 200 项 | 动态内容，用户特定 |
| 框架索引 | 1 小时 | 100 项 | 稳定结构，变化较少 |
| 技术列表 | 2 小时 | 50 项 | 很少变化，内容较大 |
| 文档更新 | 30 分钟 | 100 项 | 定期更新，WWDC 公告 |
| Apple Design 内容 | 2 小时 | 100 项 | HIG 和 Design 页面在版本发布之间保持稳定 |
| Apple Design 资源 | 2 小时 | 20 项 | 目录元数据的变化比页面读取少 |

这些时长和大小是仅在一条命令内生效的进程内限制：除了磁盘上缓存的文件（见下文）之外，`docs-librarian` 的各次调用之间不共享任何内容。

插件所有的下载内容和缓存都放在同一个文件夹 `~/.cache/docs-librarian-cache` 下，所有平台均如此。设置 `DOCS_LIBRARIAN_CACHE_DIR`（绝对路径）可移动整个文件夹。其子文件夹如下：

- `wwdc-data/<version>`：WWDC 数据，首次使用 WWDC 工具时下载（见 [WWDC 数据](#wwdc-数据)）
- `design-docs`：已下载的 Apple Design 文件；`docs-librarian` 会在返回的每个资源链接旁打印缓存文件的路径
- `cc-changelog`、`cc-changelog-extended` 和 `cc-docs-corpus`：缓存的 Claude Code 变更日志和文档语料
- `reports/cc-docs-search`：未知项目文件夹时 `search_claude_code_docs` 的报告（见 [Claude Code 文档搜索](#claude-code-文档搜索需要-jev)）

要清除所有缓存，请运行 `rm -rf ~/.cache/docs-librarian-cache`；再次用到的内容会重新下载。Claude Code 插件数据文件夹中不再存放任何内容。运行时下载到此文件夹的内容（文档、更新日志、WWDC 数据、设计文件、报告）以及 `$CLAUDE_PROJECT_DIR/reports_dev/cc-docs-search/` 中的报告都会在 1 小时后删除：每个 `docs-librarian` 命令都会先删除更旧的内容（设置 `DOCS_LIBRARIAN_CACHE_MAX_AGE_S` 为秒数即可更改；数字越大，保留越久），因此 WWDC 数据（解压后约 36 MB，下载约 11 MB）在一小时后会重新下载。

**启动与预热。** `docs-librarian` 命令启动时不发送任何网络请求，也从不运行 Apple 缓存预热：每次调用在工具调用结束后立即退出，预热只会被下载后丢弃。

## WWDC 数据

WWDC 视频数据 (2014-2026) **不随插件发布**。首次调用 WWDC 工具时，会从插件的数据发布页下载一个压缩包 (约 11 MB：1,400 多个会议及完整文字记录，19 个主题类别)，校验其 SHA-256，并解压到 `~/.cache/docs-librarian-cache/wwdc-data/v2` (设置了 `DOCS_LIBRARIAN_CACHE_DIR` 时，位于其下的 `wwdc-data/v2`)。之后 1 小时内的调用在任何会话中都直接从磁盘读取；超过 1 小时后，任何 `docs-librarian` 命令都会删除这些数据，下一次 WWDC 调用会重新下载（可用 `DOCS_LIBRARIAN_CACHE_MAX_AGE_S` 更改时长）。启动 `docs-librarian` 命令和所有其他工具都不会下载它。视频、幻灯片和示例项目从不下载：WWDC 工具只返回它们的链接。

**输入检查。** WWDC 工具在构造任何文件路径之前先校验标识符：`year` 必须恰好是 4 位数字（`list_wwdc_videos` 和 `browse_wwdc_topics` 还接受 `all`），`videoId` 只能是数字，`topicId` 只能是小写字母、数字和连字符。其他任何值都会报错。

从 5.x 升级之后，旧的 WWDC 数据文件夹会被删除，压缩包会再下载一次，存入新的缓存文件夹（见[从 5.x 升级](#从-5x-升级)）。

要离线安装，或在无法访问 GitHub 的机器上安装，请自行解压压缩包并让插件指向它：

```bash
mkdir -p /path/to/wwdc-data
curl -L -o wwdc-data.tar.gz https://github.com/Emasoft/apple-docs-wwdc-data/releases/download/v2/wwdc-data.tar.gz
tar xzf wwdc-data.tar.gz -C /path/to/wwdc-data
export DOCS_LIBRARIAN_WWDC_DATA_DIR=/path/to/wwdc-data
```

压缩包的 SHA-256 为 `9e436884c29acb8ccef0b1077bc0713e1d380be513ba174cbf865fa7f17bc3bb`。如果下载失败，WWDC 工具会返回包含 URL、目标目录和 `DOCS_LIBRARIAN_WWDC_DATA_DIR` 的错误。

> **注意**: 请更新插件以获取更新的 WWDC 数据发布。

## 配置

`docs-librarian` 命令启动时会读取以下可选环境变量。这些变量必须设置在启动 Claude Code 的进程的环境中，因为通过图形界面启动的 Claude Code 看不到在 shell 配置文件中 export 的变量（已在 Claude Code 2.1.285 上验证，官方文档未记载）。设置方法：在已 export 这些变量的终端中启动 Claude Code；或在 macOS 上运行 `launchctl setenv NAME value`，然后重启 Claude Code（launchctl 设置的值在重启电脑后会失效）。

| 变量 | 描述 | 默认值 |
|------|------|--------|
| `DOCS_LIBRARIAN_CACHE_DIR` | 存放插件所有下载内容和缓存的唯一文件夹的绝对路径（见[缓存策略](#缓存策略)） | 所有平台上均为 `~/.cache/docs-librarian-cache` |
| `DOCS_LIBRARIAN_WWDC_DATA_DIR` | 已解压的 WWDC 数据压缩包所在目录；设置后不会下载（见 [WWDC 数据](#wwdc-数据)） | 未设置：首次使用时下载 |
| `DOCS_LIBRARIAN_CACHE_MAX_BYTES` | 下载缓存的大小上限（字节） | 1073741824 (1 GiB) |
| `DOCS_LIBRARIAN_REPORTS_DIR` | `search_claude_code_docs` 报告所写入的绝对路径文件夹（见 [Claude Code 文档搜索](#claude-code-文档搜索需要-jev)） | 未设置：`$CLAUDE_PROJECT_DIR/reports_dev/cc-docs-search/`，否则为 `~/.cache/docs-librarian-cache/reports/cc-docs-search/` |
| `MCP_DEBUG` | 设为 `true` 以启用调试日志 | 关闭 |
| `DEFAULT_ACCEPT_LANGUAGE` | 发送给 Apple 服务器的 Accept-Language 请求头（仅在 `DISABLE_LANGUAGE_ROTATION=true` 时使用） | `en-US,en;q=0.9` |
| `DISABLE_LANGUAGE_ROTATION` | 设为 `true` 以停止轮换 Accept-Language 请求头 | 关闭 |
| `DISABLE_SEC_FETCH` | 设为 `true` 以去掉 Sec-Fetch-* 请求头 | 关闭 |
| `DISABLE_DNT` | 设为 `true` 以去掉 DNT 请求头 | 关闭 |
| `SIMPLE_HEADERS_MODE` | 设为 `true` 以发送最简请求头 | 关闭 |
| `DOCS_LIBRARIAN_RANKING` | `search_apple_docs` 和 `search_wwdc_content` 的默认排序路线：`classic` 或 `relevance`（见下文） | `relevance` |
| `DOCS_LIBRARIAN_JEV_RERANK` | 找到提供方密钥时默认开启 Jev 语义筛选；设为 `0` 关闭，设为 `1` 表示必须开启（见下文）；其他任何值都会报错 | 未设置（找到密钥时 Jev 开启） |
| `DOCS_LIBRARIAN_JEV_PROVIDER` | Jev 提供方：`typesafe`、`openrouter` 或 `gateway`；未设置时，有 `OPENROUTER_API_KEY` 就用它，否则用 `TYPESAFE_API_KEY` | 自动检测 |
| `DOCS_LIBRARIAN_LLM_EXT_FALLBACK` | 设为 `0` 时，即使 Jev 失败也不运行 [llm-ext](https://github.com/Emasoft/llm-externalizer-plugin)（见下文） | 未设置（已安装时使用 llm-ext） |
| `DOCS_LIBRARIAN_ROUTING_NOTE` | 设为 `0` 时，关闭告诉会话和子代理哪个命令搜索哪个文档的简短说明 | 未设置（说明开启） |
| `TYPESAFE_API_KEY` | `typesafe` 提供方的 API 密钥 | 无 |
| `OPENROUTER_API_KEY` | `openrouter` 提供方的 API 密钥 | 无 |
| `JEV_GATEWAY_URL`、`JEV_GATEWAY_API_KEY` | `gateway` 提供方的 URL 和 API 密钥 | 无 |

**User-Agent 与请求头。** `docs-librarian` 命令通过自身的 HTTP 客户端发出的请求（例如 Apple 文档和搜索请求）都携带一个 User-Agent，它是从 25 个 Safari-on-macOS 字符串（macOS 12 到 macOS 26 测试版，Safari 15 到 Safari 19 测试版；见 `src/utils/constants.ts` 中的 `SAFARI_USER_AGENTS`）组成的池中随机选出的，并带有自动故障恢复，另外还有生成的浏览器风格请求头（Accept、Accept-Encoding、Accept-Language、DNT、Cache-Control；Safari 的 User-Agent 不会附带 Sec-Fetch-* 请求头）。该池中没有 Chrome、Firefox、Edge、Windows 或 Linux 的字符串。如果无法创建该池，客户端会改为发送一个固定的 Safari 字符串。

请求头为何模仿浏览器：代码注释给出的目的是让请求"看起来真实"（look authentic）并"降低被检测的风险"（reduce detection risk）（`src/constants/browser-headers.ts`、`src/utils/http-headers-generator.ts`），也就是降低 Apple 将其识别为自动请求的可能性。至于为何轮换 User-Agent，代码中唯一的理由是"更好地分散请求"（better request distribution，`src/utils/http-client.ts`）。没有测试表明 Apple 会拒绝普通的 User-Agent。这些值并非来自您的电脑：Accept-Language 在 8 个预设值之间轮换（只有设置 `DISABLE_LANGUAGE_ROTATION=true` 时才会使用 `DEFAULT_ACCEPT_LANGUAGE`），DNT 随机发送 `1` 或 `0`（设置 `DISABLE_DNT=true` 可去掉）。连续失败 3 次的 User-Agent，或收到 403、429 的 User-Agent，会被停用 5 分钟，客户端改用另一个（`src/utils/user-agent-pool.ts`）。池中只有 Safari-on-macOS 字符串，是因为它只定义了这些字符串，并非有任何书面要求。

`search_apple_docs` 的后端调用（向未公开文档的搜索端点发送的 POST）还会发送值为 `https://developer.apple.com` 的 `Origin` 请求头，以及指向您的查询在 developer.apple.com 搜索页面的 `Referer` 请求头。原因(推断，未经测试)：该端点正是 developer.apple.com 搜索页面自己的 JavaScript 所调用的端点，Apple 没有公布其约定，`docs-librarian` 命令以与该页面相同的方式调用它；没有测试表明该端点会拒绝不带这些头的请求。该端点不需要认证或 Cookie。

Claude Code 文档和更新日志的读取、Apple SDK 发行说明的读取、WWDC 数据的下载以及 Jev 请求都不经过该 HTTP 客户端，也不使用该池。

### Jev 语义筛选（设置密钥后默认开启，付费）

`search_wwdc_content` 和 `search_apple_docs` 可以使用 Jev 相关度评分服务，把结果缩小为与查询最匹配的少数几条（默认 5 条，最多 20 条），并为每条显示相关度分数。只要找到密钥就默认开启：设置了 `OPENROUTER_API_KEY` 时使用它，否则使用 `TYPESAFE_API_KEY`；也可以用 `DOCS_LIBRARIAN_JEV_PROVIDER` 选择提供方并设置该提供方的密钥（`TYPESAFE_API_KEY`、`OPENROUTER_API_KEY`，或 `JEV_GATEWAY_URL` 加 `JEV_GATEWAY_API_KEY`；`gateway` 仅在显式设置时使用）。**环境中只要有这类密钥，每次搜索都会消耗 Jev 额度。** `docs-librarian` 命令启动时不会为此打印任何提示。设置 `DOCS_LIBRARIAN_JEV_RERANK=0` 可在任何密钥存在时关闭 Jev。设置 `DOCS_LIBRARIAN_JEV_RERANK=1` 但无法解析出提供方，以及取 `0`、`1` 以外的值，都会报错。找不到密钥时，Jev 关闭，Apple 和 WWDC 搜索不做筛选直接运行。

如果你为其他工具导出了这些密钥之一，但不想使用 Jev，请设置 `DOCS_LIBRARIAN_JEV_RERANK=0`。

当 Jev 调用失败（额度用尽、离线或任何错误）且已安装 `llm-ext` 命令时，改由 `llm-ext` 为 8 个候选评分：搜索的第一条结果，以及与查询共有单词最多的候选。它使用您自己的 `llm-ext` 分类配置或其本地模型。答案中的 `Jev:` 行会说明这一点及原因。如果没有 `llm-ext`，或它在 45 秒内没有回答，Claude Code 文档搜索会改用文档网站自己的搜索，其他搜索则以 Jev 的错误失败。

- **排序路线：** 两个工具都接受 `ranking`：`classic` 或 `relevance`。默认是 `relevance`；`DOCS_LIBRARIAN_RANKING` 可覆盖默认值，工具参数优先于两者。`classic` 是原有行为：`search_apple_docs` 使用原有的搜索和分组，`search_wwdc_content` 使用子串匹配。`relevance` 是广召回。对 `search_apple_docs`，关闭 Jev 筛选时，它与 `classic` 执行同一次搜索，只改变结果的排序和分组；广召回仅在开启筛选时发生：最多 6 个由您的查询派生的子查询，加上与最佳命中位于同一文档层级的页面，再由 Jev 从中挑选。对 `search_wwdc_content`，它使用宽松匹配（任一查询词、前缀、容忍一处拼写错误），按视频覆盖的查询词数量排序。下面的延迟数字是全新进程中第一次调用的耗时（每个查询都在全新的进程中运行，因此每个数字都包含进程启动和首批网络连接的时间）。每条 `docs-librarian` 命令都会启动一个全新的进程，因此每次调用都要付出这笔启动开销。`search_apple_docs`（会发出真实的 Apple 请求）的中位数：关闭筛选时两条路线都约为 12 秒，开启筛选的 `relevance` 约为 15 秒（p90 约 25 秒）。`search_wwdc_content` 基于本地数据运行，在这第一次调用中 `relevance` 耗时约为 `classic` 的 1.5-3 倍（关闭筛选时中位数约 8 秒对 5 秒）。最坏的情况是首次从磁盘读取数据文件：像 “SwiftUI” 这样宽泛的单词查询最长可达约 45 秒，而文件缓存之后同一查询约需 8-11 秒。对开启筛选的 `relevance`，上限是 120 秒的截止时间。
- **首条结果与评测：** 在 `relevance` 路线上，`search_apple_docs` 的筛选始终把原始查询的直接首条结果（标记为置顶）放在最前，其余名额由 Jev 填充；传 `select: false` 可查看完整列表。使用 `ranking: 'classic'` 且开启筛选时，`search_apple_docs` 输出原有的未置顶、分组的结果。在 20 个查询的评测中，WWDC 筛选使正确的会话在前 5 名中出现了 8/8 次，而未筛选时为 5/8；对于 Apple 文档，直接搜索的首条结果通常已经正确，因此 `relevance` 路线始终保留它。
- **参数：** 两个工具都接受 `select`（`true` 或 `false`；默认只要 Jev 开启就开启，见上文）和 `maxResults`（1-20，默认 5，关闭筛选时忽略）。对于列表式请求（“所有 X”“列出每个 Y”），请传 `maxResults: 20` 或 `select: false`。Jev 未启用时传 `select: true` 会报错。
- **弱匹配与无强匹配提示：** 如果最佳分数低于 0.50，结果会带有提示 “Weak match: the best score is ... These results are related to the query, not a confident answer; try shorter identifier-level queries.”。如果没有结果的分数超过 0.30，则只返回最佳结果（对 `relevance` 路线上的 `search_apple_docs`：置顶的首条结果加 Jev 的最佳猜测），并附带 “No strong match” 提示。只有 `relevance` 路线上的 `search_apple_docs` 会在该提示中写明 0.30 的阈值和最佳分数。具体句子因工具和路线而异：`search_apple_docs` 的 `classic` 路线写作 “no result scored above the relevance threshold” 并以 “Treat the result below as a weak guess.” 结尾，`search_wwdc_content` 则在两条路线上都写作 “no video scored above the relevance threshold”。
- **`search_wwdc_content` 中的 `limit`：** 开启筛选时，`limit` 是召回宽度：按匹配数排序的前这么多个视频会交给 Jev 评分（最多 256）。省略 `limit` 时，会对最多 256 个的全部候选评分。关闭筛选时，`limit` 保持原有含义（默认 20，最大 100）。当扫描匹配的视频多于已评分的数量时，标题行显示 “Selected N of M scored (of T matching)”。
- **发送的内容及接收方：** 开启筛选时，查询以及每个候选的标题、摘要（仅 Apple 文档结果）、URL、主题，对于 WWDC 还有其首个匹配处的摘录（字幕稿或代码），会连同您的 API 密钥发送给您选择的提供方：`typesafe` 为 `api.typesafe.ai`，`openrouter` 为 `openrouter.ai`，`gateway` 为 `JEV_GATEWAY_URL` 中的 URL。关闭筛选时不会发送任何内容。
- **费用：** 这是付费服务，由提供方向您的密钥计费。实测数量级：约 17 条 Apple 文档结果约 $0.0001，约 90 个 WWDC 候选约 $0.001，达到 256 个候选上限时最多约 $0.003；开启 Jev 筛选的一次搜索通常远低于一美分。在 `classic` 路线上，筛选通常增加不到 2 秒延迟；提供方较慢或重试时最多约 15 秒。`relevance` 路线更慢（见排序路线）。
- **快速失败：** 开启筛选时，任何失败（缺少密钥、提供方无效、重试后仍出现网络或提供方错误）都会返回错误，而不是未排序的结果。如需未过滤的结果，请传 `select: false`。

筛选设计移植自 [jgrep](https://github.com/kyu1204/jgrep)（MIT）。

## Claude Code 文档搜索（需要 Jev）

`search_claude_code_docs` 搜索 Claude Code 文档：索引 https://code.claude.com/docs/llms.txt（每次调用都实时获取）和 llms-full.txt（约 11 MB，缓存在磁盘上，每次调用都用 If-Modified-Since 重新校验；冷启动时会下载）。它返回简短回答，并把匹配章节的完整正文写入报告文件。`get_claude_code_doc_content` 读取页面 URL（https://code.claude.com/docs/en/....md）或按 sectionId 读取单个章节。 `get_claude_code_changelog` 读取实时更新日志，只返回所请求的版本块（`latest` N、单个 `version`，或 `fromVersion`/`toVersion` 范围）；用 `get_claude_code_doc_content` 读取更新日志页面（无论整页还是指定 sectionId）都会被拒绝。
`search_claude_code_changelog` 通过一次 Jev 评分按语义搜索更新日志，返回最匹配的版本（默认搜索最新的 50 个版本；可用 `allVersions: true` 或 `fromVersion`/`toVersion` 范围扩大，`maxResults` 按版本数计数）。2026-10-27 实测：默认搜索约 0.6 美分，搜索全部版本约 1.3 至 1.5 美分。使用 `source: "extended"`（非官方的 Piebald-AI 更新日志，CC BY 4.0）时，按 6 KB 的完整条目窗口搜索；默认范围为最新的 50 个版本，候选池将超出上限（1,024 个窗口、4 MiB）时更少，响应头会列出所搜索的版本。`badges`（`documented`、`wrong-version`、`undocumented`）只保留这些条目；`tags`、`categories`、`fromDate`/`toDate` 和 `page` 与之同用时会被拒绝。2026-11-28 实测（Jev 报告）：默认 extended 搜索约 3 美分，达到上限时估计最多约 4 美分（未实测）。列出的每个版本都附带现成的 `get_claude_code_changelog` 调用，其 `page` 对响应头所指明的 README 版本（ETag）有效。与 `search_claude_code_docs` 一样需要 Jev。

- `maxPages`（1 到 10，默认值 3）是 Jev 页面筛选（按标题评分）保留的页面数。整个文档中 BM25 得分最高的 20 个章节会另外加入。随后 Jev 再用一次评分，为所有这些章节的窗口打分。`maxResults`（1 到 20，默认值 5）是列出的章节数。超出范围的值会报错。查询在 JSON 编码后限制为 2,000 个字符。
- 简短回答包含：查询行；`Best match: strong | weak | none (best score X)`；`Report: <绝对路径>`；每个列出的章节一行（`page > heading path | sectionId | score | report lines A-B (best window C-D)`）；更新日志匹配时的更新日志指引行；章节 #1 得分最高的窗口（原文照录，并标明为部分视图）；以及 Jev 用量行。`strong` 表示最高得分至少为 0.5。`weak`（至少 0.3）和 `none` 是无法下结论的区间：下结论之前，请先阅读所指向的报告行。该区间绝不表示文档没有覆盖该主题。
- 报告文件是 Markdown。它包含每个所报告章节的完整正文，代码块保持完整，绝不截断，并按页面分组。凡得分至少为 0.3 的章节都在其中（至少包含得分最高的一个，最多为 `maxResults` 的 4 倍）。文件夹取以下第一个可用者：本次调用的可选参数 `reportsDir`（绝对路径文件夹，仅对这一次搜索有效）；`DOCS_LIBRARIAN_REPORTS_DIR`（必须是绝对路径）；`$CLAUDE_PROJECT_DIR/reports_dev/cc-docs-search/`；`~/.cache/docs-librarian-cache/reports/cc-docs-search/`。文件名为 `<YYYYMMDD_HHMMSS+HHMM>-<query-slug>.md`，重名时加 `-2`、`-3`。两个默认文件夹中的报告在 1 小时后会被下一次 `docs-librarian` 命令永久删除（`DOCS_LIBRARIAN_CACHE_MAX_AGE_S`）；要保留请指定 `reportsDir`。`$CLAUDE_PROJECT_DIR` 在启动时读取；在 Claude Code 之外不会设置该变量，因此使用 `~/.cache/docs-librarian-cache` 下的文件夹。该命令第一次写入项目默认文件夹时，会在其中放一个只含 `*` 的 `.gitignore`，因此在任何仓库中报告都不会被跟踪；之前已提交到那里的报告需要执行 `git rm --cached`。
- 每次搜索写入一份报告，`docs-librarian` 命令只在两个默认文件夹中各保留最新的 50 个报告文件（`CC_DOCS_REPORTS_KEEP`）：每次写入之后，它会删除文件名符合上述报告名称格式的较旧文件，文件夹中的其他文件绝不会被触碰。用 `reportsDir` 或 `DOCS_LIBRARIAN_REPORTS_DIR` 指定的文件夹绝不会被清理。由于每次搜索都会写入文件，`search_claude_code_docs` 不是只读工具。
- 请先阅读 `Best match` 行和章节 #1 的窗口，再阅读所列的报告行范围（或在报告中 grep）。只有对不在报告中的章节，才调用 `get_claude_code_doc_content`。
- 该搜索需要 Jev：只要设置了 `OPENROUTER_API_KEY` 或 `TYPESAFE_API_KEY`（或 `DOCS_LIBRARIAN_JEV_PROVIDER` 及其密钥），Jev 默认开启（见上方 Jev 部分）。设置 `DOCS_LIBRARIAN_JEV_RERANK=0` 或没有密钥时，搜索会在发出任何请求之前立即失败。没有 Jev 时没有回退方案：错误信息会这样说明，并建议设置提供商密钥，或者（针对 Apple 文档）使用无需 Jev 即可工作的 `search_apple_docs` 加 `select: false`。
- 2026-11-29 实测（4 个实时查询，Jev 报告）：每次搜索 0.84 至 1.34 美分，每次调用 4.3 至 6.6 秒。早期有两次运行耗时 22 秒，其原因未经测量。
- 任何获取失败（不使用过期缓存）、任何 Jev 失败、报告文件写入失败或 120 秒期限到期，都会使整个调用失败。没有部分结果，也没有未排序的回退方案。
- 技能 `dla-cc-docs-search` 详细介绍了用法。其配套技能 `dla-cc-changelog` 读取更新日志（见[技能](#技能)）。

## 开发

本节面向维护者，插件用户无需关注。要求：Node.js 22 或更高版本和 pnpm（版本由 `package.json` 中的 `packageManager` 固定）。

```bash
pnpm install --frozen-lockfile   # 安装开发依赖
pnpm build                       # 重新生成 servers/apple-docs/
pnpm typecheck                   # tsc --noEmit
pnpm lint                        # eslint src
pnpm test                        # Jest 测试套件
```

- **构建结果会被提交。** `servers/apple-docs/` 是 `docs-librarian` 命令运行的文件，`src/` 的每个模块对应一个 JavaScript 文件，用户机器上无需安装依赖。修改 `src/` 后，请运行 `pnpm build` 并提交结果：当已提交的文件与全新构建不同时，新鲜度测试（`tests/bundle-freshness.test.ts`）会失败。
- **不要添加 npm 或 bun 锁文件。** 如果 `package.json` 旁边存在 `package-lock.json`、`npm-shrinkwrap.json`、`bun.lock` 或 `bun.lockb`，Claude Code 会在插件根目录运行 `npm ci`，把所有开发依赖安装到每个用户的机器上。本仓库使用 pnpm，Claude Code 会忽略其锁文件。守卫测试（`tests/plugin-lockfile-guard.test.ts`）会在这些文件出现时失败。
- **没有运行时依赖。** 发布的文件只能导入彼此和 Node 内置模块；遇到其他导入时 `pnpm build` 会停止。`package.json` 中的依赖仅用于开发。
- **发布。** 使用 CPV 标准流水线发布：`uv run python scripts/publish.py`（lint、验证、测试、在 `plugin.json`、`package.json` 和 `pyproject.toml` 中递增版本、changelog、标签、推送和 GitHub 发布）。不会向 npm 发布任何内容。

## 贡献

欢迎贡献！以下是开始的方法：

1. **Fork** 仓库
2. **创建** 功能分支: `git checkout -b feature/amazing-feature`
3. 使用 Conventional Commits 格式**提交**更改（CI 中的 commitlint 会检查）: `git commit -m "feat: add amazing feature"`
4. **推送** 到分支: `git push origin feature/amazing-feature`
5. **打开** Pull Request

## 许可证

MIT 许可证 - 详见 [LICENSE](LICENSE)。原始版权归 kimsungwhee 所有，新增部分版权归 Emasoft 所有。

## 免责声明

此项目与 Apple Inc. 无关联或认可。它使用公开可用的 Apple 开发者文档 API 用于教育和开发目的。

---

[报告问题](https://github.com/Emasoft/docs-librarian-agent/issues) • [请求功能](https://github.com/Emasoft/docs-librarian-agent/issues/new) • [源码](https://github.com/Emasoft/docs-librarian-agent)
