import assert from "node:assert/strict"
import test from "node:test"
import { QueryClient } from "@tanstack/react-query"
import { sourceLoader } from "./i18n-test-loader.mjs"

const load = sourceLoader({ DOMException })
const { createLocalReadWriter, patchLocalReadCaches, queueLocalReadWrite, settleLocalReadSnapshots } = load("src/lib/mail-read-cache.ts")
const mailbox = "mailbox-synthetic"
const localKey = ["messages", mailbox, "folder", "Inbox", "", "", 30]
const bodyKey = ["message", "message-a", "folder", ""]
const remoteKey = ["message", "message-a", "external", "external-account"]
const threadKey = ["message-thread", "message-b"]

test("read cache update is mailbox scoped and preserves body, page and thread data", async () => {
  const qc = new QueryClient()
  const a = { id: "message-a", isRead: false, bodyHtml: "synthetic body" }
  const b = { id: "message-b", isRead: false }
  const page = { items: [a, b], nextCursor: "next", totalCount: 42 }
  const data = { pages: [page], pageParams: [""] }
  qc.setQueryData(localKey, data)
  qc.setQueryData(["messages", "other-mailbox"], data)
  qc.setQueryData(bodyKey, a)
  qc.setQueryData(remoteKey, a)
  qc.setQueryData(threadKey, { items: [a, b] })
  patchLocalReadCaches(qc, mailbox, a.id, true)
  assert.equal(qc.getQueryData(localKey).pages[0].items[0].isRead, true)
  assert.equal(qc.getQueryData(localKey).pages[0].items[1].isRead, false)
  assert.equal(qc.getQueryData(localKey).pages[0].nextCursor, "next")
  assert.equal(qc.getQueryData(localKey).pages[0].totalCount, 42)
  assert.equal(qc.getQueryData(bodyKey).bodyHtml, "synthetic body")
  assert.equal(qc.getQueryData(bodyKey).isRead, true)
  assert.equal(qc.getQueryData(threadKey).items[0].isRead, true)
  assert.equal(qc.getQueryData(remoteKey).isRead, false)
  assert.equal(qc.getQueryData(["messages", "other-mailbox"]).pages[0].items[0].isRead, false)
  patchLocalReadCaches(qc, mailbox, a.id, false)
  assert.equal(qc.getQueryData(bodyKey).isRead, false, "rollback affects the same data")
  qc.clear()
})

test("an already in-flight detail response cannot overwrite the confirmed read flag", async () => {
  const qc = new QueryClient()
  let finish
  const pending = qc.fetchQuery({
    queryKey: bodyKey,
    queryFn: () => new Promise((resolve) => { finish = resolve }),
  })
  const settle = settleLocalReadSnapshots(qc, mailbox, "message-a")
  finish({ id: "message-a", isRead: false, bodyText: "synthetic" })
  await pending
  await settle
  patchLocalReadCaches(qc, mailbox, "message-a", true)
  assert.equal(qc.getQueryData(bodyKey).isRead, true)
  assert.equal(qc.getQueryData(bodyKey).bodyText, "synthetic")
  qc.clear()
})

test("local, starred, label and external searches propagate cancellation through body parsing", async () => {
  const requests = []
  const fetch = async (url, init) => {
    requests.push({ url, signal: init.signal })
    return {
      ok: true,
      json: () => new Promise((resolve, reject) => {
        if (init.signal.aborted) reject(new DOMException("Aborted", "AbortError"))
        else init.signal.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")), { once: true })
      }),
    }
  }
  const { api } = sourceLoader({
    window: { setTimeout, clearTimeout },
    AbortController, DOMException, URLSearchParams, FormData, fetch,
  })("src/lib/api.ts")
  const calls = [
    (s) => api.messages("Inbox", "中文", "", mailbox, 30, s),
    (s) => api.starredMessages("中文", "", mailbox, 30, s),
    (s) => api.labelMessages("label", "中文", "", mailbox, 30, s),
    (s) => api.externalMessages("account", "Inbox", "", "中文", 30, s),
  ]
  for (const call of calls) {
    const ctrl = new AbortController()
    const pending = call(ctrl.signal)
    await Promise.resolve()
    ctrl.abort()
    await assert.rejects(pending, (error) => error.name === "AbortError")
    assert.equal(requests.at(-1).signal.aborted, true)
    assert.equal(new URL(requests.at(-1).url, "https://example.test").searchParams.get("q"), "中文")
  }
})

test("same-message writes are ordered, different messages do not wait, failure does not block the queue", async () => {
  const pending = new Map()
  let finish
  const seen = []
  const first = queueLocalReadWrite(pending, "a", () => {
    seen.push("a-read")
    return new Promise((_, reject) => { finish = reject })
  })
  const second = queueLocalReadWrite(pending, "a", async () => { seen.push("a-unread"); return true })
  const different = queueLocalReadWrite(pending, "b", async () => { seen.push("b-read"); return true })
  await different
  assert.deepEqual(seen, ["a-read","b-read"])
  const rejection = assert.rejects(first, /synthetic failure/)
  finish(new Error("synthetic failure"))
  await rejection
  await second
  assert.deepEqual(seen, ["a-read","b-read","a-unread"])
  assert.equal(pending.size, 0)
})

