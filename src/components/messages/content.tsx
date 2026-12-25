"use client"

// `/messages/` — the company mailboxes, laid out like Apple Mail. The mailbox column is the office layout's
// (office/shell.tsx, fixed while the office screens change); this page draws the list and the reader beside it.
// The folder lives in the address (`?box=all&folder=archive`; no box is the merged Inbox, and an old
// `?box=hi&folder=Archive` still opens that one mailbox's folder) and so does the open message (`&uid=5`), so a
// refresh keeps it. Below `lg` one pane shows at a time. A mailbox that is not connected shows a small connect
// form (the password is checked with the mail server and kept in the OS store; it never comes back to this page).
// Subjects and bodies render dir="auto" so Arabic reads right-to-left. The mailbox pill (All, hi@, sales@) lives
// in the office state, remembered: it narrows the merged lists' sources, the count line, the column's sums and
// the sender of a new message. The toolbar's full screen button lifts the office over the app's own sidebar.
import { useRouter, useSearchParams } from "next/navigation"
import { useEffect, useState } from "react"

import { cn } from "@/lib/utils"
import type { Locale } from "@/components/local/config"

import { tr } from "../chat/config"
import { useDepartment } from "../menu/use-department"
import { useOffice } from "../office/state"
import { mailDraft, mailDraftEdit } from "./actions"
import { copy } from "./config"
import { MailList } from "./list"
import { ListPlaceholder } from "./list-placeholder"
import {
  addressOfBox,
  ALL_FOLDERS,
  allFolderOf,
  allQuery,
  boxOf,
  defaultMailbox,
  folderFromParam,
  isAllBox,
  mailQuery,
  offeredMailboxes,
  pickedMailbox,
  rowKey,
  type Selection,
  selectionOf,
} from "./route"
import { countLine, errorText, folderLabel, sentNotice, stampText } from "./words"
import MailLoading from "./loading"
import { type Compose, MessagePane } from "./pane"
import type { DraftKind } from "./reader"
import { sourcesOf, sumOf } from "./sources"
import { useMailContext } from "./use-mail-context"
import { COL } from "./styles"
import { type FullProps, type SearchProps } from "./toolbar"
import type { Draft, MailFolder, MailMessage, Replace, Thread } from "./types"
const INBOX_ONLY: MailFolder[] = [{ name: "INBOX", label: "INBOX", role: "inbox" }]

