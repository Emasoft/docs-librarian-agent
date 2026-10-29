# MEASURE-AND-VERIFY-REPORT

Scope: `src/tools/apple-search-api.ts` (`fetchAppleDocsSearch`), read-only measurement against
the live endpoint `https://devintserv.msc.sbz.apple.com/api/v1/query`. No repo files edited.
All raw scripts/output under the session scratchpad
(`/tmp/claude-UID/<project-slug>/7a9784d8-8c38-42fc-aa19-b7ce14cf8d38/scratchpad/`:
`measure.mjs`, `measure-output.jsonl`, `snapshot_growth.mjs`, `header_variants.mjs`).

## 1. Timing, line counts, early-completion (6 queries × 3 runs, default headers)

All times `ms`, measured client-side from request start to `response.text()` resolving (same
point `fetchAppleDocsSearch` currently blocks on).

| query | run1 | run2 | run3 | median |
|---|---|---|---|---|
| NavigationStack | 24699 | 14514 | 10755 | 14514 |
| Observable | 9696 | 19837 | 12921 | 12921 |
| ScrollView | 10671 | 8165 | 8093 | 8165 |
| UICornerCurve | 7456 | 4951 | 8191 | 7456 |
| async await | 11120 | 18574 | 8380 | 11120 |
| SwiftData migration | 9180 | 9086 | 9504 | 9180 |

**Median total across all 18 runs: 9600 ms. Range: 4951–24699 ms.** Variance run-to-run for the
*same* query is large (e.g. NavigationStack 10.8s–24.7s) — server-side pacing/backpressure, not
network jitter (first-byte time is stable, see below).

First-byte time (`time_starttransfer` from the initial curl probe, corroborated in every JS run):
**~0.17–0.69s**, essentially constant — nearly all of the 5–25s is the server trickling
`{"kind":"search",...}` lines one at a time over many seconds, not transfer/parse overhead.

Line counts: 7–31 lines per query/run (result count trickles in a handful of items per line);
the number of lines is **not deterministic for the same query** (e.g. UICornerCurve: 17, 7, 31
lines across 3 runs) — the server appears to batch/re-batch differently per request.

### Can results be taken before stream end?

**Yes, but not reliably at a fixed point, and only measurable in hindsight.** Replaying each
`kind:"search"` diff line individually shows the reconstructed buffer is **valid JSON after every
single line** (`firstValidJsonIndex` was `0` in all 18 runs) — the server maintains a
continuously-parseable, monotonically-growing `results` array at every diff, not just at the end
(confirmed by `snapshot_growth.mjs` against NavigationStack: `results` count climbs 2→4→5→6→7→9→
11→…→20 across successive lines, each buffer independently valid JSON).

