// messages — which folders the list reads, and the count line over them. Plain functions over what the page already holds.
import type { Source } from "./list"
import { countOf, folderByRole, type AllFolder } from "./route"
import type { FolderCount, MailAccount, MailFolder } from "./types"

/** The folders to read: every connected mailbox's folder of the open role in the merged lists, else the one open folder. */
export function sourcesOf(p: {
  accounts: MailAccount[] | null
  allBox: boolean
  connectedList: string[]
  picked: string | null
  foldersMap: Record<string, MailFolder[]>
  allFolder: AllFolder | null
  connected: boolean
  address: string | null
  folder: string
}): Source[] {
  const { accounts, allBox, connectedList, picked, foldersMap, allFolder, connected, address, folder } = p
  return !accounts
    ? []
    : allBox
      ? connectedList.filter((a) => !picked || a === picked).flatMap((a) => {
          const name = foldersMap[a] && folderByRole(foldersMap[a], allFolder!)
          return name ? [{ address: a, folder: name }] : []
        })
      : connected
        ? [{ address: address!, folder }]
        : []
}

interface Sum {
  total: number
  unseen: number
  any: boolean
}

/** The messages and unread over the sources, and whether any of their counts is known yet. */
export function sumOf(sources: Source[], counts: Record<string, FolderCount[]>): Sum {
  return sources.reduce<Sum>(
    (n, s) => {
      const c = countOf(counts[s.address], s.folder)
      return c ? { total: n.total + c.total, unseen: n.unseen + c.unseen, any: true } : n
    },
    { total: 0, unseen: 0, any: false },
  )
}
