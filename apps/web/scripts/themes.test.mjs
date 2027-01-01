import assert from "node:assert/strict"
import { readdirSync, readFileSync } from "node:fs"
import test from "node:test"
import ts from "typescript"
import { createElement as h } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { sourceLoader } from "./i18n-test-loader.mjs"

const source = readFileSync(new URL("../src/theme-sdk/registry.ts", import.meta.url), "utf8")
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.ESNext },
})
const { defineTheme, createThemeRegistry } = await import(
  "data:text/javascript;base64," + Buffer.from(outputText).toString("base64")
)

const original = () => null
test("sender avatars contain only static local path geometry", () => {
  const base = new URL("../src/assets/senders/", import.meta.url)
  const files = readdirSync(base).filter((file) => file.endsWith(".svg"))
  assert.ok(files.includes("github.svg") && files.includes("google.svg"))
  for (const file of files) {
    assert.match(file, /^[a-z0-9-]+\.svg$/)
    const svg = readFileSync(new URL(file, base), "utf8").trim()
    assert.match(
      svg,
      /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox="0 0 \d+ \d+">(?:<path (?:fill="#[a-fA-F0-9]{3,6}" )?d="[MLHVCSQTAZmlhvcsqtaz\d.eE+, -]+"\s*\/>)+<\/svg>$/,
      file
    )
  }
})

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

// Long-lived tabs must not need a new profile chunk after a theme switch.
const entry = ts.createSourceFile(
  "main.tsx",
  readFileSync(new URL("../src/main.tsx", import.meta.url), "utf8"),
  ts.ScriptTarget.Latest
)

function findNode(node, matches) {
  if (matches(node)) return node
  return ts.forEachChild(node, (child) => findNode(child, matches))
}

function routeField(route, key) {
  return route.properties.find((p) => ts.isPropertyAssignment(p) && p.name.text === key)
    ?.initializer
}

function jsxName(node) {
  if (!node) return
  const element = ts.skipParentheses(node)
  if (ts.isJsxElement(element)) return element.openingElement.tagName.text
  if (ts.isJsxSelfClosingElement(element)) return element.tagName.text
}

test("profile renders the statically imported page without a lazy route or dynamic import", () => {
  const isProfile = (path) => /\/pages\/profile(?:\.tsx)?$/.test(path)
  const clause = entry.statements.find(
    (s) => ts.isImportDeclaration(s) && isProfile(s.moduleSpecifier.text)
  )?.importClause
  assert.ok(clause && !clause.isTypeOnly, "profile needs a static value import")
  const bindings = clause.namedBindings
  assert.ok(bindings && ts.isNamedImports(bindings))
  const page = bindings.elements.find(
    (item) => !item.isTypeOnly && (item.propertyName ?? item.name).text === "ProfilePage"
  )
  assert.ok(page, "missing ProfilePage import")
  const dynamic = findNode(
    entry,
    (n) =>
      ts.isCallExpression(n) &&
      n.expression.kind === ts.SyntaxKind.ImportKeyword &&
      isProfile(n.arguments[0]?.text)
  )
  assert.equal(dynamic, undefined, "profile must not use import()")
  const { profile } = profileRoutes()
  assert.equal(routeField(profile, "lazy"), undefined)
  assert.equal(jsxName(routeField(profile, "element")), page.name.text)
})

function profileRoutes() {
  const router = findNode(
    entry,
    (n) => ts.isCallExpression(n) && n.expression.text === "createBrowserRouter"
  )
  const roots = router?.arguments[0]
  assert.ok(roots && ts.isArrayLiteralExpression(roots), "missing browser routes")
  for (const root of roots.elements) {
    const profile = findNode(
      root,
      (n) => ts.isObjectLiteralExpression(n) && /^\/?profile$/.test(routeField(n, "path")?.text)
    )
    if (profile) return { root, profile }
  }
  assert.fail("missing /profile route")
}

test("the root route containing profile handles failures with RouteFailure", () => {
  const { root } = profileRoutes()
  assert.equal(jsxName(routeField(root, "errorElement")), "RouteFailure")
})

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

// Render the public registry and UI exports together, not a mock of the slots.
const load = sourceLoader()
const sdk = load("src/theme-sdk/index.ts")
const ui = load("src/theme-sdk/ui.ts")

test("official mail components render authorized nodes in order and omit absent controls", () => {
  const desktop = () =>
    h(
      "main",
      null,
      h(ui.SearchBar),
      h(ui.ComposeButton, { className: "write" }),
      h(ui.MailboxContent)
    )
  const reader = () =>
    h("section", null, h(ui.MessageReader, { className: "right" }), h(ui.MessageList))
  const registry = sdk.createThemeRegistry(classic, [{ ...theme, front: { desktop, reader } }])
  const view = registry.front("desk")
  assert.equal(view.desktop, registry.front("desk").desktop)
  const content = h(view.reader, {
    list: "LIST",
    reader: h("iframe", { sandbox: "allow-same-origin" }),
  })
  const render = (composeButton) =>
    renderToStaticMarkup(h(view.desktop, { search: "SEARCH", composeButton, content }))
  assert.equal(
    render(null),
    '<main>SEARCH<section><div class="right"><iframe sandbox="allow-same-origin"></iframe></div>LIST</section></main>'
  )
  assert.match(render("COMPOSE"), /<div class="write">COMPOSE<\/div>/)
  assert.doesNotMatch(render(false), /write|COMPOSE/)
})

test("auth, detail and mobile components use only their own nearest host view", () => {
  const view = sdk
    .createThemeRegistry(classic, [
      {
        ...theme,
        front: {
          login: () => h(ui.LoginForm),
          register: () => h(ui.RegisterForm),
          mobileDock: () =>
            h("footer", null, h(ui.MobileMenu), h(ui.MobileFolders), h(ui.MobileCompose)),
          messageDetail: () => h("article", null, h(ui.MessageBody), h(ui.AttachmentList)),
          messageItem: () => h(ui.MessageItemContent),
        },
      },
    ])
    .front("desk")
  assert.equal(renderToStaticMarkup(h(view.login, null, "LOGIN")), "LOGIN")
  assert.equal(renderToStaticMarkup(h(view.register, null, "REGISTER")), "REGISTER")
  assert.equal(renderToStaticMarkup(h(view.messageItem, null, "<message>")), "&lt;message&gt;")
  assert.equal(
    renderToStaticMarkup(h(view.mobileDock, { menu: "M", folders: "F", compose: null })),
    "<footer>MF</footer>"
  )
  assert.equal(
    renderToStaticMarkup(h(view.messageDetail, { body: "B", attachments: "A" })),
    "<article>BA</article>"
  )
  assert.throws(() => renderToStaticMarkup(h(ui.LoginForm)), /login view/)
  assert.throws(() => renderToStaticMarkup(h(view.register, null, h(ui.LoginForm))), /login view/)
})

test("admin widgets do not fabricate navigation links or restricted metrics", () => {
  const view = sdk
    .createThemeRegistry(classic, [
      {
        ...theme,
        admin: {
          Shell: () => h("main", null, h(ui.AdminNavigation), h(ui.AdminContent)),
          Overview: () =>
            h("section", null, h(ui.AdminMetrics, { className: "stats" }), h(ui.AdminStatus)),
        },
      },
    ])
    .admin("desk")
  const content = h(view.Overview, { metrics: null, status: "OK" })
  assert.equal(
    renderToStaticMarkup(h(view.Shell, { links: [] }, content)),
    "<main><section>OK</section></main>"
  )
})
