# Docs Librarian Agent

<!--BADGES-START-->
[![Version](https://img.shields.io/badge/version-7.0.0-blue)](https://github.com/Emasoft/docs-librarian-agent/releases)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)
<!--BADGES-END-->

Claude Code 向けの Apple 開発者ドキュメント: iOS、macOS、watchOS、tvOS、visionOS のドキュメント、フレームワーク、API、SwiftUI、UIKit、WWDC ビデオを検索し、Swift/Objective-C のコード例、API リファレンス、技術ガイドを Claude Code のセッション内で直接取得できます。プラグインにはコマンドラインツール `docs-librarian` が同梱されているため、プラグインをインストールするだけで使えます。

このプラグインには 14 個のスキル (`/docs-librarian-agent:dla-<name>`) も付属します: Apple ドキュメント検索、プラットフォーム別の Apple SDK リリースノート、Claude Code ドキュメント検索と変更履歴、そして `/dla-ask-the-librarian` です ([スキル](#スキル)と[ライブラリアンエージェント](#ライブラリアンエージェント)を参照)。

このプラグイン (`docs-librarian-agent`) は kimsungwhee 氏の [kimsungwhee/apple-docs-mcp](https://github.com/kimsungwhee/apple-docs-mcp) (MIT ライセンス) をベースにしています。独立したフォークであり、Claude Code プラグインとして再パッケージされています。npm では公開されていません。

[English](README.md) | **日本語** | [한국어](README.ko.md) | [简体中文](README.zh-CN.md)

**目次**

- [クイックスタート](#クイックスタート)
  - [要件](#要件)
  - [Claude Code セッションから](#claude-code-セッションから)
  - [ターミナルから](#ターミナルから)
  - [更新とアンインストール](#更新とアンインストール)
  - [5.x からのアップグレード](#5x-からのアップグレード)
  - [トラブルシューティング](#トラブルシューティング)
- [機能](#機能)
- [使用例](#使用例)
  - [検索とドキュメントアクセス](#検索とドキュメントアクセス)
  - [Apple Design と HIG](#apple-design-と-hig)
  - [フレームワークと API とプラットフォーム](#フレームワークと-api-とプラットフォーム)
  - [更新と概要とサンプルコード](#更新と概要とサンプルコード)
  - [WWDC ビデオ](#wwdc-ビデオ)
  - [高度な使い方](#高度な使い方)
- [スキル](#スキル)
  - [リリースノートスキル](#リリースノートスキル)
  - [ライブラリアンエージェント](#ライブラリアンエージェント)
- [ツール](#ツール)
- [技術アーキテクチャ](#技術アーキテクチャ)
  - [パフォーマンス機能](#パフォーマンス機能)
  - [キャッシュ戦略](#キャッシュ戦略)
- [WWDC データ](#wwdc-データ)
- [設定](#設定)
  - [Jev セマンティック選択 (キーがあればデフォルトで有効、有料)](#jev-セマンティック選択-キーがあればデフォルトで有効有料)
- [Claude Code ドキュメント検索 (Jev が必要)](#claude-code-ドキュメント検索-jev-が必要)
- [開発](#開発)
- [コントリビューション](#コントリビューション)
- [ライセンス](#ライセンス)
- [免責事項](#免責事項)

## クイックスタート

### 要件

- [Claude Code](https://code.claude.com/docs/en/overview)
- `PATH` 上の `node` (Node.js 22 以降)。同梱の `docs-librarian` コマンドは `node` で実行されますが、Claude Code のネイティブインストーラーは Node.js を同梱しません。`node --version` で確認してください。
- WWDC データ用に約 11 MB のディスク容量。WWDC ツールを初めて使うときに一度だけダウンロードされます ([WWDC データ](#wwdc-データ)を参照)。

### Claude Code セッションから

```text
/plugin marketplace add Emasoft/emasoft-plugins
/plugin install docs-librarian-agent@emasoft-plugins
```

### ターミナルから

```bash
claude plugin marketplace add Emasoft/emasoft-plugins
claude plugin install docs-librarian-agent@emasoft-plugins --scope user
```

Claude Code を再起動 (または `/reload-plugins` を実行) してプラグインを有効化し、Claude に `docs-librarian list` の実行を頼んでください。プラグインのすべてのツールが表示されます。

### 更新とアンインストール

```bash
claude plugin update docs-librarian-agent@emasoft-plugins
claude plugin uninstall docs-librarian-agent
```

**以前のプラグイン名からのアップグレード。** プラグインは `docs-librarian-agent` に改名されました (リポジトリ https://github.com/Emasoft/docs-librarian-agent)。スキルは `dla-` で始まるようになり、ツールは `docs-librarian` コマンドとして実行します ([ツール](#ツール)を参照)。新しい名前でプラグインをインストールし (上記を参照)、その後に古いものをアンインストールしてください (`claude plugin list` でその名前を確認できます)。WWDC データは新しいキャッシュフォルダーにもう一度ダウンロードされます ([5.x からのアップグレード](#5x-からのアップグレード)を参照)。

### 6.x からのアップグレード

- **MCP サーバーはなくなりました。** 同じツールとパラメーターを持つ `docs-librarian` コマンドに置き換わりました。`mcp__plugin_docs-librarian-agent_apple-docs__search_apple_docs` は `docs-librarian search_apple_docs --query "..."` になります。権限ルールとエージェントの `tools:` リストから古いツール名を削除してください。確認なしで実行するには `Bash(docs-librarian:*)` を許可します。
- **シェルが必要です。** コマンドを実行できないホストでは、このプラグインは使えません。
- **ダウンロードしたデータは 1 時間後に削除されます** (WWDC データも含みます)。`DOCS_LIBRARIAN_CACHE_MAX_AGE_S` で期限を変更できます。

### 5.x からのアップグレード

プラグインの名前は `docs-librarian-agent` になりました。`docs-librarian-agent@emasoft-plugins` としてインストールしてください。

**キャッシュ。** アップグレード後の最初のツール呼び出しで、`docs-librarian` コマンドは以前のバージョンのキャッシュフォルダーを 1 回だけ削除します: `~/Library/Caches/apple-docs-mcp`、`~/.cache/apple-docs-mcp`、`$XDG_CACHE_HOME/apple-docs-mcp`、システムの一時フォルダーにある `apple-docs-mcp` と `apple-docs-mcp-design-*`、および旧プラグインのデータフォルダーにある `wwdc-data` フォルダーです。これらはキャッシュなので、内容は新しいフォルダー `~/.cache/docs-librarian-cache` にもう一度ダウンロードされます ([キャッシュ戦略](#キャッシュ戦略)を参照)。フォルダーを削除できなかった場合は、次の起動時に再試行されます。

**環境変数。** 次の変数は名前が変わりました。古い名前はもう読み込まれません。`APPLE_DOCS_MCP_CACHE_DIR` は廃止されました。`DOCS_LIBRARIAN_CACHE_DIR` を使ってください。

| 旧名 | 新名 |
|------|------|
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
| `APPLE_DOCS_MCP_CACHE_DIR` | `DOCS_LIBRARIAN_CACHE_DIR` (廃止、上記を参照) |

### トラブルシューティング

- **`docs-librarian` が起動しない?** このコマンドは `node` で実行されます。GUI アプリはシェルの `PATH` を継承しないことがあります。ターミナルで `which node` を実行し、そのディレクトリが Claude Code を起動するプロセスの `PATH` に含まれていることを確認してください。プラグインには Node.js 22 以降が必要です。
- **`search_apple_docs` が何も返さない、またはエラーになる?** developer.apple.com の検索ページが内部で使用している、非公開の Apple 検索バックエンド (`devintserv.msc.sbz.apple.com`) に依存しています。Apple がレスポンス形式を変更すると、このプラグインが追従するまで `search_apple_docs` は動作しなくなることがあります。`get_apple_doc_content`、`search_framework_symbols`、WWDC ツールはこのエンドポイントに依存せず、引き続き動作します。
- **`search_apple_docs` が遅い?** Apple は結果全体をストリーミングで返すため、検索には通常 5〜25 秒 (中央値は約 10 秒) かかります。

## 機能

- **スマート検索**: SwiftUI、UIKit、Foundation、CoreData、ARKit などの Apple 開発者ドキュメントのインテリジェント検索
- **完全なドキュメントアクセス**: Swift、Objective-C、フレームワークドキュメントのための Apple JSON API への完全アクセス
- **Apple Design と HIG へのアクセス**: Human Interface Guidelines の JSON、Apple Design ページ、Design Resources カタログ項目を読み取り
- **デザインリソースのプレビュー**: Apple 提供の HIG 画像とリソースのサムネイルを返却。`docs-librarian` が各画像をファイルに保存し、そのパスを表示
- **ダウンロード可能なデザインリソース**: Apple が直接ホストするテンプレート、フォント、ツール、アーカイブをローカルキャッシュにダウンロード。`docs-librarian` がキャッシュした各ファイルのパスを表示
- **フレームワークインデックス**: iOS、macOS、watchOS、tvOS、visionOS フレームワークの階層 API 構造を閲覧
- **テクノロジーカタログ**: SwiftUI、UIKit、Metal、Core ML、Vision、ARKit を含む Apple テクノロジーを探索
- **ドキュメント更新**: WWDC 2025/2026 発表、iOS 27、macOS 27、最新 SDK リリースを追跡
- **テクノロジー概要**: Swift、SwiftUI、UIKit、すべての Apple 開発プラットフォームの包括的なガイド
- **サンプルコードライブラリ**: iOS、macOS、クロスプラットフォーム開発のための Swift および Objective-C コード例
- **WWDC ビデオライブラリ**: WWDC 2014-2026 セッションを検索、トランスクリプト、Swift/SwiftUI コード例、リソース付き (データは初回使用時に一度だけダウンロードされます)
- **関連 API 発見**: SwiftUI ビュー、UIKit コントローラー、フレームワーク固有の API 関係を検索
- **プラットフォーム互換性**: iOS 13+、macOS 10.15+、watchOS 6+、tvOS 13+、visionOS 互換性分析
- **高性能**: Xcode、Swift Playgrounds、AI 駆動開発環境に最適化
- **スマート UserAgent プール**: 自動障害回復とパフォーマンス監視を備えた、Safari-on-macOS の User-Agent 文字列 (プールに 25 個) のローテーション
- **マルチプラットフォーム**: 完全な iOS、iPadOS、macOS、watchOS、tvOS、visionOS ドキュメントサポート
- **ベータ & ステータス追跡**: ベータおよび新リリースの API、非推奨 UIKit メソッド、新しい SwiftUI 機能を追跡

## 使用例

自然な言葉で Claude に尋ねるだけで、適切なツールが選ばれます。例:

### 検索とドキュメントアクセス

```text
"SwiftUI アニメーションを検索"
"withAnimation API ドキュメントを見つける"
"Swift の async/await パターンを調べる"
"UITableView のデリゲートメソッドを表示"
"Core Data NSPersistentContainer の例を検索"
"AVFoundation のビデオ再生 API を見つける"
"SwiftUI フレームワークの詳細情報を取得"
"withAnimation API を関連 API 付きで表示"
"SwiftData のプラットフォーム互換性を取得"
"UIViewController のドキュメントを類似 API 付きで表示"
"NSManagedObjectContext のドキュメントを表示"
"URLSession の async/await メソッドを取得"
```

### Apple Design と HIG

```text
"レイアウトに関する Apple Design ドキュメントを検索"
"色に関する HIG ページを読む"
"iOS テンプレート向けの Apple Design Resources を一覧表示"
"この resourceId の Apple Design リソースをダウンロード"
"レイアウト HIG ページの Apple Design 例を表示"
```

### フレームワークと API とプラットフォーム

```text
"SwiftUI フレームワークの API インデックスを表示"
"名前が UIView* に一致する UIKit クラスを一覧表示"
"ARKit フレームワークの構造を閲覧"
"WeatherKit の API 階層を取得"
"Core ML のモデル読み込み API を探索"
"Vision フレームワークの画像解析 API を表示"
"UIViewController に関連する API を見つける"
"withAnimation に類似する API を表示"
"SwiftData ドキュメントのすべての参照を取得"
"Core Data NSManagedObject の代替を探す"
"最新 iOS のすべてのベータフレームワークをリスト"
"グラフィックス & ゲームテクノロジーを表示"
"どの機械学習フレームワークが利用可能？"
"Vision フレームワークのプラットフォーム互換性を分析"
```

### 更新と概要とサンプルコード

```text
"最新の WWDC 更新を表示"
"SwiftUI の新機能は？"
"iOS のテクノロジー更新を取得"
"Xcode のリリースノートを表示"
"最新更新のベータ機能を検索"
"アプリデザインと UI のテクノロジー概要を表示"
"ゲーム開発の包括的なガイドを取得"
"AI と機械学習の概要を探索"
"iOS 専用のテクノロジーガイドを表示"
"データ管理テクノロジーの概要を取得"
"SwiftUI サンプルコードプロジェクトを表示"
"機械学習のサンプルコードを検索"
"UIKit サンプルプロジェクトを取得"
"注目の WWDC サンプルコードを表示"
"Core Data サンプル実装を検索"
"ベータサンプルコードプロジェクトのみを表示"
```

### WWDC ビデオ

```text
"SwiftUI に関する WWDC ビデオを検索"
"機械学習の WWDC セッションを検索"
"WWDC 2026 ビデオを表示"
"async/await WWDC トークを検索"
"Swift 並行処理に関する WWDC ビデオを検索"
"アクセシビリティに焦点を当てた WWDC セッションを表示"
"WWDC セッション 10176 の詳細を取得"
"WWDC23 SwiftData セッションのトランスクリプトを表示"
"WWDC ビデオ 10019 のコード例を取得"
"Vision Pro WWDC セッションのリソースを表示"
"Meet async/await in Swift セッションのトランスクリプトを取得"
"すべての WWDC トピックをリスト"
"Swift トピックの WWDC ビデオを表示"
"開発者ツールに関する WWDC ビデオを取得"
"2023 年の WWDC ビデオをリスト"
"すべての SwiftUI および UI フレームワークセッションを表示"
"機械学習 WWDC コンテンツを取得"
```

### 高度な使い方

```text
"@State の関連 API をプラットフォーム分析付きで見つける"
"SwiftUI ドキュメントのすべての参照を解決"
"Vision フレームワークのプラットフォーム互換性分析を取得"
"UIViewController に類似する API を深い検索で見つける"
```

## スキル

このプラグインには 14 個のスキルが付属します: 13 個のドキュメントスキルと `dla-ask-the-librarian` です。`/docs-librarian-agent:dla-<name>` の形式で呼び出します (`dla` は Docs Librarian Agent の略です)。`dla-the-skills-menu` (エージェントがスキルを選ぶために読み込むカタログ) と `dla-ask-the-librarian` (質問をライブラリアンエージェントに渡します。[ライブラリアンエージェント](#ライブラリアンエージェント)を参照) を除くすべてのスキルは、同梱の `docs-librarian` コマンドを通じてドキュメントをライブで読み取り、記憶から答えるのではなく、根拠にしたページを引用します。

| スキル | 呼び出し | 内容 |
|--------|----------|------|
| `dla-apple-docs-search` | `/docs-librarian-agent:dla-apple-docs-search` | Apple の公式ドキュメントを調べます: Swift、SwiftUI、UIKit、AppKit、Objective-C の API、提供状況と非推奨、Human Interface Guidelines、デザインリソース、サンプルコード、テクノロジー概要、WWDC セッション |
| `dla-apple-ios-sdk-changelog` | `/docs-librarian-agent:dla-apple-ios-sdk-changelog` | iOS SDK リリースノート (13.1 以降、バージョンごとに共有の「iOS & iPadOS」ページが 1 つ) |
| `dla-apple-ipados-sdk-changelog` | `/docs-librarian-agent:dla-apple-ipados-sdk-changelog` | iPadOS SDK リリースノート (共有の「iOS & iPadOS」ページの別名。iPadOS 16 には専用ページがあります) |
| `dla-apple-macos-sdk-changelog` | `/docs-librarian-agent:dla-apple-macos-sdk-changelog` | macOS SDK リリースノート (AppKit と Foundation のトピックページは除外され、ヘッダーに件数が表示されます) |
| `dla-apple-safari-sdk-changelog` | `/docs-librarian-agent:dla-apple-safari-sdk-changelog` | Safari リリースノート (Safari Technology Preview は対象外) |
| `dla-apple-swift-sdk-changelog` | `/docs-librarian-agent:dla-apple-swift-sdk-changelog` | Xcode のリリースノートから読み取る Swift ツールチェーンのノート。引数は Xcode のバージョンで、Swift のバージョンではありません |
| `dla-apple-tvos-sdk-changelog` | `/docs-librarian-agent:dla-apple-tvos-sdk-changelog` | tvOS SDK リリースノート |
| `dla-apple-visionos-sdk-changelog` | `/docs-librarian-agent:dla-apple-visionos-sdk-changelog` | visionOS SDK リリースノート (最初のページは visionOS 1.0。Apple は visionOS のパッチ版ページを公開していません) |
| `dla-apple-watchos-sdk-changelog` | `/docs-librarian-agent:dla-apple-watchos-sdk-changelog` | watchOS SDK リリースノート |
| `dla-apple-xcode-sdk-changelog` | `/docs-librarian-agent:dla-apple-xcode-sdk-changelog` | Xcode リリースノート (Swift ツールチェーンのセクションを含む) |
| `dla-ask-the-librarian` | `/docs-librarian-agent:dla-ask-the-librarian` | ライブラリアンエージェントに質問を 1 つ投げ (`/dla-ask-the-librarian <question>`)、出典 URL を添えた回答だけを返します ([ライブラリアンエージェント](#ライブラリアンエージェント)を参照) |
| `dla-cc-changelog` | `/docs-librarian-agent:dla-cc-changelog` | 1 つのバージョン、区間、または最新の Claude Code 変更履歴 |
| `dla-cc-docs-search` | `/docs-librarian-agent:dla-cc-docs-search` | 記憶から答えるのではなく、公式の Claude Code ドキュメント (code.claude.com/docs) を調べます |
| `dla-the-skills-menu` | ユーザーからは呼び出せません | このプラグインのスキルのカタログ。エージェントが `Skill()` で読み込み、実行時に下流のスキルを選びます |

### リリースノートスキル

9 つの Apple SDK 変更履歴スキル (`dla-apple-*-sdk-changelog`) はいずれも、バージョン (`18`、`18.4`)、区間 (`17-18`)、`latest N`、または最新版を示す空欄を受け取り、単一のツール `get_apple_sdk_changelog` でリリースノートを読み取ります。これは決定的な読み取りで、Jev は使わず、費用もかかりません。バージョンはそのプラットフォームに存在するものでなければなりません (たとえば watchOS に 18 はありません)。Swift スキルは `26` のような Xcode のバージョンを受け取り、Xcode のリリースノートから Swift ツールチェーンのノートを読み取ります。

`/docs-librarian-agent:dla-cc-changelog <semver version or interval, empty = most recent>` は、`get_claude_code_changelog` で 1 つのバージョン (`2.1.300`)、区間 (`2.1.300-2.1.310`)、または最新バージョンの Claude Code 変更履歴を読み取ります。

### ライブラリアンエージェント

このプラグインには調査用のエージェント `docs-librarian-main-agent` (ライブラリアン。Haiku で動作します) も付属します。Apple 開発者ドキュメント (API、Human Interface Guidelines、WWDC セッション、SDK と Xcode のリリースノート) または Claude Code (機能、設定、フック、プラグイン、変更履歴) に関する質問を 1 つだけ受け付けます。自分のコンテキストの中で検索を実行してページを読み、各事実の出典 URL (Claude Code の場合はセクションのパンくずも) を添えた回答だけを返します。見つからない場合は、試したクエリを添えて "Not found in the documentation" と返します。生の検索結果が呼び出し元に届くことはないため、他のエージェントはこれを起動して自分のコンテキストを節約できます。`docs-librarian-agent:docs-librarian-main-agent` という名前で呼び出され、定義は `agents/docs-librarian-main-agent.md` にあります。

自分で質問するには、`/dla-ask-the-librarian <question>` を実行します (完全な形は `/docs-librarian-agent:dla-ask-the-librarian`)。質問が空の場合は、使い方の行だけを表示します。

## ツール

ツールは `docs-librarian` コマンドとして実行します。検索するには、Apple 開発者ドキュメントは `docs-librarian apple "NavigationStack"`、Claude Code ドキュメントは `docs-librarian claude "hooks"` を使います。それ以外は `docs-librarian list`、`docs-librarian help <tool>` の後に `docs-librarian <tool> --flag value` を実行します。プラグインの `bin/docs-librarian` は Claude Code の Bash ツールで PATH 上にあり、Node 22 以降が必要です。これらのコマンドを入力する必要はありません。必要なことを伝えれば Claude がツールを実行します。

**開始時の案内。** プラグインのフックが、すべてのセッションとサブエージェントに短い案内 (約 100 トークン) を追加します。どのコマンドが Claude Code のドキュメントを検索し、どのコマンドが Apple のドキュメントを検索するかを示すものです。これがないと、エージェントはウェブを検索したり、Claude Code の機能を Apple のドキュメントで探したりすることがよくありました。 `DOCS_LIBRARIAN_ROUTING_NOTE=0` でオフにできます。

| ツール | 説明 | 主要機能 |
|--------|------|----------|
| `search_apple_docs` | Apple 開発者ドキュメント検索 | 公式検索 API、特定の API・クラス・メソッドの検索 |
| `get_apple_doc_content` | 詳細なドキュメントコンテンツ取得 | JSON API アクセス、オプション拡張分析（関連/類似 API、プラットフォーム互換性） |
| `search_apple_design_docs` | Apple Design と HIG のコンテンツ検索 | HIG JSON 参照、Design ページ、Design Resources カタログ |
| `get_apple_design_content` | Apple Design と HIG ページの読み取り | HIG JSON レンダリング、`/design/` ページ用の HTML フォールバック |
| `list_apple_design_resources` | Apple Design Resources の一覧 | 安定したリソース ID、カテゴリ/プラットフォーム/形式フィルター、プレビューとリンク |
| `download_apple_design_resource` | Apple Design リソースの直接ダウンロード | ローカルキャッシュ。`docs-librarian` が各リソースリンクと、キャッシュ済みの場合はそのファイルのパスを表示 |
| `get_apple_design_examples` | Apple Design のビジュアル例を返却 | 画像をファイルに保存し、`docs-librarian` が各パスを表示 |
| `list_technologies` | すべての Apple テクノロジー閲覧 | カテゴリフィルタリング、言語サポート、ベータステータス |
| `search_framework_symbols` | 特定フレームワーク内のシンボル検索 | クラス、構造体、プロトコル、ワイルドカードパターン、タイプフィルタリング |
| `get_related_apis` | 関連 API 検索 | 継承、準拠、「参照」関係 |
| `resolve_references_batch` | API 参照バッチ解決 | ドキュメントからすべての参照を抽出・解決 |
| `get_platform_compatibility` | プラットフォーム互換性分析 | バージョンサポート、ベータステータス、非推奨情報 |
| `find_similar_apis` | 類似 API 発見 | Apple 公式推奨、トピックグループ化 |
| `get_documentation_updates` | Apple ドキュメント更新追跡 | WWDC 発表、テクノロジー更新、リリースノート |
| `get_technology_overviews` | テクノロジー概要とガイド取得 | 包括的なガイド、階層ナビゲーション、プラットフォームフィルタリング |
| `get_sample_code` | Apple サンプルコードプロジェクト閲覧 | フレームワークフィルタリング（制限あり）、キーワード検索、ベータステータス |
| `list_wwdc_videos` | WWDC ビデオセッションの閲覧 | オフラインのトランスクリプトとコード、トピック/年度フィルタリング |
| `search_wwdc_content` | WWDC トランスクリプトとコードの全文検索 | 特定の議論、API の言及、実装例 |
| `get_wwdc_video` | WWDC セッション全体の取得 | 完全なトランスクリプト、コード例、リソース |
| `get_wwdc_code_examples` | WWDC セッションのコード例を閲覧 | セッションの文脈付きの実装パターン |
| `browse_wwdc_topics` | WWDC トピックカテゴリを ID 付きでリスト | `list_wwdc_videos` のフィルターに使えるトピック ID |
| `find_related_wwdc_videos` | ビデオに関連するセッションの発見 | 前提セッション、フォローアップ、類似トーク |
| `list_wwdc_years` | 利用可能なすべての WWDC 年度をリスト | ビデオ数と統計付きの年度情報 |
| `search_claude_code_docs` | Claude Code ドキュメントを検索 | code.claude.com/docs のライブインデックスと llms-full.txt、短い回答と全セクション本文を含むレポートファイルを返す (任意の `reportsDir`: その 1 回の検索のレポートを置く絶対パスのフォルダー。検索ごとにレポートが 1 つ書き込まれ、2 つのデフォルトフォルダーでは最新 50 件が保持されるため、読み取り専用ではない)、Jev が必要 |
| `get_claude_code_doc_content` | Claude Code ドキュメントのページまたはセクションを取得 | ページ URL、または sectionId で 1 セクション |
| `get_claude_code_changelog` | Claude Code の変更履歴から指定したバージョンだけを取得 | `latest`、`version` (X.Y.Z)、`fromVersion`/`toVersion` (X.Y.Z または X.Y。X.Y はその X.Y.z すべてを含む) のいずれか 1 つ、任意で `fromDate`/`toDate` (YYYY-MM-DD、両端を含む。単独でも使え、いずれか 1 つのモードを絞り込むこともできる)、任意で `tags` (VSCode のような角括弧タグ。大文字小文字を区別せず単語全体で一致) と `categories` (Added、Changed、Improved、Fixed。Fixed は "N bug fixes"、Improved は "N improvements" にも一致) で該当バージョンの一致する項目だけを残す、任意の `source` (既定 `official`、または `extended`: 非公式の Piebald-AI 変更履歴、CC BY 4.0、`badges` `documented`/`wrong-version`/`undocumented` と、回答がページ分割されるときの 1 始まりの `page` を併用可)、該当バージョンのブロックのみ返す、Jev 不要 |
| `search_claude_code_changelog` | Claude Code の変更履歴を意味検索し、最も一致するバージョンを返す | `query`、任意で `latest`、`version`、`fromVersion`/`toVersion`、`allVersions` のいずれか (既定は最新 50 バージョン)、任意で `fromDate`/`toDate` (YYYY-MM-DD、両端を含む。日付を指定すると既定の最新 50 は適用されず、いずれか 1 つのモードを絞り込む)、任意で `tags`/`categories` (上記と同じ。範囲指定の後に適用され、Jev は残った項目だけを評価)、任意の `source` (既定 `official`、または `extended`: 非公式の Piebald-AI 変更履歴、CC BY 4.0、項目単位のウィンドウで検索。extended の既定範囲は最新 50 バージョン、候補プールが上限を超える場合はそれより少ない。extended では `tags`、`categories`、`fromDate`/`toDate`、`page` は拒否される。既定の extended 検索は約 3 セント、上限時は推定で最大約 4 セント (未計測)、Jev 報告、2026-11-28) と、該当する項目だけを残す `badges` `documented`/`wrong-version`/`undocumented`、一覧に出る各バージョンにはそのまま使える `get_claude_code_changelog` の呼び出しが付く、`maxResults` はバージョン数 (1 から 20、既定 5)、Jev が必要 |

## 技術アーキテクチャ

```text
docs-librarian-agent/
├── .claude-plugin/plugin.json        # Claude Code プラグインマニフェスト
├── bin/docs-librarian                # コマンドラインツール。Claude Code の Bash ツールでは PATH 上にあります
├── servers/apple-docs/
│   └── index.js                      # docs-librarian が実行するファイル。読み込むモジュールも同じ場所にある (コミット済みの src/ のビルド)
├── src/                              # バンドルの TypeScript ソース
│   ├── index.ts                      # エントリーポイント、すべてのツールを含む
│   ├── cli.ts                        # コマンドラインのフロントエンド (docs-librarian)
│   ├── tools/                        # ツール実装 (docs、design、WWDC など)
│   └── utils/                        # キャッシュ、HTTP クライアント、UserAgent プール、エラー処理
├── scripts/                          # build-bundle.mjs と publish.py
├── tests/                            # Jest テストスイート
└── package.json                      # 開発用の依存関係とスクリプト (private)
```

### パフォーマンス機能

- **メモリベースのキャッシュ**: 自動クリーンアップと TTL をサポートする独自のキャッシュ実装。各呼び出しは新しいプロセスなので、メモリ上のキャッシュは `docs-librarian` の 1 回の呼び出しの間だけ保持されます
- **スマート UserAgent プール**: 25 個の Safari-on-macOS User-Agent 文字列のローテーション。自動障害回復とパフォーマンス監視を備えています ([設定](#設定)を参照)
- **動的ヘッダー**: 選ばれた User-Agent に合わせて生成されるブラウザー風ヘッダー (Accept、Accept-Encoding、Accept-Language、DNT、Cache-Control)
- **ウォームアップのトラフィックなし**: 各呼び出しはツール呼び出しの直後に終了するため、`docs-librarian` は Apple キャッシュのウォームアップを実行しません ([キャッシュ戦略](#キャッシュ戦略)を参照)
- **スマート検索**: 結果フォーマットを強化した Apple 公式検索 API
- **拡張分析**: オプションの関連 API、プラットフォーム互換性、類似性分析
- **エラー回復力**: 包括的なエラー処理による優雅な劣化
- **型安全性**: Zod によるランタイム検証を備えた完全な TypeScript
- **実行時依存関係ゼロ**: `docs-librarian` コマンドは Node の組み込みモジュールだけを使う JavaScript として配布され、インストールする node_modules はありません

### キャッシュ戦略

| コンテンツタイプ | キャッシュ期間 | キャッシュサイズ | 理由 |
|------------------|----------------|----------------|------|
| API ドキュメント | 30分 | 500 エントリ | 頻繁にアクセスされる、適度な更新 |
| 検索結果 | 10分 | 200 エントリ | 動的コンテンツ、ユーザー固有 |
| フレームワークインデックス | 1時間 | 100 エントリ | 安定した構造、変更頻度が低い |
| テクノロジーリスト | 2時間 | 50 エントリ | 滅多に変更されない、大容量コンテンツ |
| ドキュメント更新 | 30分 | 100 エントリ | 定期更新、WWDC 発表 |
| Apple Design コンテンツ | 2時間 | 100 エントリ | HIG と Design ページはリリースの間は安定 |
| Apple Design リソース | 2時間 | 20 エントリ | カタログのメタデータはページ読み取りより変更頻度が低い |

これらの期間とサイズは 1 つのコマンドの中でのみ適用されるプロセス内の上限であり、`docs-librarian` の呼び出し間では、ディスクにキャッシュされたファイル (下記) 以外は何も共有されません。

プラグインのすべてのダウンロードとキャッシュは、すべてのプラットフォームで 1 つのフォルダー `~/.cache/docs-librarian-cache` の下にあります。フォルダー全体を移動するには、`DOCS_LIBRARIAN_CACHE_DIR` (絶対パス) を設定します。サブフォルダーは次のとおりです:

- `wwdc-data/<version>`: WWDC データ。WWDC ツールを最初に使うときにダウンロードされます ([WWDC データ](#wwdc-データ)を参照)
- `design-docs`: ダウンロードした Apple Design ファイル。`docs-librarian` は返す各リソースリンクの横に、キャッシュ済みファイルのパスを表示します
- `cc-changelog`、`cc-changelog-extended`、`cc-docs-corpus`: キャッシュされた Claude Code の変更履歴とドキュメントコーパス
- `reports/cc-docs-search`: プロジェクトのフォルダーが分からないときの `search_claude_code_docs` のレポート ([Claude Code ドキュメント検索](#claude-code-ドキュメント検索-jev-が必要)を参照)

すべてのキャッシュを消去するには `rm -rf ~/.cache/docs-librarian-cache` を実行します。再び使うものはもう一度ダウンロードされます。Claude Code のプラグインデータフォルダーには何も保存されません。実行時にこのフォルダーへダウンロードされたもの (ドキュメント、変更履歴、WWDC データ、デザインファイル、レポート) と `$CLAUDE_PROJECT_DIR/reports_dev/cc-docs-search/` のレポートは 1 時間後に削除されます: `docs-librarian` の各コマンドは最初にそれより古いものを削除するため (変更するには `DOCS_LIBRARIAN_CACHE_MAX_AGE_S` に秒数を設定します。大きいほど長く保持されます)、WWDC データ (展開後に約 36 MB、ダウンロードは 11 MB) は 1 時間後にもう一度ダウンロードされます。

**起動時とウォームアップ。** `docs-librarian` コマンドは起動時にネットワークリクエストを送らず、Apple キャッシュのウォームアップも実行しません。各呼び出しはツール呼び出しの直後に終了するため、ウォームアップはダウンロードして捨てるだけになるからです。

## WWDC データ

WWDC ビデオデータ (2014-2026) は**プラグインに同梱されていません**。WWDC ツールを最初に呼び出すと、プラグインのデータリリースからアーカイブ (約 11 MB: 1,400 以上のセッションと完全なトランスクリプト、19 のトピックカテゴリ) を 1 つダウンロードし、SHA-256 を検証して `~/.cache/docs-librarian-cache/wwdc-data/v2` に展開します (`DOCS_LIBRARIAN_CACHE_DIR` が設定されている場合は、その下の `wwdc-data/v2`)。その後 1 時間以内の呼び出しは、どのセッションでもディスクから読み込みます。1 時間を過ぎると、どの `docs-librarian` コマンドでもこのデータを削除し、次の WWDC 呼び出しで再びダウンロードします (時間は `DOCS_LIBRARIAN_CACHE_MAX_AGE_S` で変更できます)。`docs-librarian` コマンドの起動と他のすべてのツールはダウンロードしません。ビデオ、スライド、サンプルプロジェクトはダウンロードされず、WWDC ツールはそのリンクを返すだけです。

**入力チェック。** WWDC ツールは、ファイルパスを組み立てる前に識別子を検証します。`year` はちょうど 4 桁の数字 (`list_wwdc_videos` と `browse_wwdc_topics` は `all` も受け付けます)、`videoId` は数字のみ、`topicId` は小文字の英字、数字、ハイフンでなければなりません。それ以外はエラーになります。

5.x からのアップグレード後は、古い WWDC データのフォルダーが削除され、アーカイブは新しいキャッシュフォルダーにもう一度ダウンロードされます ([5.x からのアップグレード](#5x-からのアップグレード)を参照)。

オフライン環境や GitHub に接続できないマシンでは、アーカイブを自分で展開し、プラグインにそのパスを指定してください:

```bash
mkdir -p /path/to/wwdc-data
curl -L -o wwdc-data.tar.gz https://github.com/Emasoft/apple-docs-wwdc-data/releases/download/v2/wwdc-data.tar.gz
tar xzf wwdc-data.tar.gz -C /path/to/wwdc-data
export DOCS_LIBRARIAN_WWDC_DATA_DIR=/path/to/wwdc-data
```

アーカイブの SHA-256 は `9e436884c29acb8ccef0b1077bc0713e1d380be513ba174cbf865fa7f17bc3bb` です。ダウンロードに失敗した場合、WWDC ツールは URL、保存先ディレクトリ、`DOCS_LIBRARIAN_WWDC_DATA_DIR` を示すエラーを返します。

> **注**: より新しい WWDC データのリリースを入手するには、プラグインを更新してください。

## 設定

`docs-librarian` コマンドは起動時に次のオプションの環境変数を読み取ります。変数は Claude Code を起動するプロセスの環境に設定してください。GUI から起動した Claude Code は、シェルのプロファイルでエクスポートした変数を認識しないためです (Claude Code 2.1.285 で確認。Anthropic のドキュメントには記載なし)。設定するには、変数をエクスポートしたターミナルから Claude Code を起動するか、macOS では `launchctl setenv NAME value` を実行してから Claude Code を再起動します (launchctl の値は再起動すると失われます)。

| 変数 | 説明 | デフォルト |
|------|------|------------|
| `DOCS_LIBRARIAN_CACHE_DIR` | プラグインのすべてのダウンロードとキャッシュを収める 1 つのフォルダーの絶対パス ([キャッシュ戦略](#キャッシュ戦略)を参照) | すべてのプラットフォームで `~/.cache/docs-librarian-cache` |
| `DOCS_LIBRARIAN_WWDC_DATA_DIR` | 展開済みの WWDC データアーカイブのディレクトリ。設定するとダウンロードは行われません ([WWDC データ](#wwdc-データ)を参照) | 未設定: 初回使用時にダウンロード |
| `DOCS_LIBRARIAN_CACHE_MAX_BYTES` | ダウンロードキャッシュのサイズ上限 (バイト) | 1073741824 (1 GiB) |
| `DOCS_LIBRARIAN_REPORTS_DIR` | `search_claude_code_docs` のレポートを書き込む絶対パスのフォルダー ([Claude Code ドキュメント検索](#claude-code-ドキュメント検索-jev-が必要)を参照) | 未設定: `$CLAUDE_PROJECT_DIR/reports_dev/cc-docs-search/`、なければ `~/.cache/docs-librarian-cache/reports/cc-docs-search/` |
| `MCP_DEBUG` | `true` に設定するとデバッグログを有効化 | オフ |
| `DEFAULT_ACCEPT_LANGUAGE` | Apple サーバーに送信する Accept-Language ヘッダー (`DISABLE_LANGUAGE_ROTATION=true` のときだけ使用) | `en-US,en;q=0.9` |
| `DISABLE_LANGUAGE_ROTATION` | `true` に設定すると Accept-Language ヘッダーのローテーションを停止 | オフ |
| `DISABLE_SEC_FETCH` | `true` に設定すると Sec-Fetch-* ヘッダーを送信しない | オフ |
| `DISABLE_DNT` | `true` に設定すると DNT ヘッダーを送信しない | オフ |
| `SIMPLE_HEADERS_MODE` | `true` に設定すると最小限のリクエストヘッダーを送信 | オフ |
| `DOCS_LIBRARIAN_RANKING` | `search_apple_docs` と `search_wwdc_content` のデフォルトのランキングルート: `classic` または `relevance` (下記参照) | `relevance` |
| `DOCS_LIBRARIAN_JEV_RERANK` | プロバイダーのキーが見つかれば Jev セマンティック選択はデフォルトで有効。`0` でオフ、`1` で必須にします (下記参照)。それ以外の値はエラーです | 未設定 (キーが見つかれば Jev オン) |
| `DOCS_LIBRARIAN_JEV_PROVIDER` | Jev プロバイダー: `typesafe`、`openrouter`、`gateway`。未設定の場合、`OPENROUTER_API_KEY` があればそれを、なければ `TYPESAFE_API_KEY` を使用 | 自動検出 |
| `DOCS_LIBRARIAN_LLM_EXT_FALLBACK` | `0` にすると、Jev が失敗しても [llm-ext](https://github.com/Emasoft/llm-externalizer-plugin) を実行しません (下記参照) | 未設定 (インストールされていれば llm-ext を使用) |
| `DOCS_LIBRARIAN_ROUTING_NOTE` | `0` にすると、どのコマンドがどのドキュメントを検索するかをセッションとサブエージェントに伝える短い案内をオフにします | 未設定 (案内オン) |
| `TYPESAFE_API_KEY` | `typesafe` プロバイダー用の API キー | なし |
| `OPENROUTER_API_KEY` | `openrouter` プロバイダー用の API キー | なし |
| `JEV_GATEWAY_URL`、`JEV_GATEWAY_API_KEY` | `gateway` プロバイダー用の URL と API キー | なし |

**User-Agent とリクエストヘッダー。** `docs-librarian` コマンド自身の HTTP クライアントを通して送るリクエスト (たとえば Apple のドキュメントと検索のリクエスト) は、25 個の Safari-on-macOS 文字列 (macOS 12 から macOS 26 ベータ、Safari 15 から Safari 19 ベータ。`src/utils/constants.ts` の `SAFARI_USER_AGENTS`) のプールからランダムに選んだ User-Agent を送ります。自動障害回復があり、生成されたブラウザー風ヘッダー (Accept、Accept-Encoding、Accept-Language、DNT、Cache-Control。Safari の User-Agent には Sec-Fetch-* ヘッダーは付きません) も付きます。プールに Chrome、Firefox、Edge、Windows、Linux の文字列はありません。プールを作成できない場合、クライアントは固定の Safari 文字列を 1 つ送ります。

ヘッダーをブラウザー風にしている理由: コードのコメントは、リクエストを「本物らしく見せる」(look authentic) こと、「検出されるリスクを減らす」(reduce detection risk) ことを目的として挙げています (`src/constants/browser-headers.ts`、`src/utils/http-headers-generator.ts`)。つまり、自動リクエストだと Apple に認識されにくくするためです。User-Agent をローテーションする理由としてコードにあるのは「リクエストをより分散させる」(better request distribution) という記述だけです (`src/utils/http-client.ts`)。通常の User-Agent を Apple が拒否することを示すテストはありません。値はお使いのマシンの設定ではありません。Accept-Language は 8 個の既定値を順に使い (`DEFAULT_ACCEPT_LANGUAGE` が使われるのは `DISABLE_LANGUAGE_ROTATION=true` のときだけです)、DNT は `1` か `0` をランダムに送ります (`DISABLE_DNT=true` で省略)。3 回連続で失敗した User-Agent、または 403 や 429 を返された User-Agent は 5 分間無効になり、クライアントは別のものに切り替えます (`src/utils/user-agent-pool.ts`)。プールが Safari-on-macOS だけなのは、プールが定義している文字列がそれらだけだからであり、文書化された要件があるからではありません。

`search_apple_docs` のバックエンド呼び出し (文書化されていない検索エンドポイントへの POST) は、さらに `https://developer.apple.com` の `Origin` ヘッダーと、クエリに対する developer.apple.com の検索ページを指す `Referer` ヘッダーも送ります。理由(推測であり、テストで確認していません): このエンドポイントは developer.apple.com の検索ページが自身の JavaScript から呼び出すものであり、Apple はその仕様を公開しておらず、`docs-librarian` コマンドはそのページと同じ方法で呼び出しています；これらのヘッダーがない要求をエンドポイントが拒否することを示すテストはありません。このエンドポイントに認証や Cookie は不要です。

Claude Code のドキュメントと変更履歴の読み取り、Apple SDK リリースノートの読み取り、WWDC データのダウンロード、Jev へのリクエストはこの HTTP クライアントを通らず、プールも使いません。

### Jev セマンティック選択 (キーがあればデフォルトで有効、有料)

`search_wwdc_content` と `search_apple_docs` は、Jev 関連度スコアリングサービスを使って結果をクエリに最も合致する少数 (デフォルト 5 件、最大 20 件) に絞り込み、それぞれに関連度スコアを付けて表示できます。キーが見つかればデフォルトで有効です。`OPENROUTER_API_KEY` が設定されていればそれを使い、なければ `TYPESAFE_API_KEY` を使います。または `DOCS_LIBRARIAN_JEV_PROVIDER` でプロバイダーを選び、そのプロバイダーのキー (`TYPESAFE_API_KEY`、`OPENROUTER_API_KEY`、または `JEV_GATEWAY_URL` と `JEV_GATEWAY_API_KEY`。`gateway` は明示的に設定した場合のみ使用) を設定します。**環境にこれらのキーがあれば、検索のたびに Jev のクレジットを消費します。** `docs-librarian` コマンドは起動時にこれについての通知を出力しません。キーの有無にかかわらず Jev をオフにするには `DOCS_LIBRARIAN_JEV_RERANK=0` を設定します。解決可能なプロバイダーがないのに `DOCS_LIBRARIAN_JEV_RERANK=1` を設定した場合、および `0` と `1` 以外の値はエラーです。キーが見つからない場合、Jev はオフになり、Apple と WWDC の検索は選択なしで実行されます。

他のツール用にこれらのキーのいずれかをエクスポートしていて、Jev を使いたくない場合は、`DOCS_LIBRARIAN_JEV_RERANK=0` を設定してください。

Jev の呼び出しが失敗し (クレジット切れ、オフライン、その他のエラー)、`llm-ext` コマンドがインストールされている場合は、代わりに `llm-ext` が 8 件の候補 (検索の最初の結果と、クエリと共通する単語が最も多いもの) を採点します。使われるのは、ご自身の `llm-ext` の分類プロファイルか、そのローカルモデルです。回答の `Jev:` 行にその旨と理由が示されます。`llm-ext` がないか、45 秒以内に回答しない場合、Claude Code ドキュメントの検索はドキュメントサイト自体の検索を使い、その他の検索は Jev のエラーで失敗します。

- **ランキングルート:** 両ツールとも `ranking` (`classic` または `relevance`) を受け付けます。デフォルトは `relevance` で、`DOCS_LIBRARIAN_RANKING` で上書きでき、ツールの引数が両方より優先されます。`classic` は従来の動作で、`search_apple_docs` では従来の検索とグループ化、`search_wwdc_content` では部分文字列マッチです。`relevance` は広範リコールです。`search_apple_docs` で Jev 選択がオフのときは `classic` と同じ 1 回の検索を行い、結果の並び順とグループ化だけが変わります。広範リコールは選択がオンのときだけ行われ、クエリから派生した最大 6 個のサブクエリと、上位ヒットと同じドキュメント階層のページから Jev が選びます。`search_wwdc_content` では緩やかなマッチ (クエリの単語のいずれか、前方一致、1 文字までの誤字を許容) を使い、ビデオがカバーするクエリ単語の数で順位付けします。以下のレイテンシの数値は、新しいプロセスでの最初の呼び出しのものです (各クエリを新しいプロセスで実行したため、どの数値にもプロセスの起動と最初のネットワーク接続の時間が含まれます)。`docs-librarian` コマンドは呼び出しのたびに新しいプロセスを起動するため、この起動コストを毎回支払います。`search_apple_docs` (実際の Apple へのリクエストを行います) の中央値は、選択オフでは両ルートとも約 12 秒、選択オンの `relevance` では約 15 秒 (p90 は約 25 秒) です。`search_wwdc_content` はローカルデータで動作し、その最初の呼び出しでは `relevance` は `classic` の約 1.5〜3 倍の時間がかかります (選択オフの中央値は約 8 秒、`classic` は約 5 秒)。最悪のケースはデータファイルをディスクから初めて読み込むときで、「SwiftUI」のような広い単語 1 語のクエリで最大約 45 秒かかりますが、ファイルがキャッシュされた後は同じクエリが約 8〜11 秒でした。選択オンの `relevance` では、120 秒の期限が上限です。
- **先頭結果と評価:** `relevance` ルートでは、`search_apple_docs` の選択は常に元のクエリの検索の先頭結果を (固定として表示して) 最初に残し、残りの枠を Jev が埋めます。完全な一覧は `select: false` で確認できます。`ranking: 'classic'` で選択がオンの場合、`search_apple_docs` は従来の固定なし・グループ化された出力を表示します。20 クエリの評価では、WWDC の選択により正しいセッションが上位 5 件に入ったのは 8/8 件 (選択なしでは 5/8 件) で、Apple ドキュメントでは通常の検索の先頭結果がたいてい正解だったため、`relevance` ルートでは常に残します。
- **パラメーター:** 両ツールとも `select` (`true` または `false`。デフォルトは Jev がオンであれば常にオンです。上記参照) と `maxResults` (1〜20、デフォルト 5、選択がオフのときは無視されます) を受け付けます。一覧形式のリクエスト (「すべての X」「すべての Y を列挙」) では `maxResults: 20` か `select: false` を指定してください。Jev が有効でないときの `select: true` はエラーです。
- **弱い一致と強い一致なしの通知:** 最高スコアが 0.50 未満の場合、結果に「Weak match: the best score is ... These results are related to the query, not a confident answer; try shorter identifier-level queries.」という注記が付きます。0.30 を超えるスコアの結果がない場合は、最も良い結果のみ (`relevance` ルートの `search_apple_docs` では、固定された先頭結果と Jev の最善の推測) が「No strong match」という注記付きで返されます。この注記に 0.30 のしきい値と最高スコアが示されるのは、`relevance` ルートの `search_apple_docs` だけです。正確な文言はツールとルートによって異なり、`search_apple_docs` の `classic` ルートは「no result scored above the relevance threshold」と表示し「Treat the result below as a weak guess.」で終わり、`search_wwdc_content` は両方のルートで「no video scored above the relevance threshold」と表示します。
- **`search_wwdc_content` の `limit`:** 選択がオンのとき、`limit` はリコール幅になります。一致数の順に並べた上位その本数のビデオが Jev でスコアリングされます (最大 256)。`limit` を省略すると、256 件までのすべての候補がスコアリングされます。選択がオフのときの `limit` は従来どおりです (デフォルト 20、最大 100)。スキャンで一致したビデオがスコアリングした数より多い場合、ヘッダーは「Selected N of M scored (of T matching)」と表示されます。
- **送信される内容と送信先:** 選択がオンのとき、クエリと、各候補のタイトル、概要 (Apple ドキュメントの結果のみ)、URL、トピック、さらに WWDC では最初の一致箇所の抜粋 (文字起こしまたはコード) が、選択したプロバイダーに API キーとともに送信されます。送信先は、`typesafe` では `api.typesafe.ai`、`openrouter` では `openrouter.ai`、`gateway` では `JEV_GATEWAY_URL` の URL です。選択がオフのときは何も送信されません。
- **コスト:** 有料サービスで、プロバイダーがあなたのキーに課金します。実測の目安: Apple ドキュメントの結果約 17 件で約 $0.0001、WWDC の候補約 90 件で約 $0.001、上限の 256 件で最大約 $0.003 です。Jev 選択をオンにした検索 1 回の費用は通常 1 セントを大きく下回ります。選択による遅延は `classic` ルートでは通常 2 秒未満で、プロバイダーが遅い場合やリトライする場合でも最大約 15 秒です。`relevance` ルートはそれより遅くなります (ランキングルートを参照)。
- **フェイルファスト:** 選択がオンのとき、いかなる失敗 (キーの未設定、無効なプロバイダー、リトライ後のネットワークまたはプロバイダーのエラー) も、順位付けされていない結果ではなくエラーを返します。絞り込まれていない結果が必要な場合は `select: false` を渡してください。

選択の設計は [jgrep](https://github.com/kyu1204/jgrep) (MIT) から移植したものです。

## Claude Code ドキュメント検索 (Jev が必要)

`search_claude_code_docs` は Claude Code ドキュメントを検索します。対象は、インデックス https://code.claude.com/docs/llms.txt (呼び出しのたびにライブで取得) と、llms-full.txt (約 11 MB、ディスクにキャッシュされ、呼び出しのたびに If-Modified-Since で再検証され、コールドスタート時はダウンロードされる) です。短い回答を返し、一致したセクションの全文をレポートファイルに書き出します。`get_claude_code_doc_content` はページ URL (https://code.claude.com/docs/en/....md) または sectionId で指定した 1 セクションを読み取ります。`get_claude_code_changelog` はライブの変更履歴を読み取り、指定したバージョンのブロックだけ (`latest` N、`version` 1 つ、または `fromVersion`/`toVersion` の範囲) を返します。`get_claude_code_doc_content` で変更履歴ページを読むこと (ページ全体も sectionId 指定も) は拒否されます。
`search_claude_code_changelog` は Jev による 1 回のスコアリングで変更履歴を意味検索し、最も一致するバージョンを返します (既定は最新 50 バージョン。`allVersions: true` または `fromVersion`/`toVersion` の範囲で広げられ、`maxResults` はバージョン数を数えます)。2026-10-27 の実測で、既定の検索は約 0.6 セント、全バージョンでは約 1.3〜1.5 セントです。`source: "extended"` (非公式の Piebald-AI 変更履歴、CC BY 4.0) では 6 KB の項目単位ウィンドウで検索します。既定の範囲は最新 50 バージョンで、候補プールが上限 (1,024 ウィンドウ、4 MiB) を超える場合はそれより少なくなり、応答ヘッダーに検索したバージョンが示されます。`badges` (`documented`、`wrong-version`、`undocumented`) は該当する項目だけを残し、`source: "extended"` では `tags`、`categories`、`fromDate`/`toDate`、`page` は拒否されます。2026-11-28 の実測 (Jev 報告) で、既定の extended 検索は約 3 セント、上限時は推定で最大約 4 セント (未計測) です。一覧に出る各バージョンにはそのまま使える `get_claude_code_changelog` の呼び出しが付き、その `page` は応答ヘッダーに示された README のリビジョン (ETag) に対して有効です。`search_claude_code_docs` と同様に Jev が必要です。

- `maxPages` (1〜10、デフォルト 3) は、見出しでスコアリングする Jev のページ選別が残すページ数です。ドキュメント全体から BM25 で上位 20 セクションが、これとは別に追加されます。その後、Jev が 1 回、これらすべてのセクションのウィンドウをスコアリングします。`maxResults` (1〜20、デフォルト 5) は一覧に出すセクション数です。範囲外の値はエラーになります。クエリは JSON エンコード後 2,000 文字までです。
- 短い回答には、クエリ行、`Best match: strong | weak | none (best score X)`、`Report: <absolute path>`、一覧の各セクションの 1 行 (`page > heading path | sectionId | score | report lines A-B (best window C-D)`)、変更履歴に一致した場合の変更履歴ポインタ行、セクション #1 の最高スコアのウィンドウ (原文のまま、部分表示と明記)、Jev 使用量の行が含まれます。`strong` は最高スコアが 0.5 以上であることを意味します。`weak` (0.3 以上) と `none` は判断できない帯域です。結論を出す前に、指されたレポートの行を読んでください。この帯域は、ドキュメントがそのトピックを扱っていないという判定ではありません。
- レポートファイルは Markdown です。報告したすべてのセクションの全文を、コードブロックを保ったまま、省略せずに、ページごとにまとめて収めます。対象は、スコアが 0.3 以上のすべてのセクションです (最低でも最高スコアの 1 つ、最大で `maxResults` の 4 倍)。フォルダーは次のうち最初に該当するものです: 呼び出しの任意引数 `reportsDir` (絶対パスのフォルダー、その 1 回の検索のみ)、`DOCS_LIBRARIAN_REPORTS_DIR` (絶対パスが必須)、`$CLAUDE_PROJECT_DIR/reports_dev/cc-docs-search/`、`~/.cache/docs-librarian-cache/reports/cc-docs-search/`。ファイル名は `<YYYYMMDD_HHMMSS+HHMM>-<query-slug>.md` で、重複する場合は `-2`、`-3` が付きます。2 つのデフォルトフォルダーのレポートは 1 時間後、次の `docs-librarian` コマンドで完全に削除されます (`DOCS_LIBRARIAN_CACHE_MAX_AGE_S`)。残すには `reportsDir` を指定します。`$CLAUDE_PROJECT_DIR` は起動時に読み取られます。Claude Code の外ではこの変数は設定されないため、`~/.cache/docs-librarian-cache` 配下のフォルダーが使われます。コマンドがプロジェクトのデフォルトフォルダーに初めて書き込むとき、`*` だけを含む `.gitignore` をそこに置くため、どのリポジトリでもレポートは追跡されません。以前そこにコミットされたレポートには `git rm --cached` が必要です。
- 検索ごとにレポートが 1 つ書き込まれ、`docs-librarian` コマンドは 2 つのデフォルトフォルダーについて、それぞれ最新 50 件のレポートファイルだけを保持します (`CC_DOCS_REPORTS_KEEP`)。書き込みのたびに、上記のレポート名に一致する古いファイルを削除し、それ以外のファイルには一切触れません。`reportsDir` または `DOCS_LIBRARIAN_REPORTS_DIR` で選んだフォルダーは削除対象になりません。検索のたびにファイルを書き込むため、`search_claude_code_docs` は読み取り専用のツールではありません。
- まず `Best match` 行とセクション #1 のウィンドウを読み、次に一覧のレポート行範囲を読んでください (またはレポートを grep してください)。レポートにないセクションに限り、`get_claude_code_doc_content` を呼びます。
- この検索には Jev が必要です。`OPENROUTER_API_KEY` または `TYPESAFE_API_KEY` (または `DOCS_LIBRARIAN_JEV_PROVIDER` とそのキー) が設定されていれば Jev はデフォルトで有効です (上の Jev セクション参照)。`DOCS_LIBRARIAN_JEV_RERANK=0` を設定した場合、またはキーがない場合、検索はリクエストの前に直ちに失敗します。Jev なしのフォールバックはありません。エラーにもそのことが書かれ、対処として、プロバイダーキーの設定、または Apple ドキュメントについては Jev なしで動作する `search_apple_docs` と `select: false` が示されます。
- 2026-11-29 の実測 (4 件のライブクエリ、Jev 報告): 1 回の検索あたり 0.84〜1.34 セント、1 回の呼び出しあたり 4.3〜6.6 秒です。初期の 2 回の実行は 22 秒かかりましたが、原因は測定していません。
- 取得の失敗 (古いキャッシュは使われません)、Jev の失敗、レポートの書き込みの失敗、または 120 秒の期限切れのいずれでも、呼び出し全体が失敗します。部分的な結果も、順位付けなしのフォールバックもありません。
- 詳しい使い方は `dla-cc-docs-search` スキルを参照してください。補助スキル `dla-cc-changelog` は変更履歴を読み取ります ([スキル](#スキル)を参照)。

## 開発

このセクションはメンテナー向けです。プラグインのユーザーには不要です。必要なもの: Node.js 22 以降と pnpm (バージョンは `package.json` の `packageManager` で固定されています)。

```bash
pnpm install --frozen-lockfile   # 開発用の依存関係をインストール
pnpm build                       # servers/apple-docs/ を再生成
pnpm typecheck                   # tsc --noEmit
pnpm lint                        # eslint src
pnpm test                        # Jest テストスイート
```

- **ビルド結果はコミットされます。** `servers/apple-docs/` は `docs-librarian` コマンドが実行するファイルで、`src/` のモジュールごとに 1 つの JavaScript ファイルがあります。ユーザーのマシンで依存関係のインストールは不要です。`src/` を変更したら `pnpm build` を実行して結果をコミットしてください。コミット済みのファイルが新規ビルドと異なると、鮮度テスト (`tests/bundle-freshness.test.ts`) が失敗します。
- **npm / bun のロックファイルは置かないでください。** `package.json` の隣に `package-lock.json`、`npm-shrinkwrap.json`、`bun.lock`、`bun.lockb` があると、Claude Code はプラグインルートで `npm ci` を実行し、すべての開発用依存関係をユーザーのマシンにインストールしてしまいます。このリポジトリは pnpm を使用しており、Claude Code はそのロックファイルを無視します。ガードテスト (`tests/plugin-lockfile-guard.test.ts`) は、これらのファイルが現れると失敗します。
- **実行時の依存関係はありません。** 配布されるファイルが読み込めるのは、互いのファイルと Node の組み込みモジュールだけです。それ以外があると `pnpm build` は停止します。`package.json` の依存関係は開発専用です。
- **リリース。** リリースは CPV 標準パイプラインで行います: `uv run python scripts/publish.py` (lint、検証、テスト、`plugin.json`・`package.json`・`pyproject.toml` のバージョン更新、changelog、タグ、プッシュ、GitHub リリース)。npm には何も公開しません。

## コントリビューション

コントリビューション歓迎！始め方：

1. リポジトリを **Fork**
2. 機能ブランチを **作成**: `git checkout -b feature/amazing-feature`
3. Conventional Commits 形式で変更を **コミット** (CI の commitlint が検査します): `git commit -m "feat: add amazing feature"`
4. ブランチに **プッシュ**: `git push origin feature/amazing-feature`
5. Pull Request を **開く**

## ライセンス

MIT ライセンス - 詳細は [LICENSE](LICENSE) をご覧ください。オリジナルの著作権は kimsungwhee 氏、追加部分の著作権は Emasoft に帰属します。

## 免責事項

このプロジェクトは Apple Inc. と提携または承認されていません。教育および開発目的で公開されている Apple 開発者ドキュメント API を使用しています。

---

[問題を報告](https://github.com/Emasoft/docs-librarian-agent/issues) • [機能リクエスト](https://github.com/Emasoft/docs-librarian-agent/issues/new) • [ソース](https://github.com/Emasoft/docs-librarian-agent)
