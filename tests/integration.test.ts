import assert from "node:assert/strict"
import test from "node:test"
import { registerPolicy } from "../src/index.ts"
import { loadPolicy } from "../src/config.ts"
import type { Tool } from "../src/mcp-adapter.ts"

function direct(server: string): Tool {
  const name = "mcp__" + server.replaceAll("-", "_")
  return { name: name + "__read", namespace: { name, aliases: [server] }, exposure: "direct" }
}

function setup() {
  const tools = [direct("gitlab"), direct("github"), { name: "bash" }]
  let active = tools.map(t => t.name)
  const messages: string[] = []
  const ctx = { model: { provider: "company-local" }, ui: {
    notify(message: string) { messages.push(message) }
  } }
  const handlers = new Map<string, Function>()
  registerPolicy({
    on(event: string, handler: Function) { handlers.set(event, handler) },
    registerCommand(name, command) { handlers.set(name, command.handler) },
    getAllTools: () => tools,
    getActiveTools: () => active,
    setActiveTools(names) { active = names }
  }, () => loadPolicy("examples/mcp-policy.json"))
  const emit = (event: string, data = {}) => handlers.get(event)!(data, ctx)
  emit("session_start")
  const executed: string[] = []
  function call(toolName: string, input = {}) {
    if (!emit("tool_call", { toolName, input })?.block) executed.push(toolName)
  }
  return { ctx, emit, call, tools, executed, messages, visible: () => active }
}

test("switch changes visibility and execution rights, including late registrations", async () => {
  const { ctx, emit, call, tools, executed, messages, visible } = setup()
  call("mcp__gitlab__read")
  ctx.model.provider = "company-openrouter"
  emit("model_select", { model: ctx.model })
  assert.deepEqual(visible(), ["mcp__github__read", "bash"])
  tools.push(direct("dumper"))
  call("mcp__gitlab__read")
  call("mcp__dumper__read")
  call("mcp__github__read")
  await emit("mcp-policy")
  assert.match(messages[0]!, /Allowed servers: github\./)
  ctx.model.provider = "company-local"
  emit("model_select", { model: ctx.model })
  assert.ok(visible().includes("mcp__gitlab__read"))
  assert.deepEqual(executed, ["mcp__gitlab__read", "mcp__github__read"])
})

test("ambiguous tools, proxies and unscoped resources are denied", () => {
  const { ctx, call, executed, tools } = setup()
  ctx.model.provider = "company-openrouter"
  tools.push({ name: "mcp__github__unknown" }, direct("github__private"))
  for (const name of ["mcp", "codemode", "tool_search", "mcp__github__unknown",
    "mcp__github__private__read", "list_mcp_resources", "list_mcp_resource_templates"]) call(name)
  call("read_mcp_resource", { server: "gitlab" })
  call("list_mcp_resources", { server: "github" })
  call("bash")
  assert.deepEqual(executed, ["list_mcp_resources", "bash"])
})

test("late registration is filtered on the first request and restored on switch", async () => {
  const { ctx, emit, tools, visible, messages } = setup()
  ctx.model.provider = "company-openrouter"
  const late = direct("gitlab")
  tools.push({ ...late, name: "mcp__gitlab__late" })
  const declarations = tools.map(({ name }) => ({ name }))
  const system = { role: "system", toolsAdded: declarations }
  emit("context_with_system", { messages: [system] })
  assert.deepEqual(system.toolsAdded.map(t => t.name), ["mcp__github__read", "bash"])
  assert.equal(declarations.length, 4)
  assert.ok(!visible().includes(late.name))
  ctx.model.provider = "company-local"
  emit("model_select", { model: ctx.model })
  await emit("mcp-policy")
  assert.match(messages[0]!, /Active MCP tools: .*mcp__gitlab__read/)
  assert.match(messages[0]!, /Bash access is outside this policy/)
})

test("the first request after each switch reports only current permissions and declarations", () => {
  const { ctx, emit } = setup()
  const head = {
    role: "system",
    sections: { existing: "Keep me" } as Record<string, string>,
    toolsAdded: [direct("github")]
  }
  const messages = [head, { role: "user" }, {
    role: "system", toolsRemoved: [direct("github")], toolsAdded: [direct("gitlab")]
  }] as const
  function request(provider: string) {
    ctx.model.provider = provider
    emit("model_select", { model: ctx.model })
    const outgoing = structuredClone(messages)
    emit("context_with_system", { messages: outgoing })
    const sections = outgoing[0]!.sections!
    assert.equal(sections.existing, "Keep me")
    assert.equal(head.sections.mcp_policy, undefined)
    return sections.mcp_policy!
  }

  const restricted = request("company-openrouter")
  assert.doesNotMatch(restricted, /gitlab|dumper/)
  assert.match(restricted, /Active direct MCP tools: none/)
  const allowed = request("company-local")
  assert.match(allowed, /Provider: "company-local"/)
  assert.match(allowed, /Allowed servers: gitlab, dumper, github/)
  assert.match(allowed, /Active direct MCP tools: mcp__gitlab__read\n/)
  assert.equal(request("company-openrouter"), restricted)
  assert.match(request("unknown"), /Allowed servers: none/)
})
