# Claude Code Plugin Specification Research

**Date:** 2026-09-30  
**Task:** Convert existing Node/TypeScript stdio MCP server into Claude Code plugin  
**Source:** Official Anthropic Claude Code Documentation (code.claude.com)

---

## Q1: Exact Plugin Directory Layout and Manifest Structure

### Directory Structure

The plugin directory layout follows this standard structure:

```
plugin-name/
├── .claude-plugin/
│   └── plugin.json          # Required manifest
├── skills/
│   └── <skill-name>/
│       └── SKILL.md
├── commands/
│   └── <command-name>.md
├── agents/
│   └── <agent-name>.md
├── hooks/
│   └── hooks.json
└── .mcp.json               # Optional: MCP server definitions
```

**Source:** https://code.claude.com/docs/en/plugins/create.md

> "The `.claude-plugin/` directory at your plugin's root holds the plugin manifest... each component directory goes at your plugin's root" (manifest-reference.md)

### Plugin Manifest (plugin.json) Structure

**Required Fields:**
```json
{
  "name": "my-plugin",
  "description": "What the plugin does",
  "version": "1.0.0"
}
```

**Complete Field Reference:**

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `name` | string | Yes | Kebab-case identifier (no spaces) |
| `description` | string | No | Plugin description |
| `version` | string | No | Semantic version |
| `author` | object | No | Author info (`name`, `email`, `url`) |
| `mcpServers` | object | No | Stdio/HTTP/SSE/WebSocket MCP servers |
| `skills` | array | No | Bundled skills declarations |
| `commands` | array | No | Slash commands |
| `agents` | array | No | Autonomous agents |
| `hooks` | object | No | Event-driven hooks (PreToolUse, PostToolUse, etc.) |
| `userConfig` | object | No | Plugin settings |
| `lspServers` | object | No | Language Server Protocol servers |
| `outputStyles` | array | No | Custom output rendering |
| `themes` | array | No | Color themes |
| `channels` | object | No | Notification channels |

**Source:** https://code.claude.com/docs/en/plugins/manifest-reference.md

> "The `.claude-plugin/plugin.json` file is your plugin's manifest... Fields like `name`, `mcpServers`, `skills`, `commands`, `agents`, `hooks`, `userConfig`, `lspServers`, `outputStyles`, and `themes` each declare a component type."

### Component Directories

**Skills:** `skills/<name>/SKILL.md`
**Commands:** `commands/<name>.md`
**Agents:** `agents/<name>.md`
**Hooks:** `hooks/hooks.json` or inline in `plugin.json`
**MCP Servers:** `.mcp.json` or inline in `plugin.json` under `mcpServers`

**Path Rules:**
- All paths must start with `./` prefix when specified
- No `..` sequences allowed (paths must stay within plugin root)
- Paths must exist and be valid at plugin load time

---

## Q2: How a Plugin Declares a Bundled Stdio MCP Server

### MCP Server Declaration in plugin.json

A stdio MCP server is declared in the `mcpServers` field:

```json
{
  "mcpServers": {
    "my-server": {
      "command": "node",
      "args": ["${CLAUDE_PLUGIN_ROOT}/server.js"],
      "env": {
        "NODE_ENV": "production"
      }
    }
  }
}
```

### Environment Variables Available to Stdio Servers

When Claude Code launches a stdio MCP server, these environment variables are automatically available:

| Variable | Value | Usage |
|----------|-------|-------|
| `CLAUDE_PLUGIN_ROOT` | Plugin installation directory | Path to bundled assets, node_modules, scripts |
| `CLAUDE_PLUGIN_DATA` | `~/.claude/plugins/data/<plugin-id>/` | Persistent plugin state directory |
| `CLAUDE_PROJECT_DIR` | Current project directory | Project context |

**Source:** https://code.claude.com/docs/en/plugins/manifest-reference.md

> "`CLAUDE_PLUGIN_ROOT` resolves to your plugin's installation directory. `CLAUDE_PLUGIN_DATA` resolves to `~/.claude/plugins/data/<id>/` where your plugin can store persistent state. Both are set automatically when Claude Code starts any stdio MCP server."

### CLI Invocation Example

The `--` separator prevents Claude Code from parsing your server's flags as its own options:

```bash
claude mcp add --env KEY=value --transport stdio myserver -- /path/to/server
```

**Source:** https://code.claude.com/docs/en/mcp.md

