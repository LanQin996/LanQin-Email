import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import test from "node:test"
import ts from "typescript"

const source = readFileSync(new URL("../src/theme-sdk/registry.ts", import.meta.url), "utf8")
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.ESNext },
})
const { defineTheme, createThemeRegistry } = await import(
  "data:text/javascript;base64," + Buffer.from(outputText).toString("base64")
)

const original = () => null
const custom = () => null
const classic = defineTheme({
  id: "classic",
  name: "Classic",
  version: "1.0.0",
  front: {
    desktop: original,
    reader: original,
    login: original,
    register: original,
    messageItem: original,
  },
  admin: { Shell: original, Overview: original },
})
const theme = { id: "desk", name: "My Desk", version: "1.0.0", front: { login: custom } }

test("partial themes inherit classic slots without mutating the classic registry", () => {
  const registry = createThemeRegistry(classic, [theme])
  assert.equal(registry.front("desk").login, custom)
  for (const slot of ["reader", "register", "desktop", "messageItem"]) {
    assert.equal(registry.front("desk")[slot], original)
  }
  assert.equal(registry.front("desk").desktopId, "classic")
  assert.equal(registry.front("classic").login, original)
  assert.equal(registry.resolve("desk", "admin"), "classic")
  assert.deepEqual(registry.catalog[1].surfaces, ["front"])
})

test("overrides are independent on front and admin", () => {
  const registry = createThemeRegistry(classic, [
    {
      ...theme,
      front: { desktop: custom, mobileDock: custom },
      admin: { Overview: custom },
    },
  ])
  assert.equal(registry.front("desk").desktopId, "desk")
  assert.equal(registry.front("desk").mobileDock, custom)
  assert.equal(registry.front("desk").reader, original)
  assert.equal(registry.admin("desk").Overview, custom)
  assert.equal(registry.admin("desk").Shell, original)
  assert.equal(registry.front("classic").mobileDock, undefined)
})

test("only reviewed entries resolve, including IDs that match Object.prototype", () => {
  const registry = createThemeRegistry(classic, [theme])
  for (const id of [
    "constructor",
    "__proto__",
    "https://example.test",
    "../desk",
    undefined,
    "unknown",
  ]) {
    assert.equal(registry.front(id).id, "classic")
    assert.equal(registry.admin(id).Shell, original)
  }
})

test("reject duplicate IDs, invalid metadata, undeclared slots and old JSON packages", () => {
  assert.throws(() => createThemeRegistry(classic, [theme, theme]))
  assert.throws(() => createThemeRegistry(classic, [classic]))
  for (const changes of [
    { id: "Bad ID" },
    { id: "desk\n" },
    { id: "a".repeat(49) },
    { name: "" },
    { name: { en: "Desk" } },
    { version: "" },
    { front: {} },
    { front: { login: "https://example.test" } },
    { admin: { links: [] } },
    { front: { header: custom } },
    { front: { iconNavigation: "yes" } },
    { front: undefined, apiVersion: 2, surfaces: { front: { layout: "classic" } } },
  ])
    assert.throws(() => defineTheme({ ...theme, ...changes }))
})
