#!/usr/bin/env node
// SessionStart and SubagentStart hook: tells Claude which command searches which documentation (TRDD-OTFCMOYK).
// WHY: agents looked for Claude Code features in the Apple docs or on the web, and took what they did not find for missing
// (owner, 2026-12-25). Skill descriptions alone did not change that. Measured 2026-12-26, the same ten questions with and without
// this note (Haiku, Sonnet, Opus): with it all ten sessions went to this plugin and the right documentation, without it one did.
// DOCS_LIBRARIAN_ROUTING_NOTE=0 turns it off. It never blocks: on input it cannot read it adds nothing. No dependencies, so it runs wherever node runs.

const REMINDER =
  'Documentation lookups run through Bash: docs-librarian claude "question" searches the official Claude Code docs (hooks, mods, ' +
  "plugins, skills, subagents, MCP, settings, permissions, CLI); docs-librarian apple \"question\" searches Apple's developer docs " +
  "(Swift, SwiftUI, UIKit, Xcode, HIG, WWDC). Prefer them to web search and memory. The Apple search knows nothing about Claude " +
  "Code: finding nothing there never means that a Claude Code feature is missing.";

const EVENTS = new Set(["SessionStart", "SubagentStart"]);

function reminderFor(raw) {
  if (process.env.DOCS_LIBRARIAN_ROUTING_NOTE?.trim() === "0") return "";
  let input;
  try {
    input = JSON.parse(raw);
  } catch {
    return "";
  }
  // The librarian agent has its own instructions for both searches.
  if (!EVENTS.has(input?.hook_event_name) || String(input.agent_type ?? "").endsWith("docs-librarian-main-agent")) return "";
  return JSON.stringify({ hookSpecificOutput: { hookEventName: input.hook_event_name, additionalContext: REMINDER } });
}

const chunks = [];
process.stdin.on("data", (chunk) => chunks.push(chunk));
process.stdin.on("end", () => {
  process.stdout.write(reminderFor(Buffer.concat(chunks).toString("utf8")));
});
