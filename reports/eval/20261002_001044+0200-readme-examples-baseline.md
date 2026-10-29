# README + examples.md no-regression baseline (frozen HEAD bundle)

94 examples (README Usage 68, examples.md 26), 1 skipped (#16 download needs a real resourceId). Manifest: scripts_dev/readme-examples.json; outputs: scripts_dev/baseline/<n>.txt; summary: scripts_dev/baseline-summary.json.
Re-run: `node scripts_dev/run-examples.mjs --bundle <index.js> --out <dir> --data <plugin-data dir>`; diff: `node scripts_dev/compare-examples.mjs scripts_dev/baseline-summary.json <dir>/summary.json` (exit 1 on any WORSE; 999 rank = expect found in text but not as a ranked item).

## Calls per tool
search_apple_docs 11, get_apple_doc_content 11, search_wwdc_content 7, get_documentation_updates 7, get_technology_overviews 7, get_sample_code 6, list_wwdc_videos 6, get_wwdc_video 6, list_technologies 5, get_platform_compatibility 4, search_framework_symbols 4, find_similar_apis 4, search_apple_design_docs 2, get_apple_design_content 2, list_apple_design_resources 2, get_apple_design_examples 2, get_related_apis 2, resolve_references_batch 2, download_apple_design_resource 1 (skipped), browse_wwdc_topics 1, list_wwdc_years 1, get_wwdc_code_examples 1.

## Already failing their expect today (6)
- #3 "Look up async/await patterns in Swift" (query "async await Swift"): "concurrency" missing (expect is a guess)
- #19 "List all UIKit classes and methods": "UIView" missing in first 20 (limit 20)
- #26 "Get all references from SwiftData documentation": "ModelContext" missing
- #29 "Graphics & Games technologies": "Metal" missing (category string guessed)
- #30 "machine learning frameworks": "Core ML" missing (category string guessed)
- #31 "platform compatibility for Vision": "iOS" missing
Expected errors, not failures: #76 (404 page), #77 (non-Apple host).

## Weak coverage
43 examples carry an `uncertain` note (tool choice, args or expect guessed). 9 non-error calls return zero ranked items and have no expect, so they only guard against errors: #15, 17, 32, 34, 40, 47, 56, 81, 94. Note: item parsing is regex-based (markdown links and "### n. Title / **URL:**" blocks); tools with other output shapes may show resultCount 0 even when they return text (check the .txt).
Uncertain mappings include guessed WWDC ids/years (#54-56, 58), guessed topic/category names (#29, 30, 60-64), and README prompts that could map to either a search or a get call (#7, 12, 18, 21).