> "The `--` separator stops argument parsing, so your server's own flags don't conflict with Claude Code's flags."

### Tool Naming Convention

Tools from a plugin-bundled stdio server are named using this convention:

```
mcp__plugin_<plugin>_<server>__<tool>
```

**Example:** `mcp__plugin_myapp_deploy-api__create_deployment`

Non-alphanumeric characters in plugin/server names are converted to underscores.

---

## Q3: Installation Mechanics - NPM Install and Dependency Handling

### When npm install Happens

Node.js package dependencies are NOT installed during initial plugin fetch. Instead:

1. **Initial download**: The plugin's files are fetched/copied to the plugin cache
2. **Dependency resolution**: Claude Code detects `package.json` + lockfile (if present)
3. **Runtime install**: Node.js dependencies are installed into the plugin's data directory at **first use** or **plugin load time**

**Source:** https://code.claude.com/docs/en/plugins/loading.md (referenced in marketplace-reference.md)

> "Claude Code fetches the plugin, then installs supported [Node.js package dependencies] in a separate step, also with scripts disabled. The package's `preinstall` or `postinstall` scripts never run."

### Where npm Modules Ship

**During plugin distribution:** Node modules are NOT included in the distributed plugin package. They are regenerated on the user's machine.

**During plugin use:** Dependencies are installed into:
```
${CLAUDE_PLUGIN_DATA}/node_modules/
```

Where `CLAUDE_PLUGIN_DATA` = `~/.claude/plugins/data/<plugin-id>/`

### Dependency Installation Details

- **When**: On first load / installation of the plugin
- **Where**: Plugin's `CLAUDE_PLUGIN_DATA` directory
- **How**: Using the user's npm client (respects user's `.npmrc`, registry settings)
- **Scripts disabled**: `preinstall` / `postinstall` hooks DO NOT run for security
- **Lockfiles honored**: If `package-lock.json` or `yarn.lock` exists, deterministic versions are installed

### Bundling for Distribution

If you need to ship a fully-built stdio server:

1. Compile/bundle your TypeScript to JavaScript
2. Place the compiled `.js` file in the plugin directory
3. Update `package.json` `"main"` or command args to point to the compiled file
4. Include only source + `package.json` in distribution; `node_modules` regenerates at install

**Source:** https://code.claude.com/docs/en/plugins/manifest-reference.md (environment variables section)

> "Environment variables like `CLAUDE_PLUGIN_ROOT` and `CLAUDE_PLUGIN_DATA` enable your stdio server to locate both bundled code and persistent state."

---

## Q4: Single-Repo Marketplace Setup

### Can a Plugin Repository Also Be Its Own Marketplace?

**Yes.** A plugin repository can serve as both a plugin AND a marketplace by including a `.claude-plugin/marketplace.json` file alongside the plugin manifest.

### Directory Structure for Plugin-as-Marketplace

```
plugin-repo/
├── .claude-plugin/
│   ├── plugin.json           # The plugin's own manifest
│   └── marketplace.json      # Marketplace metadata (this repo + others)
├── skills/
├── commands/
└── plugins/                  # Other plugins in this marketplace
    ├── formatter/
    │   └── .claude-plugin/plugin.json
    └── linter/
        └── .claude-plugin/plugin.json
```

### marketplace.json Structure

**Minimal marketplace.json:**

```json
{
  "name": "my-marketplace",
  "owner": {
    "name": "Your Organization"
  },
  "plugins": [
    {
      "name": "my-plugin",
      "source": "./"
    },
    {
      "name": "formatter",
      "source": "./plugins/formatter"
    }
  ]
}
```

### Plugin Entry Source Options

| Source Type | Example | Use Case |
|-------------|---------|----------|
| Relative path | `"./"` or `"./plugins/formatter"` | Plugins in this repo |
| GitHub | `{"source": "github", "repo": "owner/formatter"}` | External GitHub repos |
| npm | `{"source": "npm", "package": "@org/formatter"}` | npm package registry |
| Archive | `{"source": "archive", "url": "https://..."}` | Hosted zip file |
| Direct git | `{"source": "url", "url": "https://..."}` | Any git URL |

**Source:** https://code.claude.com/docs/en/plugins/marketplace-reference.md

> "Save the marketplace file at `.claude-plugin/marketplace.json` in your marketplace's directory... The directory that contains `.claude-plugin/` is called the marketplace root, and every relative plugin source resolves from it."

### Installing from a Single-Repo Marketplace

Users can install from your marketplace with:

```bash
claude plugin marketplace add <marketplace-name> file <path/to/repo>
```

Or via `extraKnownMarketplaces` in their settings:

```json
{
  "extraKnownMarketplaces": {
    "my-marketplace": {
      "source": {
        "source": "github",
        "repo": "owner/plugin-repo",
        "path": ".claude-plugin"
      }
    }
  }
}
```

---

## Q5: Other Relevant Plugin Features

### Available Component Types

1. **Skills** (`skills/<name>/SKILL.md`)
   - Reusable expertise loaded on demand
   - Declared in `plugin.json` or marketplace entry
   - Each skill has a `SKILL.md` with frontmatter + progressive disclosure

2. **Commands** (`commands/<name>.md`)
   - Slash commands (e.g., `/my-command`)
   - YAML frontmatter with arguments and options
   - Bash execution or plugin-native handling

3. **Agents** (`agents/<name>.md`)
   - Autonomous agents with tools and behavior
   - Preloaded skills + model directives
   - Configurable via frontmatter

4. **Hooks** (`hooks/hooks.json` or inline)
   - PreToolUse: Before tool execution
   - PostToolUse: After tool execution
   - Stop: At session end
   - Custom matchers for conditional firing

5. **MCP Servers** (`mcpServers` in plugin.json)
   - Stdio, HTTP, SSE, or WebSocket transports
   - Exposes tools to Claude Code
   - Can be bundled (stdio) or remote

6. **User Configuration** (`userConfig` in plugin.json)
   - Plugin settings users can customize
   - Stored in `.claude/<plugin-name>.local.md`
   - YAML frontmatter structure

7. **LSP Servers** (`lspServers` in plugin.json)
   - Language Server Protocol for IDE integration
   - Syntax highlighting, completion, diagnostics

8. **Output Styles** (`outputStyles` in plugin.json)
   - Custom rendering for tool results
   - CSS-based or component-based

9. **Themes** (`themes` in plugin.json)
   - Color themes for Claude Code UI
   - Light/dark mode variants

10. **Workflows** (in plugin.json)
    - Multi-step automations
    - Task sequencing and parallel execution

11. **Channels** (in plugin.json)
    - Notification delivery methods
    - Integration with external services

**Source:** https://code.claude.com/docs/en/plugins/components.md

> "A plugin is a collection of components: skills, commands, agents, hooks, MCP servers, and configuration. Each component is optional; a minimal plugin can have just one."

### Validation and Loading

Validate your plugin structure with:

```bash
claude plugin validate ./path/to/plugin
```

**Validation checks:**
- Manifest syntax and required fields
- Component directory structure
- Path containment (no `..` escapes)
- Hook syntax
- MCP server configuration
- Dependency references

### Plugin Marketplace Restrictions

Reserved marketplace names (cannot use these):
- Official: `claude-code-marketplace`, `claude-code-plugins`, `anthropic-marketplace`, etc.
- Community: `claude-community`, `claude-plugins-community`
- Pattern: Any name impersonating an official marketplace

**Source:** https://code.claude.com/docs/en/plugins/marketplace-reference.md#reserved-names

---

## Summary

| Question | Answer |
|----------|--------|
| Q1: Directory layout | `.claude-plugin/plugin.json` at root; components in `skills/`, `commands/`, `agents/`, `hooks/hooks.json`, `.mcp.json` |
| Q2: MCP declaration | Via `mcpServers` field with `command`, `args`, `env`; uses `${CLAUDE_PLUGIN_ROOT}` for bundled server path |
| Q3: Installation mechanics | npm install happens at **runtime** (first load), into `${CLAUDE_PLUGIN_DATA}/node_modules/`; dependencies regenerated on user's machine, scripts disabled |
| Q4: Single-repo marketplace | Yes — include `.claude-plugin/marketplace.json` in plugin repo to serve as both plugin and marketplace |
| Q5: Other features | Skills, agents, commands, hooks, LSP servers, output styles, themes, channels, workflows, user config |

---

## References

- **Manifest Reference:** https://code.claude.com/docs/en/plugins/manifest-reference.md
- **MCP Configuration:** https://code.claude.com/docs/en/mcp.md
- **Plugin Creation:** https://code.claude.com/docs/en/plugins/create.md
- **Marketplace Reference:** https://code.claude.com/docs/en/plugins/marketplace-reference.md
- **Plugin Components:** https://code.claude.com/docs/en/plugins/components.md
