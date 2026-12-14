import type { Policy } from "./config.ts"

export function allowedServers(policy: Policy, provider?: string): ReadonlySet<string> {
  return policy.get(provider ?? "") ?? new Set<string>()
}

export function canCall(policy: Policy, provider: string | undefined, server: string): boolean {
  return allowedServers(policy, provider).has(server)
}
