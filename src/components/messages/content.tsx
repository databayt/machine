"use client"

// `/messages/` — the company mailboxes in the app, laid out like Apple Mail: the mailbox pane (the six
// generic folders with unread counts summed over every account, and the Office: Calendar, Notes,
// Contacts, the accounts, today's events), the list, and the reader with its toolbar. The folder lives in
// the address (`?box=all&folder=archive`; no box is the merged Inbox, and an old `?box=hi&folder=Archive`
// still opens that one mailbox's folder) and so does the open message (`&uid=5`), so a refresh keeps it. Below `lg` one pane shows at a time. A mailbox that is not connected
// shows a small connect form (the password is checked with the mail server and kept in the OS store; it
// never comes back to this page). New mail arrives as an event from rust's IDLE watcher. Subjects and
// bodies render dir="auto" so Arabic reads right-to-left.
// The mailbox pill (All, hi@, sales@) is owned here, remembered in localStorage: it narrows the merged
// lists' sources, the count line, the sidebar's sums and the sender of a new message. The toolbar's full
// screen button lifts the three panes over the app's own sidebar and menu button (lg and up; Esc leaves).
import { useRouter, useSearchParams } from "next/navigation"
import { useCallback, useEffect, useState } from "react"

import { cn } from "@/lib/utils"
import type { Locale } from "@/components/local/config"

import { tr } from "../chat/config"
import { useDepartment } from "../menu/use-department"
import { OpenInMachine, useInMachine } from "../shell/content"
import { PageShell } from "../shell/page"
import { mailAccounts, mailDraft } from "./actions"
import { copy, type Text } from "./config"
import { MailList } from "./list"
import { getAccounts, putAccounts } from "./memo"
import { ListPlaceholder } from "./list-placeholder"
import { Mailboxes, useMailboxes } from "./mailboxes"
import {
  addressOfBox,
  ALL_FOLDERS,
  allFolderOf,
  allQuery,
  boxOf,
  defaultMailbox,
  escLeavesFull,
  folderFromParam,
  isAllBox,
  mailQuery,
  onlyMailbox,
  pickedMailbox,
  rowKey,
  type Selection,
  selectionOf,
} from "./route"
import { countLine, errorText, folderLabel, stampText } from "./words"
import MailLoading from "./loading"
import { type Compose, MessagePane } from "./pane"
import { BOX_KEY, remember, remembered } from "./remember"
import type { DraftKind } from "./reader"
import { sourcesOf, sumOf } from "./sources"
import { useMailContext } from "./use-mail-context"
import { COL } from "./styles"
import { type FullProps, type SearchProps } from "./toolbar"
import type { Draft, MailAccount, MailFolder, MailMessage, Thread } from "./types"
import { onNewMail } from "./unread"
const INBOX_ONLY: MailFolder[] = [{ name: "INBOX", label: "INBOX", role: "inbox" }]

