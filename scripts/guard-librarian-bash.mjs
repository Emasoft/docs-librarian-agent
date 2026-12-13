#!/usr/bin/env node
// PreToolUse hook (matcher Bash) for the docs-librarian-main-agent subagent (TRDD-OTFCMOYK).
// WHY: the librarian runs the docs-librarian command line through plain Bash, so Bash must not
// become a general shell for it. A call from that agent is allowed only when the command is ONE
// docs-librarian invocation with no shell operators; every other Bash call from it is denied
// (exit 2, stderr is the reason Claude sees). Calls from any other agent, or from the main
// session, are left alone: this hook ships in the plugin and fires for every Bash call.
// No dependencies, so it runs on every platform where node runs.

const AGENT = "docs-librarian-main-agent";
const REASON =
  "Blocked: the librarian may run only one docs-librarian command per Bash call, without shell operators " +
  "(; & | ` $ ( ) < > backslash or newline). Example: docs-librarian apple \"NavigationStack\". " +
  "Run docs-librarian help <tool> to list the flags of a tool.";

// Characters that would let the command do more than run docs-librarian once. Denied anywhere,
// quotes included: checking quote context would need a shell parser, and a false deny only costs
// the agent a rephrase.
const FORBIDDEN = /[;&|`$()<>\\\n\r]/;

// Optional leading spaces, then the bare command name or an absolute path ending
// /bin/docs-librarian (POSIX "/..." or Windows "C:/..."), optionally wrapped in quotes because a
// plugin path can hold spaces, then nothing or a space and the arguments.
const INVOCATION =
  /^ *(?:docs-librarian|(?:\/|[A-Za-z]:\/)[^"\x27\s]*\/bin\/docs-librarian|"(?:\/|[A-Za-z]:\/)[^"]*\/bin\/docs-librarian"|\x27(?:\/|[A-Za-z]:\/)[^\x27]*\/bin\/docs-librarian\x27)(?: .*)?$/;

// agent_type is the bare frontmatter name, or "<plugin>:<name>" for a subagent shipped by a plugin.
function isLibrarian(agentType) {
  return typeof agentType === "string" && (agentType === AGENT || agentType.endsWith(":" + AGENT));
}

function decide(raw) {
  let input;
  try {
    input = JSON.parse(raw);
  } catch {
    // Cannot read the input. Fail closed only when it still names the librarian; otherwise it is
    // not possible to tell the librarian is calling, so the call is left to the normal flow.
    return raw.includes(AGENT) ? "deny" : "allow";
  }
  if (input === null || typeof input !== "object") return "allow";
  if (!isLibrarian(input.agent_type)) return "allow";
  if (input.tool_name !== undefined && input.tool_name !== "Bash") return "allow";
  const command = input.tool_input && input.tool_input.command;
  if (typeof command !== "string") return "deny";
  if (FORBIDDEN.test(command)) return "deny";
  return INVOCATION.test(command) ? "allow" : "deny";
}

const chunks = [];
process.stdin.on("data", (chunk) => chunks.push(chunk));
process.stdin.on("end", () => {
  if (decide(Buffer.concat(chunks).toString("utf8")) === "deny") {
    process.stderr.write(REASON + "\n");
    process.exit(2);
  }
  process.exit(0);
});
