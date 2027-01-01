import type { InfiniteData, QueryClient } from "@tanstack/react-query"
import type { ListResponse, MailMessage } from "./api-types"

type MailList = { items?: MailMessage[]; nextCursor?: string; totalCount?: number }

const patchRead = (message: MailMessage, id: string, read: boolean) =>
  message.id === id && message.isRead !== read ? { ...message, isRead: read } : message

// Local ids are globally unique. Limit list updates to the affected mailbox
// and never write through a remote IMAP cache with a possibly overlapping id.
export function patchLocalReadCaches(
  qc: QueryClient,
  mailboxId: string,
  id: string,
  read: boolean
) {
  qc.setQueriesData<InfiniteData<MailList>>({ queryKey: ["messages", mailboxId] }, (current) =>
    current
      ? {
          ...current,
          pages: current.pages.map((page) => ({
            ...page,
            items: page.items?.map((message) => patchRead(message, id, read)),
          })),
        }
      : current
  )
  qc.setQueriesData<MailMessage>(
    {
      queryKey: ["message", id],
      predicate: (entry) => entry.queryKey[2] !== "external",
    },
    (current) => (current ? patchRead(current, id, read) : current)
  )
  qc.setQueriesData<ListResponse<MailMessage>>({ queryKey: ["message-thread"] }, (current) =>
    current
      ? { ...current, items: current.items.map((message) => patchRead(message, id, read)) }
      : current
  )
}

// A request already running when mark-read succeeds may still return the old
// flag. Wait for those snapshots (including the initial detail load), then
// apply the confirmed value rather than downloading all those bodies/pages again.
export async function settleLocalReadSnapshots(qc: QueryClient, mailboxId: string, id: string) {
  const queries = [
    ...qc.getQueryCache().findAll({ queryKey: ["messages", mailboxId] }),
    ...qc.getQueryCache().findAll({
      queryKey: ["message", id],
      predicate: (entry) => entry.queryKey[2] !== "external",
    }),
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
