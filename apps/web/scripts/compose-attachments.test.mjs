import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { test } from "node:test"
import ts from "typescript"

const source = readFileSync(new URL("../src/lib/compose-attachments.ts", import.meta.url), "utf8")
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.ESNext },
})
const {
  ComposeAttachmentCache,
  ComposeDraftSession,
  encodeComposeAttachment,
  trackDraftWrite,
  waitForDraftWrite,
} = await import("data:text/javascript;base64," + Buffer.from(outputText).toString("base64"))

function file(text, name = "attachment.bin") {
  return new File([text], name, { type: "application/octet-stream" })
}
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
// Node used in CI may not expose the browser's Uint8Array.toBase64 yet.
// Exercise the native-capability branch via a same-semantics shim in that case;
// the independent browser fixture verifies the actual browser APIs.
if (!Uint8Array.prototype.toBase64) {
  Object.defineProperty(Uint8Array.prototype, "toBase64", {
    configurable: true,
    value() {
      return Buffer.from(this.buffer, this.byteOffset, this.byteLength).toString("base64")
    },
  })
}

test("native encoding round-trips 1/5/10 MiB without changing bytes", async () => {
  for (const mb of [1, 5, 10]) {
    const data = Buffer.allocUnsafe(mb * 1024 * 1024)
    for (let index = 0; index < data.length; index++) data[index] = (index * 17) & 255
    const encoded = await encodeComposeAttachment(
      new File([data], "synthetic.bin"),
      new AbortController().signal
    )
    assert.equal(encoded.filename, "synthetic.bin")
    assert.equal(encoded.contentType, "application/octet-stream")
    assert.equal(encoded.contentBase64, data.toString("base64"))
  }
})

test("encoding queue serializes conversions and reuses the same immutable Files", async () => {
  let active = 0
  let peak = 0
  let calls = 0
  const cache = new ComposeAttachmentCache(async (f) => {
    calls++
    active++
    peak = Math.max(peak, active)
    await delay(5)
    active--
    return { filename: f.name, contentType: f.type, contentBase64: await f.text() }
  })
  const a = file("one")
  const b = file("two")
  const first = cache.get([a, b])
  const second = cache.get([a, b])
  assert.deepEqual(await first, await second)
  assert.equal(peak, 1)
  assert.equal(calls, 2)
  const replacement = file("new") // identical filename and size to one
  cache.retain([replacement, b])
  const changed = await cache.get([replacement, b])
  assert.deepEqual(
    changed.map((x) => x.contentBase64),
    ["new", "two"]
  )
  assert.equal(calls, 3)
  cache.close()
  await assert.rejects(cache.get([replacement]), { name: "AbortError" })
})

test("removed queued File is never encoded; stale conversion cannot supply new selection", async () => {
  let unblock
  const gate = new Promise((resolve) => {
    unblock = resolve
  })
  const calls = []
  const a = file("one")
  const b = file("two")
  const c = file("new")
  const cache = new ComposeAttachmentCache(async (f, signal) => {
    calls.push(f)
    if (f === a) await gate
    if (signal.aborted) throw new DOMException("aborted", "AbortError")
    return { filename: f.name, contentType: f.type, contentBase64: await f.text() }
  })
  const old = cache.get([a, b])
  const oldRejected = assert.rejects(old, { name: "AbortError" })
  await Promise.resolve()
  cache.retain([c])
  const pending = cache.get([c])
  unblock()
  await oldRejected
  assert.deepEqual(
    (await pending).map((x) => x.contentBase64),
    ["new"]
  )
  assert.deepEqual(calls, [a, c])
  cache.close()
})

test("failed conversion can be retried on the same File", async () => {
  let attempts = 0
  const cache = new ComposeAttachmentCache(async (f) => {
    if (++attempts === 1) throw new Error("synthetic read error")
    return { filename: f.name, contentType: f.type, contentBase64: "b2s=" }
  })
  const a = file("ok")
  await assert.rejects(cache.get([a]), /synthetic read error/)
  assert.equal((await cache.get([a]))[0].contentBase64, "b2s=")
  cache.close()
})

