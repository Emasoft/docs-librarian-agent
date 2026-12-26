# Docs Librarian Agent

<!--BADGES-START-->
[![Version](https://img.shields.io/badge/version-7.0.0-blue)](https://github.com/Emasoft/docs-librarian-agent/releases)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)
<!--BADGES-END-->

Claude Code용 Apple 개발자 문서: iOS, macOS, watchOS, tvOS, visionOS 문서, 프레임워크, API, SwiftUI, UIKit 및 WWDC 비디오를 검색하고, Swift/Objective-C 코드 예제, API 레퍼런스 및 기술 가이드를 Claude Code 세션에서 바로 확인할 수 있습니다. 플러그인에 명령줄 도구 `docs-librarian`이 포함되어 있으므로 플러그인만 설치하면 됩니다.

이 플러그인은 14개의 스킬(`/docs-librarian-agent:dla-<name>`)도 제공합니다. Apple 문서 검색, 플랫폼별 Apple SDK 릴리스 노트, Claude Code 문서 검색 및 변경 내역, 그리고 `/dla-ask-the-librarian`입니다([스킬](#스킬) 및 [사서 에이전트](#사서-에이전트) 참조).

이 플러그인(`docs-librarian-agent`)은 kimsungwhee의 [kimsungwhee/apple-docs-mcp](https://github.com/kimsungwhee/apple-docs-mcp)(MIT 라이선스)를 기반으로 합니다. 독립된 포크이며 Claude Code 플러그인으로 다시 패키징되었습니다. npm에는 게시되지 않습니다.

[English](README.md) | [日本語](README.ja.md) | **한국어** | [简体中文](README.zh-CN.md)

**목차**

- [빠른 시작](#빠른-시작)
  - [요구 사항](#요구-사항)
  - [Claude Code 세션에서](#claude-code-세션에서)
  - [터미널에서](#터미널에서)
  - [업데이트 및 제거](#업데이트-및-제거)
  - [5.x에서 업그레이드](#5x에서-업그레이드)
  - [문제 해결](#문제-해결)
- [기능](#기능)
- [사용 예제](#사용-예제)
  - [검색 및 문서 액세스](#검색-및-문서-액세스)
  - [Apple Design 및 HIG](#apple-design-및-hig)
  - [프레임워크, API 및 플랫폼](#프레임워크-api-및-플랫폼)
  - [업데이트, 개요 및 샘플 코드](#업데이트-개요-및-샘플-코드)
  - [WWDC 비디오](#wwdc-비디오)
  - [고급 사용법](#고급-사용법)
- [스킬](#스킬)
  - [릴리스 노트 스킬](#릴리스-노트-스킬)
  - [사서 에이전트](#사서-에이전트)
- [도구](#도구)
- [기술 아키텍처](#기술-아키텍처)
  - [성능 기능](#성능-기능)
  - [캐싱 전략](#캐싱-전략)
- [WWDC 데이터](#wwdc-데이터)
- [설정](#설정)
  - [Jev 시맨틱 선택 (키가 설정되어 있으면 기본 켜짐, 유료)](#jev-시맨틱-선택-키가-설정되어-있으면-기본-켜짐-유료)
- [Claude Code 문서 검색 (Jev 필요)](#claude-code-문서-검색-jev-필요)
- [개발](#개발)
- [기여](#기여)
- [라이선스](#라이선스)
- [면책조항](#면책조항)

## 빠른 시작

### 요구 사항

- [Claude Code](https://code.claude.com/docs/en/overview)
- `PATH`에 있는 `node`(Node.js 22 이상). 포함된 `docs-librarian` 명령은 `node`로 실행되며, Claude Code의 네이티브 설치 프로그램은 Node.js를 포함하지 않습니다. `node --version`으로 확인하세요.
- WWDC 데이터를 위한 약 11 MB의 디스크 공간. WWDC 도구를 처음 사용할 때 한 번만 다운로드됩니다([WWDC 데이터](#wwdc-데이터) 참조).

### Claude Code 세션에서

```text
/plugin marketplace add Emasoft/emasoft-plugins
/plugin install docs-librarian-agent@emasoft-plugins
```

### 터미널에서

```bash
claude plugin marketplace add Emasoft/emasoft-plugins
claude plugin install docs-librarian-agent@emasoft-plugins --scope user
```

Claude Code를 재시작하거나 `/reload-plugins`를 실행하여 플러그인을 활성화한 다음, Claude에게 `docs-librarian list` 실행을 요청하세요. 플러그인의 모든 도구가 표시됩니다.

### 업데이트 및 제거

```bash
claude plugin update docs-librarian-agent@emasoft-plugins
claude plugin uninstall docs-librarian-agent
```

**이전 플러그인 이름에서 업그레이드.** 플러그인 이름이 `docs-librarian-agent`로 바뀌었습니다(저장소 https://github.com/Emasoft/docs-librarian-agent). 스킬은 이제 `dla-`로 시작하고 도구는 `docs-librarian` 명령으로 실행합니다([도구](#도구) 참조). 새 이름으로 플러그인을 설치한 다음(위 참조) 이전 플러그인을 제거하세요(`claude plugin list`에 그 이름이 표시됩니다). WWDC 데이터는 새 캐시 폴더에 한 번 더 다운로드됩니다([5.x에서 업그레이드](#5x에서-업그레이드) 참조).

### 6.x에서 업그레이드

- **MCP 서버가 없어졌습니다.** 같은 도구와 매개변수를 가진 `docs-librarian` 명령으로 대체되었습니다. `mcp__plugin_docs-librarian-agent_apple-docs__search_apple_docs`는 이제 `docs-librarian search_apple_docs --query "..."`입니다. 권한 규칙과 에이전트의 `tools:` 목록에서 이전 도구 이름을 제거하세요. 확인 없이 실행하려면 `Bash(docs-librarian:*)`를 허용하세요.
- **셸이 필요합니다.** 명령을 실행할 수 없는 호스트에서는 이 플러그인을 사용할 수 없습니다.
- **다운로드한 데이터는 1시간 후에 삭제됩니다**(WWDC 데이터 포함). `DOCS_LIBRARIAN_CACHE_MAX_AGE_S`로 시간을 바꿀 수 있습니다.

### 5.x에서 업그레이드

플러그인 이름은 이제 `docs-librarian-agent`입니다. `docs-librarian-agent@emasoft-plugins`로 설치하세요.

**캐시.** 업그레이드 후 첫 번째 도구 호출에서 `docs-librarian` 명령은 이전 버전의 캐시 폴더를 한 번 삭제합니다. `~/Library/Caches/apple-docs-mcp`, `~/.cache/apple-docs-mcp`, `$XDG_CACHE_HOME/apple-docs-mcp`, 시스템 임시 폴더의 `apple-docs-mcp`와 `apple-docs-mcp-design-*`, 그리고 이전 플러그인의 데이터 폴더에 있는 `wwdc-data` 폴더입니다. 이것들은 캐시이므로 내용은 새 폴더 `~/.cache/docs-librarian-cache`에 다시 다운로드됩니다([캐싱 전략](#캐싱-전략) 참조). 폴더를 삭제하지 못하면 다음 시작 때 다시 시도합니다.

**환경 변수.** 다음 변수의 이름이 바뀌었습니다. 이전 이름은 더 이상 읽지 않습니다. `APPLE_DOCS_MCP_CACHE_DIR`은 제거되었습니다. `DOCS_LIBRARIAN_CACHE_DIR`을 사용하세요.

| 이전 이름 | 새 이름 |
|-----------|---------|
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
| `APPLE_DOCS_MCP_CACHE_DIR` | `DOCS_LIBRARIAN_CACHE_DIR`(제거됨, 위 참조) |

### 문제 해결

- **`docs-librarian`이 시작되지 않나요?** 이 명령은 `node`로 실행됩니다. GUI 앱은 셸의 `PATH`를 상속하지 않을 수 있습니다. 터미널에서 `which node`를 실행하고, 해당 디렉터리가 Claude Code를 시작하는 프로세스의 `PATH`에 포함되어 있는지 확인하세요. 플러그인에는 Node.js 22 이상이 필요합니다.
- **`search_apple_docs`가 아무것도 반환하지 않거나 오류가 나나요?** developer.apple.com의 검색 페이지가 내부적으로 사용하는 비공개 Apple 검색 백엔드(`devintserv.msc.sbz.apple.com`)에 의존합니다. Apple이 응답 형식을 변경하면 이 플러그인이 따라잡을 때까지 `search_apple_docs`가 동작하지 않을 수 있습니다. `get_apple_doc_content`, `search_framework_symbols` 및 WWDC 도구는 이 엔드포인트에 의존하지 않으므로 계속 동작합니다.
- **`search_apple_docs`가 느린가요?** Apple이 전체 결과를 스트리밍으로 보내므로 검색에는 보통 5~25초(중앙값 약 10초)가 걸립니다.

## 기능

- **스마트 검색**: SwiftUI, UIKit, Foundation, CoreData, ARKit 등 Apple 개발자 문서 지능형 검색
- **완전한 문서 액세스**: Swift, Objective-C 및 프레임워크 문서를 위한 Apple JSON API 완전 액세스
- **Apple Design 및 HIG 액세스**: Human Interface Guidelines JSON, Apple Design 페이지 및 Design Resources 카탈로그 항목 읽기
- **디자인 리소스 미리보기**: Apple 제공 HIG 이미지와 리소스 썸네일을 반환하며, `docs-librarian`이 각 이미지를 파일로 저장하고 경로를 표시
- **다운로드 가능한 디자인 리소스**: Apple에서 직접 호스팅하는 템플릿, 폰트, 도구, 아카이브를 로컬 캐시에 다운로드하며, `docs-librarian`이 캐시된 각 파일의 경로를 표시
- **프레임워크 인덱스**: iOS, macOS, watchOS, tvOS, visionOS 프레임워크의 계층적 API 구조 탐색
- **기술 카탈로그**: SwiftUI, UIKit, Metal, Core ML, Vision, ARKit을 포함한 Apple 기술 탐색
- **문서 업데이트**: WWDC 2025/2026 발표, iOS 27, macOS 27 및 최신 SDK 릴리스 추적
- **기술 개요**: Swift, SwiftUI, UIKit 및 모든 Apple 개발 플랫폼의 포괄적인 가이드
- **샘플 코드 라이브러리**: iOS, macOS 및 크로스 플랫폼 개발을 위한 Swift 및 Objective-C 코드 예제
- **WWDC 비디오 라이브러리**: WWDC 2014-2026 세션 검색, 트랜스크립트, Swift/SwiftUI 코드 예제 및 리소스 포함 (데이터는 처음 사용할 때 한 번만 다운로드됩니다)
- **관련 API 발견**: SwiftUI 뷰, UIKit 컨트롤러 및 프레임워크별 API 관계 찾기
- **플랫폼 호환성**: iOS 13+, macOS 10.15+, watchOS 6+, tvOS 13+, visionOS 호환성 분석
- **고성능**: Xcode, Swift Playgrounds 및 AI 기반 개발 환경에 최적화
- **스마트 UserAgent 풀**: 자동 장애 복구 및 성능 모니터링을 갖춘 Safari-on-macOS User-Agent 문자열(풀에 25개) 로테이션
- **멀티플랫폼**: 완전한 iOS, iPadOS, macOS, watchOS, tvOS, visionOS 문서 지원
- **베타 및 상태 추적**: 베타 및 신규 출시 API, 사용 중단된 UIKit 메서드, 새로운 SwiftUI 기능 추적

## 사용 예제

자연어로 Claude에게 요청하면 알맞은 도구가 선택됩니다. 예:

### 검색 및 문서 액세스

```text
"SwiftUI 애니메이션 검색"
"withAnimation API 문서 찾기"
"Swift async/await 패턴 찾아보기"
"UITableView 델리게이트 메서드 보여줘"
"Core Data NSPersistentContainer 예제 검색"
"AVFoundation 비디오 재생 API 찾기"
"SwiftUI 프레임워크의 상세 정보 가져오기"
"관련 API와 함께 withAnimation API 보여줘"
"SwiftData의 플랫폼 호환성 가져오기"
"유사한 API와 함께 UIViewController 문서 열기"
"NSManagedObjectContext 문서 보여줘"
"URLSession async/await 메서드 가져오기"
```

### Apple Design 및 HIG

```text
"레이아웃에 대한 Apple Design 문서 검색"
"색상에 대한 HIG 페이지 읽기"
"iOS 템플릿용 Apple Design Resources 나열"
"이 resourceId로 Apple Design 리소스 다운로드"
"레이아웃 HIG 페이지의 Apple Design 예제 보여줘"
```

### 프레임워크, API 및 플랫폼

```text
"SwiftUI 프레임워크 API 인덱스 보여줘"
"이름이 UIView*와 일치하는 UIKit 클래스 나열"
"ARKit 프레임워크 구조 탐색"
"WeatherKit API 계층 구조 가져오기"
"Core ML 모델 로딩 API 탐색"
"Vision 프레임워크 이미지 분석 API 보여줘"
"UIViewController와 관련된 API 찾기"
"withAnimation과 유사한 API 보여줘"
"SwiftData 문서의 모든 참조 가져오기"
"Core Data NSManagedObject의 대안 찾기"
"iOS 최신 버전의 모든 베타 프레임워크 나열"
"그래픽 & 게임 기술 보여줘"
"어떤 머신러닝 프레임워크가 사용 가능한가?"
"Vision 프레임워크의 플랫폼 호환성 분석"
```

### 업데이트, 개요 및 샘플 코드

```text
"최신 WWDC 업데이트 보여줘"
"SwiftUI의 새로운 기능은?"
"iOS 기술 업데이트 가져오기"
"Xcode 릴리스 노트 보여줘"
"최신 업데이트에서 베타 기능 찾기"
"앱 디자인과 UI의 기술 개요 보여줘"
"게임 개발을 위한 포괄적인 가이드 가져오기"
"AI 및 머신러닝 개요 탐색"
"iOS 전용 기술 가이드 보여줘"
"데이터 관리 기술 개요 가져오기"
"SwiftUI 샘플 코드 프로젝트 보여줘"
"머신러닝 샘플 코드 찾기"
"UIKit 예제 프로젝트 가져오기"
"추천 WWDC 샘플 코드 보여줘"
"Core Data 샘플 구현 찾기"
"베타 샘플 코드 프로젝트만 보여줘"
```

### WWDC 비디오

```text
"SwiftUI에 대한 WWDC 비디오 검색"
"머신러닝 WWDC 세션 찾기"
"WWDC 2026 비디오 보여줘"
"async/await WWDC 강연 검색"
"Swift 동시성에 대한 WWDC 비디오 찾기"
"접근성 주제의 WWDC 세션 보여줘"
"WWDC 세션 10176의 상세 정보 가져와"
"WWDC23 SwiftData 세션의 대본 보여줘"
"WWDC 비디오 10019의 코드 예제 가져오기"
"Vision Pro WWDC 세션의 리소스 보여줘"
"Meet async/await in Swift 세션의 대본 가져와"
"모든 WWDC 주제 나열"
"Swift 주제의 WWDC 비디오 보여줘"
"개발자 도구에 대한 WWDC 비디오 가져오기"
"2023년 WWDC 비디오 나열"
"모든 SwiftUI 및 UI 프레임워크 세션 보여줘"
"머신러닝 WWDC 콘텐츠 가져오기"
```

### 고급 사용법

```text
"플랫폼 분석과 함께 @State의 관련 API 찾기"
"SwiftUI 문서의 모든 참조 해결"
"Vision 프레임워크의 플랫폼 호환성 분석 가져오기"
"심층 검색으로 UIViewController와 유사한 API 찾기"
```

## 스킬

이 플러그인은 14개의 스킬을 제공합니다: 문서 스킬 13개와 `dla-ask-the-librarian`. `/docs-librarian-agent:dla-<name>` 형식으로 호출합니다(`dla`는 Docs Librarian Agent의 약자). `dla-the-skills-menu`(에이전트가 스킬을 고르기 위해 불러오는 카탈로그)와 `dla-ask-the-librarian`(질문을 사서 에이전트에게 넘김, [사서 에이전트](#사서-에이전트) 참조)을 제외한 모든 스킬은 포함된 `docs-librarian` 명령을 통해 문서를 실시간으로 읽고, 기억에 의존해 답하는 대신 근거로 삼은 페이지를 인용합니다.

| 스킬 | 호출 | 기능 |
|------|------|------|
| `dla-apple-docs-search` | `/docs-librarian-agent:dla-apple-docs-search` | 공식 Apple 문서를 조회합니다: Swift, SwiftUI, UIKit, AppKit 및 Objective-C API, 사용 가능 여부와 사용 중단, Human Interface Guidelines, 디자인 리소스, 샘플 코드, 기술 개요, WWDC 세션 |
| `dla-apple-ios-sdk-changelog` | `/docs-librarian-agent:dla-apple-ios-sdk-changelog` | iOS SDK 릴리스 노트(13.1부터는 버전마다 공유 "iOS & iPadOS" 페이지 하나) |
| `dla-apple-ipados-sdk-changelog` | `/docs-librarian-agent:dla-apple-ipados-sdk-changelog` | iPadOS SDK 릴리스 노트(공유 "iOS & iPadOS" 페이지의 별칭이며, iPadOS 16은 자체 페이지가 있음) |
| `dla-apple-macos-sdk-changelog` | `/docs-librarian-agent:dla-apple-macos-sdk-changelog` | macOS SDK 릴리스 노트(AppKit 및 Foundation 주제 페이지는 제외하고 헤더에 개수를 표시) |
| `dla-apple-safari-sdk-changelog` | `/docs-librarian-agent:dla-apple-safari-sdk-changelog` | Safari 릴리스 노트(Safari Technology Preview는 다루지 않음) |
| `dla-apple-swift-sdk-changelog` | `/docs-librarian-agent:dla-apple-swift-sdk-changelog` | Xcode 릴리스 노트에서 읽은 Swift 툴체인 노트. 인수는 Xcode 버전이며 Swift 버전이 아님 |
| `dla-apple-tvos-sdk-changelog` | `/docs-librarian-agent:dla-apple-tvos-sdk-changelog` | tvOS SDK 릴리스 노트 |
| `dla-apple-visionos-sdk-changelog` | `/docs-librarian-agent:dla-apple-visionos-sdk-changelog` | visionOS SDK 릴리스 노트(첫 페이지는 visionOS 1.0이며, Apple은 visionOS 패치 페이지를 게시하지 않음) |
| `dla-apple-watchos-sdk-changelog` | `/docs-librarian-agent:dla-apple-watchos-sdk-changelog` | watchOS SDK 릴리스 노트 |
| `dla-apple-xcode-sdk-changelog` | `/docs-librarian-agent:dla-apple-xcode-sdk-changelog` | Swift 툴체인 섹션을 포함한 Xcode 릴리스 노트 |
| `dla-ask-the-librarian` | `/docs-librarian-agent:dla-ask-the-librarian` | 사서 에이전트에게 질문 하나를 보내고(`/dla-ask-the-librarian <question>`) 출처 URL이 붙은 답변만 받습니다([사서 에이전트](#사서-에이전트) 참조) |
| `dla-cc-changelog` | `/docs-librarian-agent:dla-cc-changelog` | 한 버전, 구간 또는 최신 버전의 Claude Code 변경 내역 |
| `dla-cc-docs-search` | `/docs-librarian-agent:dla-cc-docs-search` | 기억에 의존해 답하는 대신 공식 Claude Code 문서(code.claude.com/docs)를 조회합니다 |
| `dla-the-skills-menu` | 사용자가 호출할 수 없음 | 이 플러그인의 스킬 카탈로그. 에이전트가 `Skill()`로 불러와 실행 시점에 하위 스킬을 고릅니다 |

### 릴리스 노트 스킬

아홉 개의 Apple SDK 변경 내역 스킬(`dla-apple-*-sdk-changelog`)은 각각 버전(`18`, `18.4`), 구간(`17-18`), `latest N` 또는 최신 버전을 뜻하는 빈 값을 받아 단일 도구 `get_apple_sdk_changelog`로 릴리스 노트를 읽습니다. 결정적인 읽기이며 Jev도, 비용도 없습니다. 버전은 해당 플랫폼에 존재해야 합니다(예: watchOS에는 18이 없습니다). Swift 스킬은 `26` 같은 Xcode 버전을 받아 Xcode 릴리스 노트에서 Swift 툴체인 항목을 읽습니다.

`/docs-librarian-agent:dla-cc-changelog <semver version or interval, empty = most recent>`은 `get_claude_code_changelog`로 한 버전(`2.1.300`), 구간(`2.1.300-2.1.310`) 또는 최신 버전의 Claude Code 변경 내역을 읽습니다.

### 사서 에이전트

이 플러그인은 조사용 에이전트 `docs-librarian-main-agent`(사서, Haiku에서 실행)도 제공합니다. Apple 개발자 문서(API, Human Interface Guidelines, WWDC 세션, SDK 및 Xcode 릴리스 노트) 또는 Claude Code(기능, 설정, 훅, 플러그인, 변경 내역)에 관한 질문 하나에만 답합니다. 자체 컨텍스트에서 검색을 실행하고 페이지를 읽은 뒤, 각 사실의 출처 URL(Claude Code는 섹션 경로 포함)을 붙인 답변만 반환하거나, 시도한 질의와 함께 "Not found in the documentation"을 반환합니다. 원본 검색 결과는 호출자에게 전달되지 않으므로, 다른 에이전트가 이 에이전트를 실행해 자신의 컨텍스트를 아낄 수 있습니다. `docs-librarian-agent:docs-librarian-main-agent`라는 이름으로 호출하며, 정의는 `agents/docs-librarian-main-agent.md`에 있습니다.

직접 질문하려면 `/dla-ask-the-librarian <question>`을 실행하세요(전체 형식은 `/docs-librarian-agent:dla-ask-the-librarian`). 질문이 비어 있으면 사용법 줄만 출력합니다.

## 도구

도구는 `docs-librarian` 명령으로 실행합니다. 검색하려면 Apple 개발자 문서는 `docs-librarian apple "NavigationStack"`, Claude Code 문서는 `docs-librarian claude "hooks"`를 사용합니다. 그 밖의 작업은 `docs-librarian list`, `docs-librarian help <tool>`을 실행한 뒤 `docs-librarian <tool> --flag value`를 실행합니다. 플러그인의 `bin/docs-librarian`은 Claude Code의 Bash 도구에서 PATH에 있으며 Node 22 이상이 필요합니다. 이 명령을 직접 입력할 필요는 없습니다. 필요한 내용을 설명하면 Claude가 도구를 실행합니다.

**시작할 때의 안내.** 플러그인의 훅이 모든 세션과 서브에이전트에 짧은 안내(약 100토큰)를 추가합니다. 어떤 명령이 Claude Code 문서를 검색하고 어떤 명령이 Apple 문서를 검색하는지 알려 줍니다. 이 안내가 없으면 에이전트가 웹을 검색하거나 Claude Code 기능을 Apple 문서에서 찾는 일이 많았습니다. `DOCS_LIBRARIAN_ROUTING_NOTE=0`으로 끌 수 있습니다.

| 도구 | 설명 | 주요 기능 |
|------|------|----------|
| `search_apple_docs` | Apple 개발자 문서 검색 | 공식 검색 API, 특정 API/클래스/메서드 검색 |
| `get_apple_doc_content` | 상세한 문서 내용 가져오기 | JSON API 액세스, 선택적 향상 분석 (관련/유사 API, 플랫폼 호환성) |
| `search_apple_design_docs` | Apple Design 및 HIG 콘텐츠 검색 | HIG JSON 참조, Design 페이지, Design Resources 카탈로그 |
| `get_apple_design_content` | Apple Design 및 HIG 페이지 읽기 | HIG JSON 렌더링, `/design/` 페이지용 HTML 폴백 |
| `list_apple_design_resources` | Apple Design Resources 나열 | 안정적인 리소스 ID, 카테고리/플랫폼/포맷 필터, 미리보기 및 링크 |
| `download_apple_design_resource` | Apple Design 리소스 직접 다운로드 | 로컬 캐시, `docs-librarian`이 각 리소스 링크와, 캐시된 경우 그 파일의 경로를 표시 |
| `get_apple_design_examples` | Apple Design 시각 예제 반환 | 이미지를 파일로 저장하고 `docs-librarian`이 각 경로를 표시 |
| `list_technologies` | 모든 Apple 기술 탐색 | 카테고리 필터링, 언어 지원, 베타 상태 |
| `search_framework_symbols` | 특정 프레임워크 내 심볼 검색 | 클래스, 구조체, 프로토콜, 와일드카드 패턴, 타입 필터링 |
| `get_related_apis` | 관련 API 찾기 | 상속, 준수, "참고" 관계 |
| `resolve_references_batch` | API 참조 일괄 해결 | 문서에서 모든 참조 추출 및 해결 |
| `get_platform_compatibility` | 플랫폼 호환성 분석 | 버전 지원, 베타 상태, 사용 중단 정보 |
| `find_similar_apis` | 유사한 API 발견 | Apple 공식 권장사항, 주제 그룹화 |
| `get_documentation_updates` | Apple 문서 업데이트 추적 | WWDC 발표, 기술 업데이트, 릴리스 노트 |
| `get_technology_overviews` | 기술 개요 및 가이드 가져오기 | 포괄적인 가이드, 계층적 탐색, 플랫폼 필터링 |
| `get_sample_code` | Apple 샘플 코드 프로젝트 탐색 | 프레임워크 필터링 (제한 있음), 키워드 검색, 베타 상태 |
| `list_wwdc_videos` | WWDC 비디오 세션 탐색 | 오프라인 대본과 코드, 주제/연도 필터링 |
| `search_wwdc_content` | WWDC 대본과 코드 전문 검색 | 특정 논의, API 언급, 구현 예제 |
| `get_wwdc_video` | WWDC 세션 전체 가져오기 | 전체 대본, 코드 예제, 리소스 |
| `get_wwdc_code_examples` | WWDC 세션의 코드 예제 탐색 | 세션 맥락이 포함된 구현 패턴 |
| `browse_wwdc_topics` | WWDC 주제 카테고리를 ID와 함께 나열 | `list_wwdc_videos` 필터에 쓰는 주제 ID |
| `find_related_wwdc_videos` | 비디오와 관련된 세션 찾기 | 선수 세션, 후속 세션, 유사한 강연 |
| `list_wwdc_years` | 사용 가능한 모든 WWDC 연도 나열 | 비디오 개수 및 통계와 함께 연도 정보 |
| `search_claude_code_docs` | Claude Code 문서 검색 | code.claude.com/docs 라이브 인덱스와 llms-full.txt, 짧은 답변과 섹션 전체 본문이 담긴 보고서 파일 반환(선택 인수 `reportsDir`: 그 한 번의 검색 보고서를 둘 절대 경로 폴더. 검색마다 보고서가 하나씩 기록되고 두 기본 폴더에서는 최근 50개가 유지되므로 읽기 전용이 아님), Jev 필요 |
| `get_claude_code_doc_content` | Claude Code 문서 페이지 또는 섹션 읽기 | 페이지 URL 또는 sectionId로 지정한 섹션 하나 |
| `get_claude_code_changelog` | Claude Code 변경 이력에서 지정한 버전만 읽기 | `latest`, `version`(X.Y.Z), `fromVersion`/`toVersion`(X.Y.Z 또는 X.Y, X.Y는 모든 X.Y.z 포함) 중 정확히 하나, 선택적으로 `fromDate`/`toDate`(YYYY-MM-DD, 양 끝 포함, 단독으로도 충분하며 어느 한 모드를 좁히는 데에도 사용 가능), 선택적으로 `tags`(VSCode 같은 괄호 태그, 단어 전체 일치, 대소문자 무시)와 `categories`(Added, Changed, Improved, Fixed; Fixed는 "N bug fixes", Improved는 "N improvements"도 포함)로 해당 버전의 일치하는 항목만 남김, 선택 `source`(기본 `official`, 또는 `extended`: 비공식 Piebald-AI 변경 이력, CC BY 4.0, `badges` `documented`/`wrong-version`/`undocumented` 및 답이 여러 페이지일 때 1부터 시작하는 `page` 사용 가능), 해당 버전 블록만 반환, Jev 불필요 |
| `search_claude_code_changelog` | Claude Code 변경 이력을 의미 기반으로 검색하여 가장 잘 맞는 버전 반환 | `query`, 선택적으로 `latest`, `version`, `fromVersion`/`toVersion` 또는 `allVersions`(기본값은 최신 50개 버전), 선택적으로 `fromDate`/`toDate`(YYYY-MM-DD, 양 끝 포함, 날짜 경계를 주면 기본 최신 50개 대신 적용되며 어느 한 모드를 좁힘), 선택적으로 `tags`/`categories`(위와 동일, 범위 지정 후 적용되며 Jev는 남은 항목만 평가), 선택 `source`(기본 `official`, 또는 `extended`: 비공식 Piebald-AI 변경 이력, CC BY 4.0, 항목 단위 윈도우로 검색, extended의 기본 범위는 최신 50개 버전이며 후보 풀이 상한을 넘으면 그보다 적고, extended에서는 `tags`, `categories`, `fromDate`/`toDate`, `page`가 거부됨, 기본 extended 검색은 약 3센트, 상한에서는 추정 최대 약 4센트(미측정), Jev 보고, 2026-11-28)와 해당 항목만 남기는 `badges` `documented`/`wrong-version`/`undocumented`, 목록에 나오는 각 버전에는 `get_claude_code_changelog` 바로 쓸 수 있는 호출이 붙음, `maxResults`는 버전 수(1~20, 기본 5), Jev 필요 |

## 기술 아키텍처

```text
docs-librarian-agent/
├── .claude-plugin/plugin.json        # Claude Code 플러그인 매니페스트
├── bin/docs-librarian                # 명령줄 도구, Claude Code의 Bash 도구에서 PATH에 있음
├── servers/apple-docs/
│   └── index.js                      # docs-librarian이 실행하는 파일, 불러오는 모듈도 같은 위치에 있음 (커밋된 src/ 빌드)
├── src/                              # 번들의 TypeScript 소스
│   ├── index.ts                      # 진입점, 모든 도구 포함
│   ├── cli.ts                        # 명령줄 프런트엔드 (docs-librarian)
│   ├── tools/                        # 도구 구현 (docs, design, WWDC 등)
│   └── utils/                        # 캐시, HTTP 클라이언트, UserAgent 풀, 오류 처리
├── scripts/                          # build-bundle.mjs 및 publish.py
├── tests/                            # Jest 테스트 스위트
└── package.json                      # 개발 의존성 및 스크립트 (private)
```

### 성능 기능

- **메모리 기반 캐싱**: 자동 정리 및 TTL 지원을 갖춘 커스텀 캐시 구현. 각 호출은 새 프로세스이므로 메모리 캐시는 `docs-librarian` 호출 한 번 동안만 유지됩니다
- **스마트 UserAgent 풀**: Safari-on-macOS User-Agent 문자열 25개의 로테이션, 자동 장애 복구 및 성능 모니터링 포함([설정](#설정) 참조)
- **동적 헤더**: 선택된 User-Agent에 맞춰 생성되는 브라우저 형식 헤더 (Accept, Accept-Encoding, Accept-Language, DNT, Cache-Control)
- **예열 트래픽 없음**: 각 호출은 도구 호출 직후 종료되므로 `docs-librarian`은 Apple 캐시 예열을 실행하지 않습니다([캐싱 전략](#캐싱-전략) 참조)
- **스마트 검색**: 향상된 결과 포맷팅을 갖춘 공식 Apple 검색 API
- **향상된 분석**: 선택적 관련 API, 플랫폼 호환성 및 유사성 분석
- **오류 복원력**: 포괄적인 오류 처리를 통한 우아한 성능 저하
- **타입 안전성**: Zod 런타임 검증을 갖춘 완전한 TypeScript
- **런타임 의존성 없음**: `docs-librarian` 명령은 Node 내장 모듈만 사용하는 JavaScript로 배포되며 설치할 node_modules가 없습니다

### 캐싱 전략

| 콘텐츠 타입 | 캐시 기간 | 캐시 크기 | 이유 |
|-------------|-----------|----------|------|
| API 문서 | 30분 | 500 항목 | 자주 액세스됨, 적당한 업데이트 |
| 검색 결과 | 10분 | 200 항목 | 동적 콘텐츠, 사용자별 |
| 프레임워크 인덱스 | 1시간 | 100 항목 | 안정적인 구조, 변경 빈도 낮음 |
| 기술 목록 | 2시간 | 50 항목 | 거의 변경되지 않음, 대용량 콘텐츠 |
| 문서 업데이트 | 30분 | 100 항목 | 정기 업데이트, WWDC 발표 |
| Apple Design 콘텐츠 | 2시간 | 100 항목 | HIG와 Design 페이지는 릴리스 사이에 안정적 |
| Apple Design 리소스 | 2시간 | 20 항목 | 카탈로그 메타데이터는 페이지 읽기보다 덜 자주 변경됨 |

이 기간과 크기는 하나의 명령 안에서만 적용되는 프로세스 내 한도이며, `docs-librarian` 호출 사이에는 디스크에 캐시된 파일(아래) 외에는 아무것도 공유되지 않습니다.

플러그인의 모든 다운로드와 캐시는 모든 플랫폼에서 하나의 폴더 `~/.cache/docs-librarian-cache` 아래에 있습니다. 폴더 전체를 옮기려면 `DOCS_LIBRARIAN_CACHE_DIR`(절대 경로)를 설정하세요. 하위 폴더는 다음과 같습니다.

- `wwdc-data/<version>`: WWDC 데이터. WWDC 도구를 처음 사용할 때 다운로드됩니다([WWDC 데이터](#wwdc-데이터) 참조)
- `design-docs`: 다운로드한 Apple Design 파일. `docs-librarian`은 반환하는 각 리소스 링크 옆에 캐시된 파일의 경로를 표시합니다
- `cc-changelog`, `cc-changelog-extended`, `cc-docs-corpus`: 캐시된 Claude Code 변경 로그와 문서 코퍼스
- `reports/cc-docs-search`: 프로젝트 폴더를 알 수 없을 때 `search_claude_code_docs`의 보고서([Claude Code 문서 검색](#claude-code-문서-검색-jev-필요) 참조)

모든 캐시를 지우려면 `rm -rf ~/.cache/docs-librarian-cache`를 실행하세요. 다시 사용하는 것은 다시 다운로드됩니다. Claude Code 플러그인 데이터 폴더에는 아무것도 저장되지 않습니다. 실행 중에 이 폴더로 다운로드한 것(문서, 변경 기록, WWDC 데이터, 디자인 파일, 보고서)과 `$CLAUDE_PROJECT_DIR/reports_dev/cc-docs-search/`의 보고서는 1시간 뒤에 삭제됩니다. 모든 `docs-librarian` 명령이 먼저 그보다 오래된 것을 삭제하므로(바꾸려면 `DOCS_LIBRARIAN_CACHE_MAX_AGE_S`에 초 단위 숫자를 설정하세요. 숫자가 클수록 더 오래 보관합니다), WWDC 데이터(압축을 풀면 약 36 MB, 다운로드는 11 MB)는 1시간 뒤에 다시 다운로드됩니다.

**시작과 예열.** `docs-librarian` 명령은 시작할 때 네트워크 요청을 보내지 않으며 Apple 캐시 예열도 실행하지 않습니다. 각 호출은 도구 호출 직후 종료되므로 예열은 다운로드한 뒤 버려질 뿐이기 때문입니다.

## WWDC 데이터

WWDC 비디오 데이터(2014-2026)는 **플러그인에 포함되어 있지 않습니다**. WWDC 도구를 처음 호출하면 플러그인의 데이터 릴리스에서 아카이브 하나(약 11 MB: 1,400개 이상의 세션과 전체 대본, 19개 주제 카테고리)를 다운로드하고 SHA-256을 검증한 뒤 `~/.cache/docs-librarian-cache/wwdc-data/v2`에 풉니다(`DOCS_LIBRARIAN_CACHE_DIR`가 설정된 경우 그 아래의 `wwdc-data/v2`). 이후 1시간 안의 호출은 어느 세션에서든 디스크에서 읽습니다. 1시간이 지나면 어떤 `docs-librarian` 명령이든 이 데이터를 삭제하고, 다음 WWDC 호출에서 다시 다운로드합니다(시간은 `DOCS_LIBRARIAN_CACHE_MAX_AGE_S`로 바꿀 수 있습니다). `docs-librarian` 명령 시작과 다른 모든 도구는 다운로드하지 않습니다. 비디오, 슬라이드, 샘플 프로젝트는 다운로드되지 않으며 WWDC 도구는 링크만 반환합니다.

**입력 검사.** WWDC 도구는 파일 경로를 만들기 전에 식별자를 검증합니다. `year`는 정확히 4자리 숫자여야 하고(`list_wwdc_videos`와 `browse_wwdc_topics`는 `all`도 받습니다), `videoId`는 숫자만, `topicId`는 소문자, 숫자, 하이픈만 허용됩니다. 그 밖의 값은 오류입니다.

5.x에서 업그레이드한 뒤에는 이전 WWDC 데이터 폴더가 삭제되고 아카이브는 새 캐시 폴더에 한 번 더 다운로드됩니다([5.x에서 업그레이드](#5x에서-업그레이드) 참조).

오프라인이거나 GitHub에 접속할 수 없는 컴퓨터에서는 아카이브를 직접 풀고 플러그인에 그 경로를 알려 주세요:

```bash
mkdir -p /path/to/wwdc-data
curl -L -o wwdc-data.tar.gz https://github.com/Emasoft/apple-docs-wwdc-data/releases/download/v2/wwdc-data.tar.gz
tar xzf wwdc-data.tar.gz -C /path/to/wwdc-data
export DOCS_LIBRARIAN_WWDC_DATA_DIR=/path/to/wwdc-data
```

아카이브의 SHA-256은 `9e436884c29acb8ccef0b1077bc0713e1d380be513ba174cbf865fa7f17bc3bb`입니다. 다운로드에 실패하면 WWDC 도구가 URL, 대상 디렉터리, `DOCS_LIBRARIAN_WWDC_DATA_DIR`를 알려 주는 오류를 반환합니다.

> **참고**: 더 새로운 WWDC 데이터 릴리스를 받으려면 플러그인을 업데이트하세요.

## 설정

`docs-librarian` 명령은 시작할 때 다음의 선택적 환경 변수를 읽습니다. 변수는 Claude Code를 시작하는 프로세스의 환경에 설정해야 합니다. GUI로 실행한 Claude Code는 셸 프로필에서 export한 변수를 인식하지 못하기 때문입니다(Claude Code 2.1.285에서 확인, 공식 문서에는 없음). 설정하려면 변수를 export한 터미널에서 Claude Code를 실행하거나, macOS에서는 `launchctl setenv NAME value`를 실행한 뒤 Claude Code를 다시 시작하세요(launchctl 값은 재부팅하면 사라집니다).

| 변수 | 설명 | 기본값 |
|------|------|--------|
| `DOCS_LIBRARIAN_CACHE_DIR` | 플러그인의 모든 다운로드와 캐시를 담는 단 하나의 폴더의 절대 경로([캐싱 전략](#캐싱-전략) 참조) | 모든 플랫폼에서 `~/.cache/docs-librarian-cache` |
| `DOCS_LIBRARIAN_WWDC_DATA_DIR` | 이미 풀어 둔 WWDC 데이터 아카이브의 디렉터리. 설정하면 다운로드하지 않습니다([WWDC 데이터](#wwdc-데이터) 참조) | 설정 안 함: 처음 사용할 때 다운로드 |
| `DOCS_LIBRARIAN_CACHE_MAX_BYTES` | 다운로드 캐시의 크기 제한(바이트) | 1073741824 (1 GiB) |
| `DOCS_LIBRARIAN_REPORTS_DIR` | `search_claude_code_docs` 보고서를 기록할 절대 경로 폴더([Claude Code 문서 검색](#claude-code-문서-검색-jev-필요) 참조) | 설정 안 함: `$CLAUDE_PROJECT_DIR/reports_dev/cc-docs-search/`, 없으면 `~/.cache/docs-librarian-cache/reports/cc-docs-search/` |
| `MCP_DEBUG` | `true`로 설정하면 디버그 로그 활성화 | 꺼짐 |
| `DEFAULT_ACCEPT_LANGUAGE` | Apple 서버로 보내는 Accept-Language 헤더 (`DISABLE_LANGUAGE_ROTATION=true`일 때만 사용) | `en-US,en;q=0.9` |
| `DISABLE_LANGUAGE_ROTATION` | `true`로 설정하면 Accept-Language 헤더 로테이션 중지 | 꺼짐 |
| `DISABLE_SEC_FETCH` | `true`로 설정하면 Sec-Fetch-* 헤더 제외 | 꺼짐 |
| `DISABLE_DNT` | `true`로 설정하면 DNT 헤더 제외 | 꺼짐 |
| `SIMPLE_HEADERS_MODE` | `true`로 설정하면 최소한의 요청 헤더 전송 | 꺼짐 |
| `DOCS_LIBRARIAN_RANKING` | `search_apple_docs`와 `search_wwdc_content`의 기본 랭킹 경로: `classic` 또는 `relevance`(아래 참조) | `relevance` |
| `DOCS_LIBRARIAN_JEV_RERANK` | 제공자 키가 발견되면 Jev 시맨틱 선택이 기본으로 켜집니다. `0`이면 끄고 `1`이면 필수로 요구합니다(아래 참조). 그 외의 값은 오류입니다 | 미설정(키가 발견되면 Jev 켜짐) |
| `DOCS_LIBRARIAN_JEV_PROVIDER` | Jev 제공자: `typesafe`, `openrouter` 또는 `gateway`. 설정하지 않으면 `OPENROUTER_API_KEY`가 있을 때 그것을, 없으면 `TYPESAFE_API_KEY`를 사용 | 자동 감지 |
| `DOCS_LIBRARIAN_LLM_EXT_FALLBACK` | `0`이면 Jev가 실패해도 [llm-ext](https://github.com/Emasoft/llm-externalizer-plugin)를 실행하지 않습니다(아래 참조) | 미설정(설치되어 있으면 llm-ext 사용) |
| `DOCS_LIBRARIAN_ROUTING_NOTE` | `0`이면 어떤 명령이 어떤 문서를 검색하는지 세션과 서브에이전트에 알리는 짧은 안내를 끕니다 | 미설정(안내 켜짐) |
| `TYPESAFE_API_KEY` | `typesafe` 제공자용 API 키 | 없음 |
| `OPENROUTER_API_KEY` | `openrouter` 제공자용 API 키 | 없음 |
| `JEV_GATEWAY_URL`, `JEV_GATEWAY_API_KEY` | `gateway` 제공자용 URL과 API 키 | 없음 |

**User-Agent와 요청 헤더.** `docs-librarian` 명령이 자체 HTTP 클라이언트를 통해 보내는 요청(예: Apple 문서와 검색 요청)에는 Safari-on-macOS 문자열 25개(macOS 12부터 macOS 26 베타까지, Safari 15부터 Safari 19 베타까지, `src/utils/constants.ts`의 `SAFARI_USER_AGENTS`)로 이루어진 풀에서 무작위로 고른 User-Agent가 담기며, 자동 장애 복구가 적용됩니다. 여기에 생성된 브라우저 형식 헤더(Accept, Accept-Encoding, Accept-Language, DNT, Cache-Control. Safari User-Agent에는 Sec-Fetch-* 헤더가 붙지 않습니다)가 더해집니다. 풀에는 Chrome, Firefox, Edge, Windows, Linux 문자열이 없습니다. 풀을 만들 수 없으면 클라이언트는 고정된 Safari 문자열 하나를 보냅니다.

헤더를 브라우저처럼 보이게 하는 이유: 코드 주석은 요청을 "진짜처럼 보이게"(look authentic) 하고 "탐지 위험을 줄이는"(reduce detection risk) 것을 목적으로 밝히고 있습니다 (`src/constants/browser-headers.ts`, `src/utils/http-headers-generator.ts`). 즉, Apple이 자동화된 요청으로 인식할 가능성을 낮추기 위한 것입니다. User-Agent를 돌려 쓰는 이유로 코드에 적힌 것은 "요청을 더 잘 분산하기 위해"(better request distribution)뿐입니다(`src/utils/http-client.ts`). 일반 User-Agent를 Apple이 거부한다는 테스트는 없습니다. 값은 사용자 컴퓨터의 설정이 아닙니다. Accept-Language는 미리 정해진 8개 값을 차례로 사용하고(`DEFAULT_ACCEPT_LANGUAGE`는 `DISABLE_LANGUAGE_ROTATION=true`일 때만 쓰입니다), DNT는 `1` 또는 `0`을 무작위로 보냅니다(`DISABLE_DNT=true`로 생략). 연속 3회 실패한 User-Agent, 또는 403이나 429를 받은 User-Agent는 5분 동안 비활성화되고 클라이언트는 다른 것으로 넘어갑니다 (`src/utils/user-agent-pool.ts`). 풀이 Safari-on-macOS로만 이루어진 것은 풀이 정의하는 문자열이 그것들뿐이기 때문이며, 문서화된 요구 사항이 있어서가 아닙니다.

`search_apple_docs` 백엔드 호출(문서화되지 않은 검색 엔드포인트로 보내는 POST)은 추가로 `https://developer.apple.com`의 `Origin` 헤더와, 질의에 대한 developer.apple.com 검색 페이지를 가리키는 `Referer` 헤더도 보냅니다. 이유(추정이며 테스트로 확인하지 않음): 이 엔드포인트는 developer.apple.com 검색 페이지가 자체 JavaScript에서 호출하는 것이고, Apple은 이에 대한 명세를 공개하지 않으며, `docs-librarian` 명령은 그 페이지와 같은 방식으로 호출합니다; 이 헤더가 없는 요청을 엔드포인트가 거부한다는 테스트는 없습니다. 이 엔드포인트에는 인증이나 쿠키가 필요하지 않습니다.

Claude Code 문서와 변경 내역 읽기, Apple SDK 릴리스 노트 읽기, WWDC 데이터 다운로드, Jev 요청은 이 HTTP 클라이언트를 거치지 않으며 풀도 사용하지 않습니다.

### Jev 시맨틱 선택 (키가 설정되어 있으면 기본 켜짐, 유료)

`search_wwdc_content`와 `search_apple_docs`는 Jev 관련도 점수 서비스를 사용해 결과를 쿼리와 가장 잘 맞는 소수(기본 5개, 최대 20개)로 좁히고, 각 결과에 관련도 점수를 함께 표시할 수 있습니다. 키가 발견되면 기본으로 켜집니다. `OPENROUTER_API_KEY`가 설정되어 있으면 그것을, 없으면 `TYPESAFE_API_KEY`를 사용합니다. 또는 `DOCS_LIBRARIAN_JEV_PROVIDER`로 제공자를 선택하고 해당 제공자의 키(`TYPESAFE_API_KEY`, `OPENROUTER_API_KEY`, 또는 `JEV_GATEWAY_URL`과 `JEV_GATEWAY_API_KEY`. `gateway`는 명시적으로 설정한 경우에만 사용)를 설정합니다. **환경에 이런 키가 있으면 검색할 때마다 Jev 크레딧이 소모됩니다.** `docs-librarian` 명령은 시작할 때 이에 대한 안내를 출력하지 않습니다. 키가 있어도 Jev를 끄려면 `DOCS_LIBRARIAN_JEV_RERANK=0`을 설정하세요. 확인 가능한 제공자가 없는데 `DOCS_LIBRARIAN_JEV_RERANK=1`을 설정한 경우와 `0`, `1` 이외의 값은 오류입니다. 키를 찾지 못하면 Jev는 꺼지고 Apple 및 WWDC 검색은 선택 없이 실행됩니다.

다른 도구를 위해 이 키 중 하나를 내보냈고 Jev를 쓰고 싶지 않다면 `DOCS_LIBRARIAN_JEV_RERANK=0`을 설정하세요.

Jev 호출이 실패하고(크레딧 부족, 오프라인, 기타 오류) `llm-ext` 명령이 설치되어 있으면, 대신 `llm-ext`가 후보 8개(검색의 첫 번째 결과와 쿼리와 공통 단어가 가장 많은 후보)에 점수를 매깁니다. 사용자의 `llm-ext` 분류 프로필 또는 로컬 모델을 사용합니다. 답변의 `Jev:` 줄에 그 사실과 이유가 표시됩니다. `llm-ext`가 없거나 45초 안에 응답하지 않으면 Claude Code 문서 검색은 문서 사이트의 자체 검색을 사용하고, 다른 검색은 Jev 오류로 실패합니다.

- **랭킹 경로:** 두 도구 모두 `ranking`(`classic` 또는 `relevance`)을 받습니다. 기본값은 `relevance`이며 `DOCS_LIBRARIAN_RANKING`으로 덮어쓸 수 있고, 도구 인수가 둘 다보다 우선합니다. `classic`은 기존 동작으로, `search_apple_docs`에서는 기존 검색과 그룹화, `search_wwdc_content`에서는 부분 문자열 일치입니다. `relevance`는 넓은 리콜입니다. `search_apple_docs`에서 Jev 선택이 꺼져 있으면 `classic`과 같은 검색을 한 번 수행하고 결과의 정렬과 그룹화만 바뀝니다. 넓은 리콜은 선택이 켜져 있을 때만 일어나며, 쿼리에서 파생한 최대 6개의 하위 쿼리와 상위 결과와 같은 문서 계층의 페이지 중에서 Jev가 고릅니다. `search_wwdc_content`에서는 느슨한 일치(쿼리 단어 중 하나, 접두사, 오타 한 글자 허용)를 사용하고 비디오가 포함하는 쿼리 단어 수로 순위를 매깁니다. 아래 지연 시간 수치는 새 프로세스의 첫 번째 호출에 대한 것입니다(각 쿼리를 새 프로세스에서 실행했으므로 모든 수치에 프로세스 시작과 첫 네트워크 연결 시간이 포함됩니다). `docs-librarian` 명령은 호출할 때마다 새 프로세스를 시작하므로 이 시작 비용을 매번 치릅니다. `search_apple_docs`(실제 Apple 요청을 보냄)의 중앙값은 선택이 꺼져 있을 때 두 경로 모두 약 12초, 선택이 켜진 `relevance`에서는 약 15초(p90은 약 25초)입니다. `search_wwdc_content`는 로컬 데이터로 동작하며, 그 첫 번째 호출에서 `relevance`는 `classic`보다 약 1.5~3배 걸립니다(선택이 꺼져 있을 때 중앙값 약 8초 대 5초). 최악의 경우는 데이터 파일을 디스크에서 처음 읽을 때로, "SwiftUI" 같은 넓은 한 단어 쿼리는 최대 약 45초가 걸리지만 파일이 캐시된 뒤에는 같은 쿼리가 약 8~11초였습니다. 선택이 켜진 `relevance`의 상한은 120초의 제한 시간입니다.
- **첫 번째 결과와 평가:** `relevance` 경로에서는 `search_apple_docs`의 선택이 항상 원래 쿼리의 검색 첫 번째 결과를 (고정으로 표시해) 맨 앞에 유지하고 나머지 자리를 Jev가 채웁니다. 전체 목록은 `select: false`로 확인할 수 있습니다. `ranking: 'classic'`에 선택이 켜져 있으면 `search_apple_docs`는 기존의 고정 없는 그룹화된 출력을 표시합니다. 20개 쿼리 평가에서 WWDC 선택은 올바른 세션을 상위 5개에 8/8번 올렸고(선택 없이는 5/8), Apple 문서에서는 직접 검색의 첫 번째 결과가 대체로 이미 정답이었으므로 `relevance` 경로에서는 항상 유지합니다.
- **매개변수:** 두 도구 모두 `select`(`true` 또는 `false`, 기본값은 Jev가 켜져 있으면 항상 켜짐, 위 참조)와 `maxResults`(1~20, 기본값 5, 선택이 꺼져 있으면 무시됨)를 받습니다. 목록형 요청("모든 X", "모든 Y 나열")에는 `maxResults: 20` 또는 `select: false`를 사용하세요. Jev가 켜져 있지 않을 때 `select: true`는 오류입니다.
- **약한 일치 및 강한 일치 없음 안내:** 최고 점수가 0.50 미만이면 결과에 "Weak match: the best score is ... These results are related to the query, not a confident answer; try shorter identifier-level queries." 안내가 붙습니다. 0.30을 넘는 점수의 결과가 없으면 가장 좋은 결과만(`relevance` 경로의 `search_apple_docs`에서는 고정된 첫 번째 결과와 Jev의 최선의 추측) "No strong match" 안내와 함께 반환됩니다. 이 안내에 0.30 임계값과 최고 점수가 표시되는 것은 `relevance` 경로의 `search_apple_docs`뿐입니다. 정확한 문장은 도구와 경로에 따라 다릅니다. `search_apple_docs`의 `classic` 경로는 "no result scored above the relevance threshold"라고 표시하고 "Treat the result below as a weak guess."로 끝나며, `search_wwdc_content`는 두 경로 모두에서 "no video scored above the relevance threshold"라고 표시합니다.
- **`search_wwdc_content`의 `limit`:** 선택이 켜져 있으면 `limit`은 리콜 폭이 됩니다. 일치 횟수 순으로 정렬한 상위 그 개수의 비디오가 Jev로 점수가 매겨집니다(최대 256). `limit`을 생략하면 256개까지의 모든 후보에 점수를 매깁니다. 선택이 꺼져 있으면 `limit`은 기존 의미를 유지합니다(기본값 20, 최대 100). 스캔에서 일치한 비디오가 점수를 매긴 수보다 많으면 헤더에 "Selected N of M scored (of T matching)"이 표시됩니다.
- **전송되는 내용과 전송 대상:** 선택이 켜져 있으면 쿼리와 각 후보의 제목, 요약(Apple 문서 결과에만 해당), URL, 주제, 그리고 WWDC의 경우 첫 번째 일치 부분의 발췌(트랜스크립트 또는 코드)가 API 키와 함께 선택한 제공자에게 전송됩니다. 전송 대상은 `typesafe`는 `api.typesafe.ai`, `openrouter`는 `openrouter.ai`, `gateway`는 `JEV_GATEWAY_URL`의 URL입니다. 선택이 꺼져 있으면 아무것도 전송되지 않습니다.
- **비용:** 유료 서비스이며 제공자가 사용자의 키에 요금을 청구합니다. 실측 규모: Apple 문서 결과 약 17개에 약 $0.0001, WWDC 후보 약 90개에 약 $0.001, 최대치인 256개에서 최대 약 $0.003입니다. Jev 선택을 켠 검색 한 번의 비용은 보통 1센트를 크게 밑돕니다. 선택으로 인한 지연은 `classic` 경로에서 보통 2초 미만이며, 제공자가 느리거나 재시도하는 경우에도 최대 약 15초입니다. `relevance` 경로는 이보다 느립니다(랭킹 경로 참조).
- **빠른 실패:** 선택이 켜져 있을 때 어떤 실패(키 누락, 잘못된 제공자, 재시도 후의 네트워크 또는 제공자 오류)든 순위가 매겨지지 않은 결과 대신 오류를 반환합니다. 필터링되지 않은 결과가 필요하면 `select: false`를 전달하세요.

선택 설계는 [jgrep](https://github.com/kyu1204/jgrep)(MIT)에서 이식했습니다.

## Claude Code 문서 검색 (Jev 필요)

`search_claude_code_docs`는 Claude Code 문서를 검색합니다. 대상은 인덱스 https://code.claude.com/docs/llms.txt(호출할 때마다 실시간으로 가져옴)와 llms-full.txt(약 11 MB, 디스크에 캐시되고 호출할 때마다 If-Modified-Since로 재검증되며, 콜드 스타트 시에는 내려받음)입니다. 짧은 답변을 반환하고, 일치한 섹션의 전체 본문을 보고서 파일에 씁니다. `get_claude_code_doc_content`는 페이지 URL(https://code.claude.com/docs/en/....md) 또는 sectionId로 지정한 섹션 하나를 읽습니다. `get_claude_code_changelog`는 라이브 변경 이력을 읽어 요청한 버전 블록만(`latest` N, 단일 `version` 또는 `fromVersion`/`toVersion` 범위) 반환합니다. `get_claude_code_doc_content`로 변경 이력 페이지를 읽는 것(페이지 전체든 sectionId 지정이든)은 거부됩니다.
`search_claude_code_changelog`는 Jev 한 번의 점수 계산으로 변경 이력을 의미 기반으로 검색하여 가장 잘 맞는 버전을 반환합니다(기본값은 최신 50개 버전이며, `allVersions: true` 또는 `fromVersion`/`toVersion` 범위로 넓힐 수 있고, `maxResults`는 버전 수를 셉니다). 2026-10-27 측정으로 기본 검색은 약 0.6센트, 전체 버전은 약 1.3~1.5센트입니다. `source: "extended"`(비공식 Piebald-AI 변경 이력, CC BY 4.0)에서는 6 KB 항목 단위 윈도우로 검색합니다. 기본 범위는 최신 50개 버전이며 후보 풀이 상한(1,024개 윈도우, 4 MiB)을 넘으면 그보다 적고, 응답 헤더에 검색한 버전이 표시됩니다. `badges`(`documented`, `wrong-version`, `undocumented`)는 해당 항목만 남기며, `source: "extended"`에서는 `tags`, `categories`, `fromDate`/`toDate`, `page`가 거부됩니다. 2026-11-28 측정(Jev 보고)으로 기본 extended 검색은 약 3센트, 상한에서는 추정 최대 약 4센트(미측정)입니다. 목록에 나오는 각 버전에는 `get_claude_code_changelog` 바로 쓸 수 있는 호출이 붙고, 그 `page`는 응답 헤더에 표시된 README 리비전(ETag)에 대해 유효합니다. `search_claude_code_docs`와 마찬가지로 Jev가 필요합니다.

- `maxPages`(1~10, 기본값 3)는 제목으로 점수를 매기는 Jev 페이지 선별이 남기는 페이지 수입니다. 문서 전체에서 BM25 상위 20개 섹션이 `maxPages`와 관계없이 추가됩니다. 그다음 Jev가 한 번, 이 모든 섹션의 윈도우에 점수를 매깁니다. `maxResults`(1~20, 기본값 5)는 목록에 표시할 섹션 수입니다. 범위를 벗어난 값은 오류입니다. 쿼리는 JSON 인코딩 후 2,000자로 제한됩니다.
- 짧은 답변에는 쿼리 줄, `Best match: strong | weak | none (best score X)`, `Report: <절대 경로>`, 목록에 표시된 섹션마다 한 줄(`page > heading path | sectionId | score | report lines A-B (best window C-D)`), 변경 이력이 일치할 때의 변경 이력 안내 줄, 섹션 #1의 최고 점수 윈도우(원문 그대로, 부분 보기라고 표시), Jev 사용량 줄이 들어 있습니다. `strong`은 최고 점수가 0.5 이상이라는 뜻입니다. `weak`(0.3 이상)와 `none`은 판단할 수 없는 구간입니다. 결론을 내리기 전에 가리키는 보고서 줄을 읽으세요. 이 구간은 문서가 그 주제를 다루지 않는다는 판정이 아닙니다.
- 보고서 파일은 Markdown입니다. 보고된 모든 섹션의 전체 본문을 코드 블록을 그대로 두고 잘라내지 않은 채 페이지별로 묶어 담습니다. 점수가 0.3 이상인 모든 섹션이 대상입니다(최소 최고 점수 하나, 최대 `maxResults`의 4배). 폴더는 다음 중 처음 해당하는 것입니다. 호출의 선택 인수 `reportsDir`(절대 경로 폴더, 그 한 번의 검색에만 적용), `DOCS_LIBRARIAN_REPORTS_DIR`(절대 경로여야 함), `$CLAUDE_PROJECT_DIR/reports_dev/cc-docs-search/`, `~/.cache/docs-librarian-cache/reports/cc-docs-search/`. 파일 이름은 `<YYYYMMDD_HHMMSS+HHMM>-<query-slug>.md`이며, 겹치면 `-2`, `-3`이 붙습니다. 두 기본 폴더의 보고서는 1시간이 지나면 다음 `docs-librarian` 명령이 영구히 삭제합니다(`DOCS_LIBRARIAN_CACHE_MAX_AGE_S`). 보관하려면 `reportsDir`를 지정하십시오. `$CLAUDE_PROJECT_DIR`는 시작할 때 읽습니다. Claude Code 밖에서는 이 변수가 설정되지 않으므로 `~/.cache/docs-librarian-cache` 아래의 폴더가 사용됩니다. 명령이 프로젝트 기본 폴더에 처음 기록할 때 `*`만 담은 `.gitignore`를 그 폴더에 만들므로, 어떤 저장소에서도 보고서는 추적되지 않습니다. 이전에 그곳에 커밋된 보고서에는 `git rm --cached`가 필요합니다.
- 검색할 때마다 보고서가 하나씩 기록되며, `docs-librarian` 명령은 두 기본 폴더에서만 각각 가장 최근 보고서 파일 50개를 유지합니다(`CC_DOCS_REPORTS_KEEP`). 기록할 때마다 위의 보고서 이름 형식과 일치하는 오래된 파일을 삭제하고, 그 밖의 파일은 절대 건드리지 않습니다. `reportsDir` 또는 `DOCS_LIBRARIAN_REPORTS_DIR`로 정한 폴더는 절대 정리되지 않습니다. 검색할 때마다 파일을 쓰므로 `search_claude_code_docs`는 읽기 전용 도구가 아닙니다.
- 먼저 `Best match` 줄과 섹션 #1의 윈도우를 읽고, 그다음 목록에 표시된 보고서 줄 범위를 읽으세요(또는 보고서를 grep하세요). 보고서에 없는 섹션에 대해서만 `get_claude_code_doc_content`를 호출하세요.
- 이 검색에는 Jev가 필요합니다. `OPENROUTER_API_KEY` 또는 `TYPESAFE_API_KEY`(또는 `DOCS_LIBRARIAN_JEV_PROVIDER`와 해당 키)가 설정되어 있으면 Jev는 기본으로 켜집니다(위의 Jev 섹션 참조). `DOCS_LIBRARIAN_JEV_RERANK=0`이거나 키가 없으면 검색은 요청을 보내기 전에 즉시 실패합니다. Jev 없이 사용하는 대체 경로는 없습니다. 오류 메시지도 그렇게 알려 주며, 해결책으로 공급자 키를 설정하거나, Apple 문서의 경우 Jev 없이 동작하는 `search_apple_docs`와 `select: false`를 제안합니다.
- 2026-11-29 실측(라이브 쿼리 4개, Jev 보고): 검색 1회당 0.84~1.34센트, 호출 1회당 4.3~6.6초입니다. 초기의 두 번의 실행은 22초가 걸렸으며, 그 원인은 측정하지 않았습니다.
- 가져오기 실패(오래된 캐시는 사용하지 않음), Jev 실패, 보고서 파일 쓰기 실패 또는 120초 기한 초과 중 하나라도 발생하면 호출 전체가 실패합니다. 부분 결과도, 순위 없는 대체 경로도 없습니다.
- `dla-cc-docs-search` 스킬이 사용법을 자세히 다룹니다. 보조 스킬 `dla-cc-changelog`는 변경 내역을 읽습니다([스킬](#스킬) 참조).

## 개발

이 섹션은 유지 관리자용입니다. 플러그인 사용자는 필요하지 않습니다. 요구 사항: Node.js 22 이상과 pnpm(버전은 `package.json`의 `packageManager`로 고정됩니다).

```bash
pnpm install --frozen-lockfile   # 개발 의존성 설치
pnpm build                       # servers/apple-docs/ 재생성
pnpm typecheck                   # tsc --noEmit
pnpm lint                        # eslint src
pnpm test                        # Jest 테스트 스위트
```

- **빌드 결과는 커밋됩니다.** `servers/apple-docs/`는 `docs-librarian` 명령이 실행하는 파일이며, `src/`의 모듈마다 JavaScript 파일이 하나씩 있습니다. 사용자 컴퓨터에서 의존성 설치가 필요하지 않습니다. `src/`를 변경한 후에는 `pnpm build`를 실행하고 결과를 커밋하세요. 커밋된 파일이 새 빌드와 다르면 최신성 테스트(`tests/bundle-freshness.test.ts`)가 실패합니다.
- **npm 또는 bun 잠금 파일을 두지 마세요.** `package.json` 옆에 `package-lock.json`, `npm-shrinkwrap.json`, `bun.lock`, `bun.lockb`가 있으면 Claude Code는 플러그인 루트에서 `npm ci`를 실행하여 모든 개발 의존성을 사용자 컴퓨터에 설치하게 됩니다. 이 저장소는 pnpm을 사용하며 Claude Code는 pnpm 잠금 파일을 무시합니다. 가드 테스트(`tests/plugin-lockfile-guard.test.ts`)는 이 파일들이 나타나면 실패합니다.
- **런타임 의존성이 없습니다.** 배포되는 파일은 서로와 Node 내장 모듈만 가져올 수 있으며, 그 밖의 것이 있으면 `pnpm build`가 중단됩니다. `package.json`의 의존성은 개발용입니다.
- **릴리스.** 릴리스는 CPV 표준 파이프라인으로 수행합니다: `uv run python scripts/publish.py` (lint, 검증, 테스트, `plugin.json`·`package.json`·`pyproject.toml`의 버전 증가, changelog, 태그, 푸시, GitHub 릴리스). npm에는 아무것도 게시하지 않습니다.

## 기여

기여를 환영합니다! 시작하는 방법:

1. 저장소를 **Fork**
2. 기능 브랜치 **생성**: `git checkout -b feature/amazing-feature`
3. Conventional Commits 형식으로 변경사항 **커밋** (CI의 commitlint가 검사합니다): `git commit -m "feat: add amazing feature"`
4. 브랜치에 **푸시**: `git push origin feature/amazing-feature`
5. Pull Request **열기**

## 라이선스

MIT 라이선스 - 자세한 내용은 [LICENSE](LICENSE)를 참조하세요. 원본 저작권은 kimsungwhee에게, 추가된 부분의 저작권은 Emasoft에게 있습니다.

## 면책조항

이 프로젝트는 Apple Inc.와 제휴하거나 승인받지 않았습니다. 교육 및 개발 목적으로 공개적으로 사용 가능한 Apple 개발자 문서 API를 사용합니다.

---

[문제 신고](https://github.com/Emasoft/docs-librarian-agent/issues) • [기능 요청](https://github.com/Emasoft/docs-librarian-agent/issues/new) • [소스](https://github.com/Emasoft/docs-librarian-agent)
