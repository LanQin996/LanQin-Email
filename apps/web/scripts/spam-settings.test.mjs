import assert from "node:assert/strict"
import { createRequire } from "node:module"
import test from "node:test"
import React from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { sourceLoader } from "./i18n-test-loader.mjs"

// Match the source loader's React Query context when rendering the actual components.
const { QueryClient, QueryClientProvider } = createRequire(import.meta.url)("@tanstack/react-query")
const { parseSpamDraft, spamDraft, canLearnSpam } = sourceLoader()("src/lib/spam-policy.ts")
const policy = { threshold: 6, allow: [], block: [], revision: "r1" }
const draft = spamDraft(policy)

test("threshold accepts only 1–100 with at most two decimal places", () => {
  for (const threshold of ["1", "1.01", "6.50", "99.99", "100.00"])
    assert.equal(parseSpamDraft({ ...draft, threshold }).valid, true, threshold)
  for (const threshold of ["", "0.99", "1.001", "6.000", "100.01", "1e1", "NaN"])
    assert.equal(parseSpamDraft({ ...draft, threshold }).valid, false, threshold)
})

test("normalize exact entries, retain the draft revision, reject cross-list duplicates", () => {
  const allow = "  Team+News@Example.org \r\n\nteam+news@example.org\n"
  const parsed = parseSpamDraft({ ...draft, allow, block: "EXAMPLE.ORG" })
  assert.equal(parsed.valid, true)
  assert.deepEqual(JSON.parse(JSON.stringify(parsed.policy)), {
    ...policy,
    allow: ["team+news@example.org"],
    block: ["example.org"],
  })
  assert.ok(parseSpamDraft({ ...draft, allow, block: "TEAM+NEWS@example.org" }).errors.conflict)
  assert.ok(
    parseSpamDraft({ ...draft, allow: "Example.org", block: " example.org " }).errors.conflict
  )
})

test("each list independently enforces exact email/domain syntax and the 200-entry limit", () => {
  const full = Array.from({ length: 200 }, (_, i) => "m" + i + ".example.org").join("\n")
  for (const key of ["allow", "block"]) {
    assert.equal(parseSpamDraft({ ...draft, [key]: full }).valid, true)
    assert.equal(parseSpamDraft({ ...draft, [key]: full + "\nextra.example.org" }).valid, false)
    for (const bad of [
      "@example.org",
      "*.example.org",
      "*@example.org",
      "alice",
      "127.0.0.1",
      "user@@example.org",
      "alice <alice@example.org>",
      "a..b@example.org",
      "foo..example.org",
      "user@-example.org",
      "one.example.org,two.example.org",
    ]) {
      const result = parseSpamDraft({ ...draft, [key]: "good.example.org\n" + bad })
      assert.equal(result.errors[key].values[0], 2, bad)
    }
  }
})

test("only real administrators can train on registered local Inbox or Spam messages", () => {
  const admin = { role: "admin" }
  const message = { id: "msg", folder: "Inbox", mailboxId: "mb" }
  assert.equal(canLearnSpam(admin, message), true)
  assert.equal(canLearnSpam(admin, { ...message, folder: "Spam" }), true)
  for (const user of [
    undefined,
    { role: "user", permissions: ["admin.messages.read", "admin.settings.update"] },
  ])
    assert.equal(canLearnSpam(user, message), false)
  for (const overrides of [
    { mailboxId: "" },
    { externalAccountId: "ext" },
    { folder: "Unregistered" },
    { folder: "Sent" },
    { folder: "Trash" },
    { folder: "External 1" },
  ])
    assert.equal(canLearnSpam(admin, { ...message, ...overrides }), false)
})

test("settings and learning use separate endpoints; negative acknowledgements reject", async () => {
  const calls = []
  let response = { ok: true }
  const load = sourceLoader({
    window: { setTimeout, clearTimeout },
    AbortController,
    FormData,
    DOMException,
    fetch: async (path, init) => {
      calls.push([path, init.method || "GET", init.body && JSON.parse(init.body)])
      return { ok: true, json: async () => response }
    },
  })
  const { api } = load("src/lib/api.ts")
  await api.spamSettings()
  await api.updateSpamSettings(policy)
  await api.learnSpam("a/b", "ham")
  assert.deepEqual(calls, [
    ["/api/admin/settings/spam", "GET", undefined],
    ["/api/admin/settings/spam", "POST", policy],
    ["/api/admin/messages/a%2Fb/spam-learn", "POST", { class: "ham" }],
  ])
  for (response of [{ ok: false }, { ok: "true" }, {}])
    await assert.rejects(api.learnSpam("m", "spam"))
})

