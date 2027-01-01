import assert from "node:assert/strict"
import test from "node:test"
import { QueryClient } from "@tanstack/react-query"
import { sourceLoader } from "./i18n-test-loader.mjs"

const load = sourceLoader()
const { patchLocalReadCaches, queueLocalReadWrite, settleLocalReadSnapshots } = load("src/lib/mail-read-cache.ts")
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
