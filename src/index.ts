import { loadPolicy, type LoadedPolicy } from "./config.ts"
import { checkTool, resources, type Tool } from "./mcp-adapter.ts"
import { allowedServers } from "./policy.ts"

interface Context {
  model?: { provider: string }
  ui: { notify(message: string, level: "info" | "error"): void }
}

interface RequestMessage {
  role: string
  sections?: Record<string, string | null>
  toolsAdded?: Tool[]
  toolsRemoved?: Tool[]
}

interface Pi {
  getAllTools(): Tool[]
  getActiveTools(): string[]
  setActiveTools(names: string[]): void
  on(event: "context_with_system", handler: (event: {
    messages: RequestMessage[]
  }, ctx: Context) => void): void
  on(event: "before_agent_start", handler: (event: unknown, ctx: Context) => void): void
  on(event: "model_select", handler: (event: { model: { provider: string } }) => void): void
  on(event: "session_start", handler: (event: unknown, ctx: Context) => void): void
  on(event: "tool_call", handler: (
    event: { toolName: string, input: Record<string, unknown> }, ctx: Context
  ) => { block: boolean, reason: string } | undefined): void
  registerCommand(name: string, command: {
    description: string, handler(args: string, ctx: Context): Promise<void>
  }): void
}

export function registerPolicy(pi: Pi, load: () => LoadedPolicy) {
  let state: LoadedPolicy = { policy: new Map() }
  const hidden = new Set<string>()
  function updateVisibility(provider?: string, tools = pi.getAllTools()) {
    const active = new Set(pi.getActiveTools())
    let changed = false
    for (const tool of tools) {
      // Resource permissions depend on arguments and are checked at execution.
      if (resources.has(tool.name)) continue
      const blocked = checkTool(state.policy, provider, tool.name, {}, tool)
      if (blocked && active.delete(tool.name)) {
        hidden.add(tool.name)
        changed = true
      } else if (!blocked && hidden.delete(tool.name) && tool.exposure === "direct") {
        active.add(tool.name)
        changed = true
      }
    }
    if (changed) pi.setActiveTools([...active])
  }

  pi.on("session_start", (_, ctx) => {
    hidden.clear()
    state = load()
    updateVisibility(ctx.model?.provider)
    if (state.error) ctx.ui.notify(state.error, "error")
  })

  pi.on("model_select", event => updateVisibility(event.model.provider))
  pi.on("before_agent_start", (_, ctx) => updateVisibility(ctx.model?.provider))

  pi.on("context_with_system", (event, ctx) => {
    // Direct MCP servers can finish registering after our before_agent_start hook.
    // Pi already copied the tool declarations into this request by this point.
    const provider = ctx.model?.provider
    const tools = pi.getAllTools()
    updateVisibility(provider, tools)
    const registry = new Map(tools.map(tool => [tool.name, tool]))
    const visible = ({ name }: Tool) => resources.has(name) ||
      !checkTool(state.policy, provider, name, {}, registry.get(name))
    const declared = new Set<string>()
    let head: RequestMessage | undefined
    for (const message of event.messages) {
      if (message.role !== "system") continue
      head ??= message
      if (message.toolsAdded) message.toolsAdded = message.toolsAdded.filter(visible)
      if (message.toolsRemoved) message.toolsRemoved = message.toolsRemoved.filter(visible)
      // Pi replays removals before additions within each system message.
      for (const tool of message.toolsRemoved ?? []) declared.delete(tool.name)
      for (const tool of message.toolsAdded ?? []) declared.add(tool.name)
    }

    // Only edit the outgoing request. Never persist provider permissions in session history.
    if (!head) return
    const active = pi.getActiveTools().filter(name => name.startsWith("mcp__") && declared.has(name))
    const servers = [...allowedServers(state.policy, provider)]
    head.sections = {
      ...head.sections,
      mcp_policy: [
        "## Current MCP access",
        `Provider: ${JSON.stringify(provider ?? "unknown")}`,
        `Allowed servers: ${servers.join(", ") || "none"}`,
        `Active direct MCP tools: ${active.join(", ") || "none"}`,
        "This policy supersedes earlier statements about MCP availability. Use the currently declared tools when relevant.",
        "An allowed server may still be disconnected. Do not use Bash or other tools to bypass access restrictions."
      ].join("\n")
    }
  })

  pi.on("tool_call", (event, ctx) => {
    try {
      // Read both the current provider and registry on every call, including nested calls.
      const tool = pi.getAllTools().find(t => t.name === event.toolName)
      return checkTool(state.policy, ctx.model?.provider, event.toolName, event.input, tool)
    } catch {
      return { block: true, reason: "Could not evaluate the MCP policy." }
    }
  })

  pi.registerCommand("mcp-policy", {
    description: "Show the active MCP policy",
    async handler(_, ctx) {
      if (state.error) return ctx.ui.notify(state.error, "error")
      const provider = ctx.model?.provider
      const servers = [...allowedServers(state.policy, provider)].join(", ") || "none"
      updateVisibility(provider)
      const active = pi.getActiveTools().filter(name => name.startsWith("mcp__"))
      ctx.ui.notify(`Provider: ${provider ?? "unknown"}. Allowed servers: ${servers}. Active MCP tools: ${active.join(", ") || "none"}. Bash access is outside this policy. Use a separate session for each provider.`, "info")
    }
  })
}

export default function extension(pi: Pi) {
  registerPolicy(pi, loadPolicy)
}
