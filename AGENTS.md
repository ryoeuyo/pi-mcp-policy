# Repository Guidelines

## Project Structure

- Register Pi event handlers and the `/mcp-policy` command in `src/index.ts`.
- Keep access decisions in pure functions in `src/policy.ts` and configuration validation in `src/config.ts`.
- Handle Pi tool metadata and resource checks in `src/mcp-adapter.ts`.
- Keep `examples/mcp-policy.json` in sync with the README. Use fictitious provider names and omit credentials.

## Development and Validation

Use Node.js 22.18 or later. Run these commands from the repository root.

- `npm ci` installs the locked development dependencies.
- `npm run typecheck` checks TypeScript without emitting files.
- `npm test` runs the test suite with `node:test`.
- `pi -e ./src/index.ts` loads the extension for a single run. Use `/mcp-policy` to inspect the active provider's permissions.

## Style and Naming

Write comments, logs, and user-facing messages in English. Use two spaces for indentation and lowercase, hyphenated TypeScript filenames such as `mcp-adapter.ts`. No formatter or linter is configured.

## Testing Guidelines

Use `tests/policy.test.ts` for policy rules and configuration errors. Use `tests/integration.test.ts` to simulate Pi events. Cover deny precedence, unknown servers, late tool registration, and provider changes. Verify that blocked tools never execute. No coverage threshold is configured.

## Commits and Pull Requests

Use short imperative summaries such as `Block unknown MCP servers`. Link related issues, describe changes to access decisions, and list checks performed. Flag limitations that require isolated sessions.
