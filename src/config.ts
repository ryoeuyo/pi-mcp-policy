import { readFileSync } from "node:fs"
import { homedir } from "node:os"
import { join } from "node:path"

export type Policy = ReadonlyMap<string, ReadonlySet<string>>
export type LoadedPolicy = { policy: Policy, error?: string }

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

function servers(value: unknown): string[] {
  if (value === undefined) return []
  if (!Array.isArray(value) || !value.every(s => typeof s === "string" && /^[\w-]+$/.test(s))) {
    throw new Error("Invalid server list")
  }
  return value
}

export function parsePolicy(value: unknown): Policy {
  if (!record(value) || value.default !== "deny" || !record(value.providers) ||
      Object.keys(value).some(k => k !== "default" && k !== "providers")) {
    throw new Error("Expected default deny and providers")
  }
  const policy = new Map<string, Set<string>>()
  for (const [provider, rule] of Object.entries(value.providers)) {
    if (!provider || provider.trim() !== provider || !record(rule) ||
        Object.keys(rule).some(k => k !== "allow" && k !== "deny")) {
      throw new Error("Invalid provider rule")
    }
    const allowed = new Set(servers(rule.allow))
    for (const server of servers(rule.deny)) allowed.delete(server)
    policy.set(provider, allowed)
  }
  return policy
}

export function loadPolicy(path = join(process.env.PI_CODING_AGENT_DIR ||
  join(homedir(), ".pi", "agent"), "mcp-policy.json")): LoadedPolicy {
  try {
    return { policy: parsePolicy(JSON.parse(readFileSync(path, "utf8"))) }
  } catch {
    return { policy: new Map(), error: `Check the policy file at ${path}. All MCP calls are blocked.` }
  }
}