function deferred() {
  let resolve, reject
  const promise = new Promise((ok, fail) => { resolve = ok; reject = fail })
  return { promise, resolve, reject }
}

const active = () => true
const turn = () => new Promise((resolve) => setImmediate(resolve))

test("bulk unread supersedes an opening read even when the old detail arrives last", async () => {
  const qc = new QueryClient()
  const a = { id: "message-a", isRead: false }
  const b = { id: "message-b", isRead: true }
  qc.setQueryData(localKey, { pages: [{ items: [a, b] }], pageParams: [""] })
  qc.setQueryData(threadKey, { items: [a, b] })
  qc.setQueryData(remoteKey, { ...a, isRead: true })
  const detail = deferred()
  const pendingDetail = qc.fetchQuery({ queryKey: bodyKey, queryFn: () => detail.promise })
  const first = deferred()
  const calls = []
  const write = createLocalReadWriter(qc, async (id, read) => {
    calls.push([id, read])
    if (read) await first.promise
    return { ok: true }
  })
  const opening = write(mailbox, [a], true, active)
  await turn()
  const bulk = write(mailbox, qc.getQueryData(threadKey).items, false, active)
  await turn()
  assert.deepEqual(calls, [[a.id, true], [b.id, false]])
  assert.equal(qc.getQueryData(threadKey).items[0].isRead, false)
  first.resolve()
  await turn()
  assert.deepEqual(calls.at(-1), [a.id, false])
  detail.resolve({ ...a, isRead: true })
  await Promise.all([pendingDetail, opening, bulk])
  assert.equal(qc.getQueryData(bodyKey).isRead, false)
  assert.equal(qc.getQueryData(remoteKey).isRead, true)
  assert.equal(qc.getQueryData(threadKey).items[0].isRead, false)
  assert.equal(qc.getQueryData(localKey).pages[0].items[0].isRead, false)
  qc.clear()
})

test("mark-all reserves ids beyond the four running writes before a later single toggle", async () => {
  const qc = new QueryClient()
  const items = Array.from({ length: 5 }, (_, i) => ({ id: String(i), isRead: false }))
  qc.setQueryData(localKey, { pages: [{ items }], pageParams: [""] })
  const gate = deferred()
  const calls = []
  const write = createLocalReadWriter(qc, async (id, read) => {
    calls.push([id, read])
    await gate.promise
    return { ok: true }
  })
  const all = write(mailbox, items, true, active)
  const toggle = write(mailbox, [{ id: "4", isRead: true }], false, active)
  await turn()
  assert.equal(calls.length, 4)
  gate.resolve()
  await Promise.all([all, toggle])
  assert.deepEqual(calls.slice(4), [["4", true], ["4", false]])
  assert.deepEqual(qc.getQueryData(localKey).pages[0].items.map((m) => m.isRead), [true, true, true, true, false])
  qc.clear()
})

test("partial failure rolls back failed and unsent flags, preserves successes and releases the queue", async () => {
  const qc = new QueryClient()
  const items = Array.from("abcde", (id) => ({ id: "message-" + id, isRead: false }))
  qc.setQueryData(localKey, { pages: [{ items }], pageParams: [""] })
  qc.setQueryData(bodyKey, items[0])
  qc.setQueryData(remoteKey, items[0])
  const calls = []
  const write = createLocalReadWriter(qc, async (id) => {
    calls.push(id)
    if (calls.length === 1) throw new Error("synthetic failure")
    return { ok: true }
  })
  await assert.rejects(write(mailbox, items, true, active), /synthetic failure/)
  assert.equal(calls.length, 4)
  assert.deepEqual(qc.getQueryData(localKey).pages[0].items.map((m) => m.isRead), [false, true, true, true, false])
  assert.equal(qc.getQueryState(bodyKey).isInvalidated, true)
  assert.equal(qc.getQueryState(remoteKey).isInvalidated, false)
  await write(mailbox, [items[0]], true, active)
  assert.equal(qc.getQueryData(bodyKey).isRead, true)
  qc.clear()
})

test("changing identity suppresses queued requests, stale cache patches and invalidations", async () => {
  const qc = new QueryClient()
  const gate = deferred()
  let current = true
  const calls = []
  const write = createLocalReadWriter(qc, async (id) => {
    calls.push(id)
    await gate.promise
    return { ok: true }
  })
  const a = { id: "message-a", isRead: false }
  const first = write(mailbox, [a], true, () => current)
  const queued = write(mailbox, [{ ...a, isRead: true }], false, () => current)
  await turn()
  current = false
  qc.setQueryData(bodyKey, a)
  qc.setQueryData(["folders", mailbox], { items: [] })
  gate.resolve()
  await Promise.all([first, queued])
  assert.deepEqual(calls, [a.id])
  assert.equal(qc.getQueryData(bodyKey).isRead, false)
  assert.equal(qc.getQueryState(["folders", mailbox]).isInvalidated, false)
  qc.clear()
})