function snapshot(text, files, attachmentRevision, attachmentsTouched = true) {
  const fields = {
    mailboxId: "synthetic",
    to: [],
    cc: [],
    bcc: [],
    subject: "draft",
    text,
    html: "<p>" + text + "</p>",
  }
  return {
    fields,
    fieldsKey: JSON.stringify(fields),
    files,
    attachmentsTouched,
    attachmentRevision,
  }
}

test("draft updates omit unchanged attachments but replace and remove explicitly", async () => {
  const original = snapshot("body", [file("one")], 0, false)
  const session = new ComposeDraftSession(1, "old-draft", original.fieldsKey, 0)
  assert.equal(session.needsSave(original), false)
  const bodyEdit = snapshot("new body", original.files, 0, false)
  assert.equal(session.needsSave(bodyEdit), true)
  assert.equal("attachments" in (await session.savePayload(bodyEdit)), false)
  session.markSaved(bodyEdit, "old-draft")
  const replacement = snapshot("new body", [file("two")], 1)
  assert.equal(session.needsSave(replacement), true)
  assert.equal((await session.savePayload(replacement)).attachments[0].contentBase64, "dHdv")
  // Failed save must stay dirty; only acknowledge the actual successful response.
  assert.equal(session.needsSave(replacement), true)
  session.markSaved(replacement, "old-draft")
  assert.equal(session.needsSave(replacement), false)
  const nextBody = snapshot("edited again", replacement.files, 1)
  assert.equal("attachments" in (await session.savePayload(nextBody)), false)
  const removed = snapshot("edited again", [], 2)
  assert.deepEqual((await session.savePayload(removed)).attachments, [])
  session.markSaved(removed, "old-draft")
  assert.equal(session.needsSave(removed), false)
  session.attachments.close()
})

test("known draft writes are serialized and reopening waits for the current write", async () => {
  const order = []
  let unblock
  const gate = new Promise((resolve) => {
    unblock = resolve
  })
  const first = trackDraftWrite("draft", async () => {
    order.push("first-start")
    await gate
    order.push("first-end")
  })
  const second = trackDraftWrite("draft", async () => {
    order.push("second-start")
    order.push("second-end")
  })
  const reopened = waitForDraftWrite("draft").then(() => order.push("read-again"))
  await Promise.resolve()
  assert.deepEqual(order, ["first-start"])
  unblock()
  await Promise.all([first, second, reopened])
  assert.deepEqual(order, ["first-start", "first-end", "second-start", "second-end", "read-again"])
})

test("FileReader fallback returns the original data and supports cancellation", async () => {
  const descriptor = Object.getOwnPropertyDescriptor(Uint8Array.prototype, "toBase64")
  const originalReader = globalThis.FileReader
  class Reader {
    static LOADING = 1
    readyState = 0
    result = null
    readAsDataURL(f) {
      this.readyState = Reader.LOADING
      f.arrayBuffer().then((buffer) => {
        if (this.readyState !== Reader.LOADING) return
        this.readyState = 2
        this.result =
          "data:application/octet-stream;base64," + Buffer.from(buffer).toString("base64")
        this.onload?.()
      })
    }
    abort() {
      this.readyState = 2
      this.onabort?.()
    }
  }
  Object.defineProperty(Uint8Array.prototype, "toBase64", { configurable: true, value: undefined })
  globalThis.FileReader = Reader
  try {
    const f = file("fallback")
    const encoded = await encodeComposeAttachment(f, new AbortController().signal)
    assert.equal(encoded.contentBase64, Buffer.from("fallback").toString("base64"))
    const controller = new AbortController()
    const cancelled = encodeComposeAttachment(f, controller.signal)
    controller.abort()
    await assert.rejects(cancelled, { name: "AbortError" })
  } finally {
    if (descriptor) Object.defineProperty(Uint8Array.prototype, "toBase64", descriptor)
    else delete Uint8Array.prototype.toBase64
    globalThis.FileReader = originalReader
  }
})
