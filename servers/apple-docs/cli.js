import { createHash } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { ensureSelfIgnoring, resolveReportsDir } from "./tools/cc-docs/cc-docs-report.js";
import { toolDefinitions } from "./tools/definitions.js";
import { getCachedDesignResourcePath } from "./tools/design-docs.js";
import { handleToolCall } from "./tools/handlers.js";
import { sweepExpiredCache } from "./utils/cache-sweep.js";
const USAGE = `Usage:
  docs-librarian apple "NavigationStack"     search Apple developer docs
  docs-librarian claude "hooks"              search Claude Code docs
  docs-librarian list                        every tool
  docs-librarian help <tool>                 the flags of one tool
  docs-librarian <tool> [--key value | --key=value]...
  docs-librarian <tool> --json '<object>'
apple and claude accept the flags of their search tool, for example --maxResults 3.
Use --key=value when the value is itself the name of one of the tool's flags.
Images are saved to files and their paths printed.
`;
const SHORTCUTS = /* @__PURE__ */ new Map([
  ["apple", "search_apple_docs"],
  ["claude", "search_claude_code_docs"]
]);
class UsageError extends Error {
}
function paramsOf(tool) {
  return tool.inputSchema.properties ?? {};
}
function isParam(params, key) {
  return Object.prototype.hasOwnProperty.call(params, key);
}
function isValue(token, schema, params) {
  if (!token.startsWith("--")) {
    return true;
  }
  return schema.type !== "boolean" && !isParam(params, token.slice(2).split("=")[0] ?? "");
}
function findTool(name) {
  const tool = toolDefinitions.find((candidate) => candidate.name === name);
  if (!tool) {
    throw new UsageError(`unknown tool: ${name} (see: docs-librarian list)`);
  }
  return tool;
}
function firstSentence(text) {
  let depth = 0;
  for (let i = 0; i < text.length; i++) {
    const char = text.charAt(i);
    if (char === "(") {
      depth++;
    } else if (char === ")") {
      depth--;
    } else if (char === "." && depth === 0 && /^(\s|$)/.test(text.slice(i + 1, i + 2))) {
      return text.slice(0, i + 1);
    }
  }
  return text;
}
function typeLabel(schema) {
  if (schema.enum) {
    return schema.enum.join("|");
  }
  if (schema.oneOf) {
    return schema.oneOf.map(typeLabel).join("|");
  }
  return schema.type ?? "string";
}
function toolHelp(tool) {
  const required = new Set(tool.inputSchema.required ?? []);
  const params = Object.entries(paramsOf(tool)).map(
    ([key, schema]) => `  --${key} <${typeLabel(schema)}>${required.has(key) ? " (required)" : ""}  ${schema.description ?? ""}`
  );
  return [tool.name, tool.description ?? "", "", "Parameters:", ...params.length > 0 ? params : ["  (none)"], ""].join("\n");
}
function parseObject(flag, text) {
  let value;
  try {
    value = JSON.parse(text);
  } catch {
    throw new UsageError(`${flag} is not valid JSON`);
  }
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new UsageError(`${flag} needs a JSON object`);
  }
  return value;
}
function convert(key, schema, values) {
  if (schema.oneOf?.some((option) => option.type === "array")) {
    return values.length === 1 ? values[0] : values;
  }
  if (schema.type === "array") {
    return values.flatMap((value2) => value2.split(",")).map((value2) => value2.trim()).filter(Boolean);
  }
  if (values.length > 1) {
    throw new UsageError(`--${key} given more than once`);
  }
  const [value] = values;
  if (schema.type === "number" || schema.type === "integer") {
    const parsed = Number(value);
    const valid = schema.type === "integer" ? Number.isInteger(parsed) : Number.isFinite(parsed);
    if (value.trim() === "" || !valid) {
      throw new UsageError(`--${key} needs a value of type ${schema.type}, got "${value}"`);
    }
    return parsed;
  }
  if (schema.type === "boolean") {
    if (value !== "true" && value !== "false") {
      throw new UsageError(`--${key} needs true or false, got "${value}"`);
    }
    return value === "true";
  }
  if (schema.type === "object") {
    return parseObject(`--${key}`, value);
  }
  return value;
}
function parseArguments(tool, argv) {
  const params = paramsOf(tool);
  const schemaOf = (key) => {
    const schema = isParam(params, key) ? params[key] : void 0;
    if (!schema) {
      throw new UsageError(`unknown flag for ${tool.name}: --${key}`);
    }
    return schema;
  };
  if (argv[0] === "--json") {
    if (argv.length !== 2) {
      throw new UsageError("--json takes exactly one object and no other flags");
    }
    const object = parseObject("--json", argv[1] ?? "");
    Object.keys(object).forEach(schemaOf);
    return object;
  }
  const given = /* @__PURE__ */ new Map();
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i] ?? "";
    if (!token.startsWith("--")) {
      throw new UsageError(`unexpected argument: ${token}`);
    }
    const equals = token.indexOf("=");
    const key = token.slice(2, equals === -1 ? void 0 : equals);
    const schema = schemaOf(key);
    const next = argv[i + 1];
    let value;
    if (equals !== -1) {
      value = token.slice(equals + 1);
    } else if (next !== void 0 && isValue(next, schema, params)) {
      value = next;
      i++;
    } else if (schema.type === "boolean") {
      value = "true";
    } else {
      throw new UsageError(`--${key} needs a value`);
    }
    const values = given.get(key);
    if (values) {
      values.push(value);
    } else {
      given.set(key, [value]);
    }
  }
  return Object.fromEntries([...given].map(([key, values]) => [key, convert(key, schemaOf(key), values)]));
}
const IMAGE_EXTENSIONS = /* @__PURE__ */ new Map([
  ["image/png", "png"],
  ["image/jpeg", "jpg"],
  ["image/gif", "gif"],
  ["image/webp", "webp"],
  ["image/svg+xml", "svg"]
]);
const IMAGE_SUBDIR = "design-images";
async function saveImage(data, mimeType, env) {
  const bytes = Buffer.from(data, "base64");
  const { dir, source } = resolveReportsDir(env, void 0, IMAGE_SUBDIR);
  await mkdir(dir, { recursive: true });
  if (source === "project-default") {
    await ensureSelfIgnoring(dir);
  }
  const hash = createHash("sha256").update(bytes).digest("hex").slice(0, 16);
  const file = path.join(dir, `${hash}.${IMAGE_EXTENSIONS.get(mimeType) ?? "bin"}`);
  await writeFile(file, bytes);
  return file;
}
async function renderLink(uri) {
  try {
    return { line: `[resource_link: ${uri}] file: ${await getCachedDesignResourcePath(uri)}`, cached: true };
  } catch {
    return { line: `[resource_link: ${uri}]`, cached: false };
  }
}
async function renderLinks(content) {
  const links = /* @__PURE__ */ new Map();
  for (const block of content) {
    if (block.type === "resource_link") {
      links.set(block.uri, await renderLink(block.uri));
    }
  }
  return links;
}
async function renderContent(content, env) {
  const links = await renderLinks(content);
  const cached = [...links.values()].some((link) => link.cached);
  const lines = [];
  let failed = false;
  for (const block of content) {
    switch (block.type) {
      case "text":
        lines.push(block.text);
        break;
      case "image":
        if (!cached) {
          try {
            lines.push(`[image saved: ${await saveImage(block.data, block.mimeType, env)}]`);
          } catch (error) {
            lines.push(`[image not saved: ${error instanceof Error ? error.message : String(error)}]`);
            failed = true;
          }
        }
        break;
      case "resource_link":
        lines.push(links.get(block.uri)?.line ?? "");
        break;
      case "resource":
        lines.push(`[resource content omitted: ${block.resource.uri}]`);
        break;
      default:
        lines.push(`[${block.type} content omitted: ${block.mimeType}]`);
    }
  }
  return { text: lines.join("\n"), failed };
}
const APPLE_SEARCHES = /* @__PURE__ */ new Set([
  "search_apple_docs",
  "search_wwdc_content",
  "search_apple_design_docs",
  "search_framework_symbols",
  "get_sample_code",
  "get_technology_overviews",
  "get_documentation_updates",
  "list_apple_design_resources",
  "get_apple_design_examples",
  "list_wwdc_videos",
  "get_wwdc_code_examples"
]);
const APPLE_ONLY_NOTICE = 'This searched Apple developer documentation only. It says nothing about Claude Code (hooks, mods, plugins, skills, agents, MCP, settings, CLI): for that, run docs-librarian claude "your question".';
async function callTool(tool, argv, server, io) {
  const result = await handleToolCall(tool.name, parseArguments(tool, argv), server);
  const output = await renderContent(result.content, io.env ?? process.env);
  await io.stdout(`${APPLE_SEARCHES.has(tool.name) ? `${APPLE_ONLY_NOTICE}

` : ""}${output.text}
`);
  return result.isError || output.failed ? 1 : 0;
}
async function runTool(command, argv, server, io) {
  const shortcut = SHORTCUTS.get(command);
  if (shortcut === void 0) {
    return callTool(findTool(command), argv, server, io);
  }
  const [query, ...flags] = argv;
  if (query === void 0) {
    throw new UsageError(`${command} needs a search text, for example: docs-librarian ${command} "hooks"`);
  }
  const flagName = query.startsWith("--") ? query.slice(2).split("=")[0] ?? "" : "";
  if (Object.prototype.hasOwnProperty.call(paramsOf(findTool(shortcut)), flagName)) {
    throw new UsageError(`put the search text before the flags: docs-librarian ${command} "your question" ${query}`);
  }
  if (query === "--help" || query === "-h") {
    await io.stdout(toolHelp(findTool(shortcut)));
    return 0;
  }
  return callTool(findTool(shortcut), [`--query=${query}`, ...flags], server, io);
}
async function runCli(argv, server, io) {
  await sweepExpiredCache({ env: { ...process.env, CLAUDE_PROJECT_DIR: (io.env ?? process.env).CLAUDE_PROJECT_DIR } });
  for (const name of Object.keys(io.env ?? process.env).filter((key) => key.startsWith("APPLE_DOCS_MCP_"))) {
    await io.stderr(`${name} is no longer read; use ${name.replace("APPLE_DOCS_MCP_", "DOCS_LIBRARIAN_")}.
`);
  }
  const [command, ...rest] = argv;
  try {
    if (command === void 0) {
      throw new UsageError("no command given");
    }
    if (command === "--help" || command === "-h" || command === "help" && rest.length === 0) {
      await io.stdout(USAGE);
      return 0;
    }
    if (command === "list") {
      if (rest.length > 0) {
        throw new UsageError("list takes no arguments");
      }
      await io.stdout(toolDefinitions.map((tool) => `${tool.name}  ${firstSentence(tool.description ?? "")}
`).join(""));
      return 0;
    }
    if (command === "help") {
      if (rest.length > 1) {
        throw new UsageError("help takes one tool name");
      }
      await io.stdout(toolHelp(findTool(rest[0] ?? "")));
      return 0;
    }
    return await runTool(command, rest, server, io);
  } catch (error) {
    if (!(error instanceof UsageError)) {
      throw error;
    }
    await io.stderr(`docs-librarian: ${error.message}
${USAGE}`);
    return 2;
  }
}
export {
  runCli
};
