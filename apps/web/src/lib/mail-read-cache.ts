import type { InfiniteData, QueryClient, QueryFilters } from "@tanstack/react-query"
import type { ListResponse, MailMessage } from "./api-types"

type MailList = { items?: MailMessage[]; nextCursor?: string; totalCount?: number }

type ReadIds = { has(id: string): boolean }

function localDetails(ids: ReadIds): QueryFilters {
  return {
    queryKey: ["message"],
    predicate: ({ queryKey }) => queryKey[2] !== "external" && ids.has(String(queryKey[1])),
  }
}

// Local ids are globally unique. Limit list updates to the affected mailbox
// and never write through a remote IMAP cache with a possibly overlapping id.
export function patchLocalReadCaches(
  qc: QueryClient,
  mailboxId: string,
  id: string,
  read: boolean
) {
  patchReadFlags(qc, mailboxId, new Map([[id, read]]))
}

function patchReadFlags(qc: QueryClient, mailboxId: string, flags: Map<string, boolean>) {
  function patchRead(message: MailMessage) {
    const isRead = flags.get(message.id)
    return isRead !== undefined && message.isRead !== isRead ? { ...message, isRead } : message
  }
  qc.setQueriesData<InfiniteData<MailList>>({ queryKey: ["messages", mailboxId] }, (current) =>
    current
      ? {
          ...current,
          pages: current.pages.map((page) => ({
            ...page,
            items: page.items?.map(patchRead),
          })),
        }
      : current
  )
  qc.setQueriesData<MailMessage>(localDetails(flags), (current) =>
    current ? patchRead(current) : current
  )
  qc.setQueriesData<ListResponse<MailMessage>>({ queryKey: ["message-thread"] }, (current) =>
    current ? { ...current, items: current.items.map(patchRead) } : current
  )
}

// A request already running when mark-read succeeds may still return the old
// flag. Wait for those snapshots (including the initial detail load), then
// apply the confirmed value rather than downloading all those bodies/pages again.
export async function settleLocalReadSnapshots(
  qc: QueryClient,
  mailboxId: string,
  ids: string | ReadIds
) {
  const queries = [
    ...qc.getQueryCache().findAll({ queryKey: ["messages", mailboxId] }),
    ...qc.getQueryCache().findAll(localDetails(typeof ids === "string" ? new Set([ids]) : ids)),
    ...qc.getQueryCache().findAll({ queryKey: ["message-thread"] }),
  ]
  await Promise.allSettled(
    queries
      .filter((entry) => entry.state.fetchStatus === "fetching" && entry.promise)
      .map((entry) => entry.promise)
  )
}

// Serialize only writes for the same message, not writes to different
// mailboxes/messages. The caller also verifies the active session before
// making a queued request.
export function queueLocalReadWrite<T>(
  pending: Map<string, Promise<T>>,
  id: string,
  write: () => Promise<T>
) {
  const previous = pending.get(id)
  const next = (previous || Promise.resolve()).catch(() => undefined).then(write)
  pending.set(id, next)
  return next.finally(() => {
    if (pending.get(id) === next) pending.delete(id)
  })
}

type ReadTarget = Pick<MailMessage, "id" | "isRead">

export function createLocalReadWriter(
  qc: QueryClient,
  write: (id: string, read: boolean) => Promise<{ ok: boolean }>
) {
  const pending = new Map<string, Promise<{ ok: boolean }>>()
  const revisions = new Map<string, symbol>()

  return async function writeFlags(
    mailboxId: string,
    items: readonly ReadTarget[],
    read: boolean,
    isActive: () => boolean
  ) {
    if (!isActive() || !items.length) return
    const revision = Symbol()
    const waiting: (() => void)[] = []
    let slots = 4
    let failure: { error: unknown } | undefined

    // Reserve every id immediately. Limiting the enqueue step instead would
    // let a later single click overtake the fifth (or later) message.
    async function send(id: string) {
      if (slots) slots--
      else await new Promise<void>((resolve) => waiting.push(resolve))
      try {
        if (failure) throw failure.error
        if (!isActive()) throw new DOMException("Read update cancelled", "AbortError")
        return await write(id, read)
      } catch (error) {
        failure ??= { error }
        throw error
      } finally {
        const resume = waiting.shift()
        if (resume) resume()
        else slots++
      }
    }

    const flags = new Map(items.map(({ id }) => [id, read]))
    const writes = items.map(({ id }) => {
      revisions.set(id, revision)
      return queueLocalReadWrite(pending, id, () => send(id))
    })
    patchReadFlags(qc, mailboxId, flags)
    const results = await Promise.allSettled(writes)
    if (isActive() && results.some((result) => result.status === "fulfilled")) {
      await settleLocalReadSnapshots(qc, mailboxId, flags)
    }
    const failed = new Set<string>()
    items.forEach(({ id, isRead }, index) => {
      if (revisions.get(id) !== revision) {
        flags.delete(id)
        return
      }
      revisions.delete(id)
      if (results[index].status === "rejected") {
        failed.add(id)
        flags.set(id, isRead)
      }
    })
    if (!isActive()) return
    // Patch pages and reconcile counters once per action, not once per message.
    if (flags.size) {
      patchReadFlags(qc, mailboxId, flags)
      const refresh = [
        qc.invalidateQueries({ queryKey: ["folders", mailboxId] }),
        qc.invalidateQueries({
          queryKey: ["mail-stats", mailboxId],
          refetchType: failed.size ? "active" : "none",
        }),
      ]
      if (failed.size) {
        refresh.push(
          qc.invalidateQueries({ queryKey: ["messages", mailboxId] }),
          qc.invalidateQueries(localDetails(failed)),
          qc.invalidateQueries({ queryKey: ["message-thread"] })
        )
      }
      await Promise.all(refresh)
    }
    if (failure) throw failure.error
  }
}
