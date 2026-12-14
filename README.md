# pi-mcp-policy

An experimental extension for Pi 1.6.0's built-in MCP support. It controls access to MCP servers based on the selected model's provider.

## Installation

Use Pi to install [pi-mcp-policy from npm](https://www.npmjs.com/package/pi-mcp-policy).

```sh
pi install npm:pi-mcp-policy
```

## Getting started

1. Create `mcp-policy.json` in your Pi profile directory. Pi uses `~/.pi/agent` by default unless you set `PI_CODING_AGENT_DIR`. Start with the example below and use the exact provider and server IDs from your configuration.
2. In `mcp.json`, set `"exposure": "direct"` for each server you want to allow. The extension blocks `codemode`, `tool_search`, and the generic `mcp` tool entirely, even for tasks unrelated to MCP.
3. Start Pi with the extension loaded. Use `/mcp-policy` to see which servers the current provider can access. Restart Pi after editing the policy file.

```json
{
  "default": "deny",
  "providers": {
    "company-local": {
      "allow": ["gitlab", "dumper", "github"]
    },
    "company-openrouter": {
      "allow": ["github"],
      "deny": ["gitlab", "dumper"]
    }
  }
}
```

The policy must include `"default": "deny"` and a `providers` object. Each provider can have `allow` and `deny` arrays. If a server appears in both, `deny` takes precedence. If the file is missing or fails validation, the extension reports an error and blocks all MCP calls it supports.

## Switching providers

Each request includes the current provider, allowed servers, and active direct MCP tools in the system prompt. The first request after a switch uses the new provider’s policy. A server can be allowed while its tools are still connecting. Use `/mcp-policy` to check the current state.

## Limitations

**Use separate profiles and sessions for internal and external models.** Once a session contains internal data, do not switch to an external provider in that session or open its history with an external provider. The extension does not prevent Pi from sending session history to a new provider.

The extension checks tool calls using Pi's metadata. Resource requests must explicitly specify an allowed `server`.

The extension can hide only some tools. Pi may connect to servers in the background and include their descriptions in the system prompt. Remove internal servers from your external profile's configuration.

**MCP rules do not restrict Bash, CLI tools, third-party adapters, or file access.** An agent can use credentials inherited from the Pi process to contact a service directly. Run external models in a separate environment without internal credentials, shared credential stores, or network access to internal services. A separate Pi profile alone does not isolate the process environment.

If an allowed server has no active tools in `/mcp-policy`, check its connection in `/mcp` and verify that its exposure is `direct`.

## Development

To install from a local checkout, run `pi install .` from the repository root. Keep the checkout in place while Pi uses it.

To try the extension without installing it, run `pi -e ./src/index.ts` from the repository root.

Use Node.js 22.18 or later with TypeScript support to run the tests.

```sh
npm ci
npm run typecheck
npm test
```

The tests use `node:test` to simulate Pi events. Testing against a real MCP server is still pending.