export default function Messages({ lang }: { lang: Locale }): React.JSX.Element | null {
  const isAr = lang === "ar"
  const t = tr(isAr)
  const office = useOffice()
  const { inApp, accounts, accountsError, loadAccounts, connectedList, counts, tick, box } = office
  const foldersMap = office.folders
  const { dept } = useDepartment()
  const params = useSearchParams()
  const router = useRouter()
  const [compose, setCompose] = useState<Compose | null>(null)
  const [connecting, setConnecting] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [typed, setTyped] = useState("")
  const [query, setQuery] = useState("")
  const [loaded, setLoaded] = useState<Thread[]>([])

  // No box is the merged Inbox; an old `?box=hi&folder=X` link still opens that one mailbox's folder.
  const allBox = !params.get("box")?.trim() || isAllBox(params.get("box"))
  const allFolder = allBox ? allFolderOf(params.get("folder")) : null
  const address = allBox ? null : (addressOfBox(params.get("box")) ?? defaultMailbox(dept))
  const myFolders = address ? (foldersMap[address] ?? null) : null
  const folder = address ? (myFolders ? folderFromParam(params.get("folder"), myFolders) : params.get("folder")?.trim() || "INBOX") : ""
  const account = accounts?.find((a) => a.address === address)
  const connected = !!account?.connected
  const mail = useMailContext(connectedList, dept)
  // The mailbox the lists and counts narrow to: the pill's pick, or the one an old single-mailbox link opened.
  const picked = allBox ? pickedMailbox(box, accounts ? connectedList : null) : address
  const here = (myFolders ?? INBOX_ONLY).find((f) => f.name === folder)
  const role = allBox ? allFolder! : (here?.role ?? "other")
  const current = ALL_FOLDERS.find((r) => r === role) ?? null

  // The fixed mailbox column marks this folder and sums over this pick; leaving mail clears it.
  const { setMailView } = office
  useEffect(() => setMailView({ picked, current }), [setMailView, picked, current])
  useEffect(() => () => setMailView(null), [setMailView])

  // The sidebar or the mailbox pane picked another mailbox or folder: a fresh list.
  useEffect(() => {
    setCompose(null)
    setConnecting(null)
    setNotice(null)
    setTyped("")
    setQuery("")
  }, [address, folder, allFolder])

  // What the address says is open.
  const sel = selectionOf(params)
  const selAddress = allBox ? addressOfBox(sel?.box) : address
  const selFolder = allBox ? (sel?.folder ?? null) : folder
  const selected = sel && selAddress && selFolder ? { address: selAddress, folder: selFolder, uid: sel.uid } : null
  const thread = selected ? (loaded.find((th) => th.items.some((m) => rowKey(m.address, m.folder, m.uid) === rowKey(selected.address, selected.folder, selected.uid)))?.items ?? []) : []

  const hrefFor = (s: Selection | null) => `/${lang}/messages/${allBox ? allQuery(allFolder, s) : mailQuery(address!, folder, s)}`
  const selection = (a: string, f: string, uid: number): Selection => (allBox ? { uid, box: boxOf(a), folder: f } : { uid })
  const close = () => router.replace(hrefFor(null))
  const changed = office.bump

  if (!inApp) return <MailLoading />

  // Which mailbox a new message leaves from: the open one, else the department's own when connected, else the first connected.
  const own = defaultMailbox(dept)
  const sender = address && connected ? address : picked && connectedList.includes(picked) ? picked : connectedList.includes(own) ? own : (connectedList[0] ?? null)
  const startCompose = (draft: Draft, from: string, reply?: { uid: number; folder: string }, replace?: Replace) => {
    setNotice(null)
    setCompose({
      id: Date.now(),
      address: from,
      draft,
      inReplyTo: reply?.uid,
      inReplyFolder: reply?.folder,
      replace,
    })
  }
  const newMessage = () => (sender ? startCompose({ to: "", subject: "", body: "" }, sender) : setConnecting(address ?? defaultMailbox(dept)))
  const draftFrom = async (kind: DraftKind, m: MailMessage) => {
    if (!selected) return
    // Rust writes the draft; the date it quotes is formatted here, in the viewer's own zone.
    const draft = await mailDraft(kind, m, selected.address, stampText(m.date)).catch(() => null)
    if (!draft) {
      setNotice(t(copy.errors.failed))
      return
    }
    startCompose(draft, selected.address, kind === "forward" ? undefined : { uid: selected.uid, folder: selected.folder })
  }

  // A message in Drafts opens in the composer; rust names the server draft, and sending deletes it.
  const editDraft = async () => {
    if (!selected) return
    try {
      const open = await mailDraftEdit(selected.address, selected.folder, selected.uid)
      startCompose(open.draft, selected.address, undefined, open.replace)
    } catch (e) {
      setNotice(t(errorText(e)))
    }
  }

  const search: SearchProps = {
    typed,
    active: !!query,
    onTyped: setTyped,
    onSubmit: () => setQuery(typed.trim()),
    onClear: () => {
      setTyped("")
      setQuery("")
    },
  }

  const sources = sourcesOf({
    accounts,
    allBox,
    connectedList,
    picked,
    foldersMap,
    allFolder,
    connected,
    address,
    folder,
  })
  const sum = sumOf(sources, counts)
  const title = allBox ? t(copy[allFolder!]) : here ? folderLabel(here, lang) : folder
  const connectFor = connecting ?? (!allBox && accounts && !connected ? address : null)
  const reading = !!compose || !!selected || !!connecting

  const fullProps: FullProps = { on: office.full, onToggle: () => office.setFull((v) => !v) }

  // The pill's pick is a source choice. An old single-mailbox link goes to the merged view of the same
  // folder role with the new pick; the open message closes when it belongs to another mailbox.
  function pickBox(key: string | null) {
    const next = key ?? "all"
    office.setBox(next)
    if (!allBox) router.replace(`/${lang}/messages/${allQuery(role)}`)
    else if (selected && key && selected.address !== addressOfBox(key)) close()
  }

  function back() {
    if (compose) setCompose(null)
    else if (connecting) setConnecting(null)
    else close()
  }

  return (
    <>
        <section aria-label={title} className={cn("border-border/60 min-h-0 w-full shrink-0 flex-col border-e lg:flex", COL.list, reading ? "hidden" : "flex")}>
          <MailList
            lang={lang}
            sources={sources}
            query={query}
            tick={tick}
            title={title}
            countText={sum.any ? countLine(sum.total, sum.unseen, lang) : null}
            role={role}
            isSent={role === "sent" || role === "drafts"}
            mail={mail}
            showBox={allBox && !picked}
            box={picked ? boxOf(picked) : null}
            boxes={offeredMailboxes(connectedList)}
            onBox={pickBox}
            selected={selected}
            notice={notice}
            placeholder={<ListPlaceholder lang={lang} accounts={accounts} accountsError={accountsError} showConnect={!allBox && !connected} onConnect={() => setConnecting(address)} />}
            onToggleBoxes={office.toggleBoxes}
            onCompose={newMessage}
            onOpen={(row) => {
              setCompose(null)
              router.push(hrefFor(selection(row.address, row.folder, row.uid)))
            }}
            onThreads={setLoaded}
          />
        </section>

        <MessagePane
          lang={lang}
          reading={reading}
          compose={compose}
          connectFor={connectFor}
          selected={selected}
          folders={selected ? foldersMap[selected.address] : undefined}
          thread={thread}
          search={search}
          full={fullProps}
          onBack={back}
          onCompose={newMessage}
          onComposeDone={(done) => {
            const drafted = compose?.replace
            setNotice(done === undefined ? null : t(sentNotice(done, !!drafted)))
            setCompose(null)
            changed()
            // The draft is gone from the server: the address still names it, and a read of it would fail.
            if (done && drafted && !done.draftKept && selected?.folder === drafted.folder && selected.uid === drafted.uid) close()
          }}
          onConnected={() => {
            setConnecting(null)
            void loadAccounts()
          }}
          onClose={() => {
            changed()
            close()
          }}
          onChanged={changed}
          onDraft={draftFrom}
          onEdit={() => void editDraft()}
          onOpen={(uid) => selected && router.push(hrefFor(selection(selected.address, selected.folder, uid)))}
        />
    </>
  )
}
