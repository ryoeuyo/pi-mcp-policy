import assert from "node:assert/strict"
import { mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import test from "node:test"
import { loadPolicy, parsePolicy } from "../src/config.ts"
import { canCall } from "../src/policy.ts"

test("deny overrides allow, unknown names are denied", () => {
  const policy = parsePolicy({ default: "deny", providers: {
    local: { allow: ["gitlab", "github"], deny: ["gitlab"] }
  } })
  assert.equal(canCall(policy, "local", "github"), true)
  assert.equal(canCall(policy, "local", "gitlab"), false)
  assert.equal(canCall(policy, "local", "other"), false)
  for (const provider of [undefined, "unknown", "constructor", "__proto__"]) {
    assert.equal(canCall(policy, provider, "github"), false)
  }
})

test("one malformed rule invalidates the entire policy", () => {
  for (const bad of [null, [], { allow: "*" }, { deny: [null] }, { allow: [""] }, { dney: [] }]) {
    assert.throws(() => parsePolicy({ default: "deny", providers: {
      local: { allow: ["github"] }, bad
    } }))
  }
  assert.throws(() => parsePolicy({ default: "allow", providers: {} }))
})

test("unreadable or invalid JSON produces an empty policy and a safe error", t => {
  const dir = mkdtempSync(join(tmpdir(), "pi-mcp-policy-"))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const invalid = join(dir, "invalid.json")
  writeFileSync(invalid, '{"default":')
  for (const path of [join(dir, "missing.json"), invalid]) {
    const state = loadPolicy(path)
    assert.ok(state.error)
    assert.equal(state.policy.size, 0)
  }
})