test("the independent switch sends only enabled and requires a matching acknowledgement", async () => {
  const calls = []
  let status = 200
  let response
  const load = sourceLoader({
    window: { setTimeout, clearTimeout },
    AbortController,
    FormData,
    DOMException,
    fetch: async (path, init) => {
      calls.push([path, init.method, JSON.parse(init.body)])
      return { ok: status === 200, status, json: async () => response }
    },
  })
  const { api } = load("src/lib/api.ts")
  for (const enabled of [true, false]) {
    response = { learningAvailable: true, learningEnabled: enabled }
    assert.deepEqual(await api.updateSpamLearning(enabled), response)
    assert.deepEqual(calls.pop(), ["/api/admin/settings/spam/learning", "POST", { enabled }])
  }
  for (response of [
    null,
    { learningEnabled: true },
    { learningAvailable: true, learningEnabled: "true" },
    { learningAvailable: true, learningEnabled: false },
  ])
    await assert.rejects(api.updateSpamLearning(true))
  response = { learningAvailable: false, learningEnabled: true }
  await assert.rejects(api.updateSpamLearning(true), { status: 503 })
  status = 503
  response = { error: "unavailable" }
  await assert.rejects(api.updateSpamLearning(false), { status: 503 })
})

test("settings and learning render independently in all languages with cached synthetic data", () => {
  for (const [language, title, action, label, unavailable] of [
    ["zh-CN", "反垃圾策略", "学习为正常邮件", "手动贝叶斯学习", "不可用"],
    ["zh-TW", "反垃圾策略", "學習為正常郵件", "手動貝氏學習", "無法使用"],
    ["en", "Spam policy", "Train as not spam", "Manual Bayesian training", "Unavailable"],
  ]) {
    const load = sourceLoader({ window: { localStorage: { getItem: () => language } } })
    const { SpamSettingsPanel, SpamLearning } = load("src/components/spam-settings.tsx")
    // Render settled controls, not the optimistic refetch state on panel mount.
    const client = new QueryClient({ defaultOptions: { queries: { refetchOnMount: false } } })
    const render = (component, policyEnabled, learningEnabled, learningAvailable) => {
      client.setQueryData(["admin", "spam-settings", "admin"], {
        policy,
        stats: { inbox: 1024, spam: 23, unreadSpam: 12 },
        policyEnabled,
        learningEnabled,
        learningAvailable,
      })
      return renderToStaticMarkup(
        React.createElement(
          QueryClientProvider,
          { client },
          React.createElement(component, { userId: "admin", messageId: "msg" })
        )
      )
    }
    try {
      const switchTag = (html) => html.match(/<button[^>]*role="switch"[^>]*>/)?.[0]
      const panel = render(SpamSettingsPanel, false, false, true)
      assert.ok(panel.includes(title))
      assert.ok(panel.includes(label))
      assert.match(switchTag(panel), /aria-checked="false"/)
      assert.doesNotMatch(switchTag(panel), /disabled=""/)
      assert.doesNotMatch(panel, /LANQIN_SPAM_LEARNING/)
      assert.match(panel, /1,024/)
      assert.equal(panel.match(/readonly=""/gi)?.length, 3)
      assert.doesNotMatch(panel, /type="submit"/)
      const active = render(SpamSettingsPanel, true, true, true)
      assert.match(active, /type="submit"/)
      assert.match(switchTag(active), /aria-checked="true"/)
      for (const available of [false, undefined]) {
        const inactive = render(SpamSettingsPanel, true, true, available)
        assert.ok(inactive.includes(unavailable))
        assert.match(inactive, /LANQIN_SPAM_LEARNING=auto/)
        assert.match(switchTag(inactive), /aria-checked="false"/)
        assert.match(switchTag(inactive), /disabled=""/)
        assert.equal(render(SpamLearning, true, true, available), "")
      }
      render(SpamSettingsPanel, true, true, true)
      const cached = client.getQueryCache().find({ queryKey: ["admin", "spam-settings", "admin"] })
      assert.equal(cached.options.staleTime, 0)
      assert.equal(render(SpamLearning, true, false, true), "")
      assert.ok(render(SpamLearning, false, true, true).includes(action))
      assert.equal(cached.options.staleTime, 60_000)
      assert.ok(cached.options.gcTime >= cached.options.staleTime)
    } finally {
      client.clear()
    }
  }
})
