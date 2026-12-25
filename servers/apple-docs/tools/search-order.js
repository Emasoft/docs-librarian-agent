import { WIDE_RECALL_CONFIG } from "../utils/constants.js";
import { docDepth } from "./search-expand.js";
function memberParent(result) {
  if (result.type !== "documentation" || docDepth(result.url) < 3) {
    return void 0;
  }
  return result.hierarchy?.at(-2) ?? new URL(result.url).pathname.split("/").filter(Boolean).at(-2);
}
function orderMembersGrouped(results) {
  const [top, ...rest] = results;
  if (!top) {
    return [];
  }
  const head = [{ ...top, pinned: true }, ...rest.filter((r) => memberParent(r) === void 0)];
  const groups = /* @__PURE__ */ new Map();
  for (const r of rest) {
    const parent = memberParent(r);
    if (parent !== void 0) {
      groups.set(parent, [...groups.get(parent) ?? [], r]);
    }
  }
  const rank = (parent) => {
    const at = head.findIndex((r) => r.title === parent);
    return at === -1 ? Infinity : at;
  };
  const ordered = [...groups].sort(([a], [b]) => rank(a) - rank(b));
  return [...head, ...ordered.flatMap(([, members]) => members)];
}
const POOL_BREAKDOWN_SHOWN = WIDE_RECALL_CONFIG.POOL_BREAKDOWN_SHOWN;
function formatPoolLine(pool) {
  const counts = /* @__PURE__ */ new Map();
  for (const r of pool) {
    const origin = r.origin ?? "search";
    counts.set(origin, (counts.get(origin) ?? 0) + 1);
  }
  const sorted = [...counts].sort((a, b) => b[1] - a[1]);
  const shown = sorted.slice(0, POOL_BREAKDOWN_SHOWN).map(([origin, n]) => `${n} ${origin}`);
  if (sorted.length > POOL_BREAKDOWN_SHOWN) {
    shown.push(`${sorted.length - POOL_BREAKDOWN_SHOWN} more origins`);
  }
  return `Pool: ${pool.length} candidates (${shown.join(", ")}); raise maxResults or use select: false to see more`;
}
export {
  formatPoolLine,
  memberParent,
  orderMembersGrouped
};
