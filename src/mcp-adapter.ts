import type { Policy } from "./config.ts"
import { canCall } from "./policy.ts"

export interface Tool {
  name: string
  exposure?: string
  namespace?: { name: string, aliases?: readonly string[] }
}

export const resources = new Set(["list_mcp_resources", "list_mcp_resource_templates", "read_mcp_resource"])
const unsupported = new Set(["codemode", "tool_search", "mcp"])

export function checkTool(policy: Policy, provider: string | undefined, name: string,
                          input: Record<string, unknown>, tool?: Tool) {
  const block = { block: true, reason: "The MCP policy blocks this call." }
  if (unsupported.has(name)) return block
  if (resources.has(name)) {
    return typeof input.server === "string" && canCall(policy, provider, input.server)
      ? undefined : block
  }

  const namespace = tool?.namespace
  if (!name.startsWith("mcp__") && !namespace?.name.startsWith("mcp__")) {
    return name.startsWith("mcp_") ? block : undefined
  }

  // Pi shortens long tool names and normalizes hyphens. Only the alias is exact.
  const aliases = namespace?.aliases
  const server = aliases?.[0]
  if (!server || aliases.length !== 1 || namespace?.name !== "mcp__" + server.replaceAll("-", "_")) {
    return block
  }
  return canCall(policy, provider, server) ? undefined : block
}