However the **final set of result permalinks matches an earlier snapshot in only 9 of 18 runs**
(`completeBeforeEnd: true`); in the other 9 the item set (or an item's content, e.g. re-ranking)
still changes on the last one or two diff lines even after the result *count* had already reached
its final value. There is no signal in the stream (no count, no "N more coming") that tells a
consumer "this snapshot is final" short of the terminal marker below — so taking results early
would sometimes return a result set that later gets re-ordered or has an item replaced.
**Conclusion: safe to parse incrementally for a progressive/streaming UI, but NOT safe to
short-circuit and stop consuming early if exact final-set fidelity matters** — only the terminal
marker guarantees completeness.

### Terminal marker — yes, it exists

The **last line of every response** (18/18 runs, plus the original curl probe) is:

```json
{"kind":"searchFinished"}
```

with no `diff` field. This is a genuine completion sentinel distinct from `kind:"search"` lines.
`reconstructResults()` in `apple-search-api.ts` already silently skips it (`parsedLine.kind !==
'search'` → `continue`), which is correct but means the code has no way to *detect* completion —
it currently just relies on `response.text()` resolving once the HTTP body ends, which happens to
coincide with `searchFinished` being emitted. If the endpoint is ever changed to keep the
connection open past `searchFinished` (e.g. for a follow-up push), watching for this line would let
a reader-based consumer stop early instead of waiting for stream/connection close — not an issue
today since `response.text()` already waits for the actual body end.

## 2. Other `kind` values in the stream

Across all 21 requests made during this measurement (18 timing runs + 4 header-variant probes +
1 curl probe + 1 growth-detail run), exactly two `kind` values appeared:

| kind | notes |
|---|---|
| `search` | carries `diff: {append, removeLast}`; all but the last line |
| `searchFinished` | exactly one, always last, no `diff` field |

No other `kind` (e.g. no `error`, `progress`, `ranking`, or per-response-type markers) was
observed. (`includedResponses` was only ever `["search"]` in these tests — a different value
there could add more kinds, not tested here as it's out of scope.)

## 3. Header sensitivity (query: NavigationStack)

| variant | status | elapsed | content-type | lines |
|---|---|---|---|---|
| baseline (current code's headers) | 200 | 9775ms | application/jsonl | 20 |
| `Accept` header omitted | 200 | 14546ms | application/jsonl | 18 |
| browser `User-Agent` added | 200 | 16616ms | application/jsonl | 16 |
| `Origin`/`Referer` omitted | 200 | 8915ms | application/jsonl | 18 |
| `Accept: application/json` (instead of `application/jsonl`) | **406** | 186ms | — | 0 |

**Finding:** `Origin`/`Referer` and `User-Agent` have no effect on success (server doesn't gate on
them — consistent with the existing code comment "no auth/cookies"). `Accept: application/jsonl`
is required in spirit — the server still streams JSONL even with `Accept` omitted (likely a
default), but explicitly asking for `application/json` is **rejected with HTTP 406** in under
200ms. The current code's `Accept: application/jsonl` is therefore load-bearing and must not be
changed to `application/json` or removed carelessly.

## 4. `fetchAppleDocsSearch` behavior (src/tools/apple-search-api.ts:87-142)

- **Waits for full stream end**: `const jsonl = await response.text();` (line 122) buffers the
  entire body before any parsing — confirmed consistent with the "does the reconstructed buffer
  need full replay" behavior above; there is no partial-read/streaming-reader path.
- **Timeout applied via `AbortController`**: `REQUEST_CONFIG.TIMEOUT` (30000ms per
  `src/utils/constants.ts`) is set with `setTimeout(() => controller.abort(), REQUEST_CONFIG.TIMEOUT)`
  (line 93) and `signal: controller.signal` is passed to `fetch` (line 115). ✓ wired correctly.
  Given the measured totals here (median 9.6s, max observed 24.7s, all well under 30s), the
  30s budget currently has comfortable headroom, but the run-to-run variance (a query that took
  24.7s once could plausibly exceed 30s on a slower day) means the timeout is not purely
  theoretical.
- **`clearTimeout` runs on every path**: it's in the `finally` block (line 140), which always
  executes whether the `try` returns normally, throws inside the try (bad status, JSON parse
  failure, abort), or returns via an early exception in `parseSearchResult`/reconstruction — no
  leaked timer on any path. ✓
- **No unhandled-rejection path found**: the entire body (fetch, status check, `.text()`,
  `reconstructResults`, `parseSearchResult` loop) is inside one `try`; the single `catch` logs via
  `logger.error` and rethrows through `handleFetchError(error, searchUrl)`, which the caller
  presumably turns into a typed `AppError`. `reconstructResults` itself never throws for a
  malformed/truncated line (the inner `try/catch` around `JSON.parse(line)` swallows and
  `continue`s) but **will throw** if the final assembled `buffer` (after all diffs) isn't valid
  JSON (line 77, no try/catch around it) — that throw propagates up into the same catch/rethrow
  path above, so it's still handled, not unhandled. ✓

## Answer to the orchestrator's question

Early-return is possible in principle (every diff line yields valid, growing JSON) but **not
reliably final** until `searchFinished` — half the sampled runs still mutated the result set on
the last line or two. The stream *does* carry an explicit terminal marker
(`{"kind":"searchFinished"}`), but the current implementation doesn't need it: it already waits
for `response.text()`, which only resolves once the body (and therefore `searchFinished`) has
fully arrived. No change to the completion-detection logic is indicated by this measurement;
the real cost is the 5–25s server-side trickle itself, which no client-side change can shorten.
