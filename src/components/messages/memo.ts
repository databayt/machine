// mail — what this session has already read, so a folder or a message opened twice shows at once: the last answer of each list
// (merged threads), each mailbox's folders and counts, the accounts, and the last 20 message bodies. Module-level, never
// persisted here: the disk copy is rust's (`mailCached`). A body is fetched ahead with `peek`, so even an unread one is
// prefetched (`prefetchBody`) without changing its state.
import * as actions from "./actions"
import type { FolderCount, MailAccount, MailFolder, MailMessage, MailPage, Thread } from "./types"

export interface ListSnap {
  hasMore: boolean
  threads: Thread[]
}

const LISTS = 40
const BODIES = 20

const lists = new Map<string, ListSnap>()
const folderMemo = new Map<string, MailFolder[]>()
const countMemo = new Map<string, FolderCount[]>()
const bodies = new Map<string, MailMessage>()
const inflight = new Set<string>()
let accountsMemo: MailAccount[] | null = null

/** A Map used as an LRU: a hit moves to the end, the oldest leaves past `max`. */
function touch<V>(m: Map<string, V>, k: string, v: V, max: number) {
  m.delete(k)
  m.set(k, v)
  if (m.size > max) m.delete(m.keys().next().value as string)
}

export const listKey = (sources: { address: string; folder: string }[], query: string, page: number, filtered: boolean) =>
  `${sources.map((s) => `${s.address}\u0000${s.folder}`).join("|")}\u0001${query}\u0001${filtered ? "f" : page}`

export const getList = (k: string): ListSnap | null => lists.get(k) ?? null
export const putList = (k: string, v: ListSnap) => touch(lists, k, v, LISTS)

export const getAccounts = (): MailAccount[] | null => accountsMemo
export const putAccounts = (a: MailAccount[]) => {
  accountsMemo = a
}

export const getFolders = (address: string): MailFolder[] | null => folderMemo.get(address) ?? null
export const putFolders = (address: string, f: MailFolder[]) => void folderMemo.set(address, f)
export const getCounts = (address: string): FolderCount[] | null => countMemo.get(address) ?? null
export const putCounts = (address: string, c: FolderCount[]) => void countMemo.set(address, c)

/** Every folder list / count list held so far, by address (the first paint of the mailbox pane). */
export const allFolders = (): Record<string, MailFolder[]> => Object.fromEntries(folderMemo)
export const allCounts = (): Record<string, FolderCount[]> => Object.fromEntries(countMemo)

const bodyKey = (address: string, folder: string, uid: number, remote: boolean) => `${address}\u0000${folder}\u0000${uid}\u0000${remote ? 1 : 0}`

export const getBody = (address: string, folder: string, uid: number, remote = false): MailMessage | null => {
  const k = bodyKey(address, folder, uid, remote)
  const v = bodies.get(k)
  if (v) touch(bodies, k, v, BODIES)
  return v ?? null
}
export const putBody = (address: string, folder: string, uid: number, remote: boolean, m: MailMessage) => touch(bodies, bodyKey(address, folder, uid, remote), m, BODIES)

/** Warms the body cache for a message that is already seen (reading it changes nothing on the server). */
export function prefetchBody(address: string, folder: string, uid: number, seen: boolean): void {
  const k = bodyKey(address, folder, uid, false)
  if (bodies.has(k) || inflight.has(k)) return
  inflight.add(k)
  // `peek`: an unread message is fetched without being marked seen; opening it marks it.
  actions
    .mailRead(address, folder, uid, false, !seen)
    .then((m) => putBody(address, folder, uid, false, m))
    .catch(() => {})
    .finally(() => inflight.delete(k))
}

/** What rust kept on disk for a folder's first page, if the build has it (`mailCached`); null otherwise. */
export interface Disk {
  page: MailPage
  folders?: MailFolder[]
  counts?: FolderCount[]
  savedAt: number
}
export async function diskPage(address: string, folder: string): Promise<Disk | null> {
  try {
    const r = await actions.mailCached(address, folder)
    if (!r) return null
    return { page: r.rows, folders: r.folders ?? undefined, counts: r.counts ?? undefined, savedAt: r.savedAt }
  } catch {
    return null
  }
}