export default function Messages({ lang }: { lang: Locale }): React.JSX.Element | null {
  const isAr = lang === "ar"
  const t = tr(isAr)
  const inApp = useInMachine()
  const { dept } = useDepartment()
  const params = useSearchParams()
  const router = useRouter()
  const [accounts, setAccounts] = useState<MailAccount[] | null>(getAccounts)
  // Why the accounts could not be read (null: they were, or not yet); the empty lists say it instead of staying blank.
  const [accountsError, setAccountsError] = useState<Text | null>(null)
  const [compose, setCompose] = useState<Compose | null>(null)
  const [connecting, setConnecting] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [tick, setTick] = useState(0)
  const [typed, setTyped] = useState("")
  const [query, setQuery] = useState("")
  const [loaded, setLoaded] = useState<Thread[]>([])
  // The mailbox pane: collapsible on `lg`; below it, one pane at a time.
  const [collapsed, setCollapsed] = useState(false)
  const [mobileBoxes, setMobileBoxes] = useState(false)
  // The mailbox pill: "all", or a `box` id; a remembered pick that is not connected counts as All.
  const [box, setBox] = useState(() => remembered(BOX_KEY))
  const [full, setFull] = useState(false)

  // No box is the merged Inbox; an old `?box=hi&folder=X` link still opens that one mailbox's folder.
  const allBox = !params.get("box")?.trim() || isAllBox(params.get("box"))
  const allFolder = allBox ? allFolderOf(params.get("folder")) : null
  const address = allBox ? null : (addressOfBox(params.get("box")) ?? defaultMailbox(dept))
  const { folders: foldersMap, counts } = useMailboxes(accounts, tick)
  const myFolders = address ? (foldersMap[address] ?? null) : null
  const folder = address ? (myFolders ? folderFromParam(params.get("folder"), myFolders) : params.get("folder")?.trim() || "INBOX") : ""
  const account = accounts?.find((a) => a.address === address)
  const connected = !!account?.connected
  const connectedList = (accounts ?? []).filter((a) => a.connected).map((a) => a.address)
  const mail = useMailContext(connectedList, dept)
  // The mailbox the lists and counts narrow to: the pill's pick, or the one an old single-mailbox link opened.
  const picked = allBox ? pickedMailbox(box, accounts ? connectedList : null) : address

  const loadAccounts = useCallback(
    () =>
      mailAccounts()
        .then((a) => {
          putAccounts(a)
          setAccounts(a)
          setAccountsError(null)
        })
        .catch((e) => {
          setAccountsError(errorText(e))
          setAccounts([])
        }),
    [],
  )
  useEffect(() => {
    if (inApp) void loadAccounts()
  }, [inApp, loadAccounts])

  // The sidebar or the mailbox pane picked another mailbox or folder: a fresh list.
  useEffect(() => {
    setCompose(null)
    setConnecting(null)
    setNotice(null)
    setTyped("")
    setQuery("")
    setMobileBoxes(false)
  }, [address, folder, allFolder])

  // Esc leaves full screen, unless a menu, popover or dialog already took it. It listens first (capture) and
  // marks the key handled, so the shell's own Esc (back to Home) does not also fire.
  useEffect(() => {
    if (!full) return
    const onKey = (e: KeyboardEvent) => {
      const overlay = !!document.querySelector('[data-radix-popper-content-wrapper], [role="dialog"], [role="menu"]')
      if (!escLeavesFull(e, overlay)) return
      e.preventDefault()
      setFull(false)
    }
    window.addEventListener("keydown", onKey, true)
    return () => window.removeEventListener("keydown", onKey, true)
  }, [full])

  // New mail in any mailbox: the list and the counts ask again.
  useEffect(() => onNewMail(() => setTick((n) => n + 1)), [])

  // What the address says is open.
  const sel = selectionOf(params)
  const selAddress = allBox ? addressOfBox(sel?.box) : address
  const selFolder = allBox ? (sel?.folder ?? null) : folder
  const selected = sel && selAddress && selFolder ? { address: selAddress, folder: selFolder, uid: sel.uid } : null
  const thread = selected ? (loaded.find((th) => th.items.some((m) => rowKey(m.address, m.folder, m.uid) === rowKey(selected.address, selected.folder, selected.uid)))?.items ?? []) : []

  const hrefFor = (s: Selection | null) => `/${lang}/messages/${allBox ? allQuery(allFolder, s) : mailQuery(address!, folder, s)}`
  const selection = (a: string, f: string, uid: number): Selection => (allBox ? { uid, box: boxOf(a), folder: f } : { uid })
  const close = () => router.replace(hrefFor(null))
  const changed = useCallback(() => setTick((n) => n + 1), [])

  if (inApp === null) return <MailLoading />
  if (!inApp)
    return (
      <PageShell title={t(copy.title)}>
        <OpenInMachine lang={lang} />
      </PageShell>
    )

  // Which mailbox a new message leaves from: the open one, else the department's own when connected, else the first connected.
  const own = defaultMailbox(dept)
  const sender = address && connected ? address : picked && connectedList.includes(picked) ? picked : connectedList.includes(own) ? own : (connectedList[0] ?? null)
  const startCompose = (draft: Draft, from: string, reply?: { uid: number; folder: string }) => {
    setNotice(null)
    setCompose({
      id: Date.now(),
      address: from,
      draft,
      inReplyTo: reply?.uid,
      inReplyFolder: reply?.folder,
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
  const here = (myFolders ?? INBOX_ONLY).find((f) => f.name === folder)
  const role = allBox ? allFolder! : (here?.role ?? "other")
  const title = allBox ? t(copy[allFolder!]) : here ? folderLabel(here, lang) : folder
  const connectFor = connecting ?? (!allBox && accounts && !connected ? address : null)
  const reading = !!compose || !!selected || !!connecting

  const fullProps: FullProps = { on: full, onToggle: () => setFull((v) => !v) }

  // The pill's pick is a source choice. An old single-mailbox link goes to the merged view of the same
  // folder role with the new pick; the open message closes when it belongs to another mailbox.
  function pickBox(key: string | null) {
    const next = key ?? "all"
    setBox(next)
    remember(BOX_KEY, next)
    if (!allBox) router.replace(`/${lang}/messages/${allQuery(role)}`)
    else if (selected && key && selected.address !== addressOfBox(key)) close()
  }

  function back() {
    if (compose) setCompose(null)
    else if (connecting) setConnecting(null)
    else close()
  }

  return (
    <PageShell fill title={t(copy.title)}>
      {/* Full screen is the same box turned `fixed` (never another tree), so a message opening neither leaves it nor remounts the list. Menus and popovers portal to body at z-50, under the app's menu button (z-60), so while it is on their wrappers rise above this layer. */}
      {full && <style>{"[data-radix-popper-content-wrapper]{z-index:110 !important}"}</style>}
      <div className={cn("border-border/60 flex min-h-0 flex-1 overflow-hidden lg:border-t", full && "bg-background lg:fixed lg:inset-0 lg:z-[100] lg:border-t-0 lg:pt-[env(safe-area-inset-top)]")}>
        <aside className={cn("bg-muted/40 border-border/60 min-h-0 w-full shrink-0 flex-col border-e", COL.side, mobileBoxes ? "flex" : "hidden", collapsed ? "lg:hidden" : "lg:flex")}>
          <Mailboxes
            lang={lang}
            accounts={accounts}
            folders={onlyMailbox(foldersMap, picked)}
            counts={onlyMailbox(counts, picked)}
            current={ALL_FOLDERS.find((r) => r === role) ?? null}
            onBack={() => setMobileBoxes(false)}
          />
        </aside>

        <section aria-label={title} className={cn("border-border/60 min-h-0 w-full shrink-0 flex-col border-e lg:flex", COL.list, mobileBoxes || reading ? "hidden" : "flex")}>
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
            onBox={pickBox}
            selected={selected}
            notice={notice}
            placeholder={<ListPlaceholder lang={lang} accounts={accounts} accountsError={accountsError} showConnect={!allBox && !connected} onConnect={() => setConnecting(address)} />}
            search={search}
            onToggleBoxes={() => {
              setCollapsed((c) => !c)
              setMobileBoxes(true)
            }}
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
          onComposeDone={(filed) => {
            setNotice(filed === undefined ? null : t(filed ? copy.sentOk : copy.notFiled))
            setCompose(null)
            changed()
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
          onOpen={(uid) => selected && router.push(hrefFor(selection(selected.address, selected.folder, uid)))}
        />
      </div>
    </PageShell>
  )
}
