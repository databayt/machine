"use client"

// `/messages/` — the company mailboxes in the app. Bare: no title, no toolbar. The sidebar tree holds the
// mailbox (hi@ / sales@) and its folders; this page is a searchable list of conversations; a message opens in the
// same place (Back returns), the composer swaps in for a reply or a new message. The mailbox and the
// folder live in the address: `?box=hi&folder=Archive`. A mailbox that is not connected shows a small
// connect form instead (the password is checked with the mail server and kept in the OS store; it never
// comes back to this page). New mail arrives as an event from rust's IDLE watcher. Subjects and bodies
// render dir="auto" so Arabic reads right-to-left.
import { useSearchParams } from "next/navigation"
import { SquarePen } from "lucide-react"
import { useCallback, useEffect, useState } from "react"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import type { Locale } from "@/components/local/config"

import { tr } from "../chat/config"
import { useDepartment } from "../menu/use-department"
import { OpenInMachine, useInMachine } from "../shell/content"
import { OfficeCrumbs } from "../office/crumbs"
import { PageShell } from "../shell/page"
import { mailAccounts, mailConnect, mailDisconnect, mailFolders } from "./actions"
import { Composer } from "./composer"
import { copy } from "./config"
import { MailList } from "./list"
import { addressOfBox, defaultMailbox, errorCode, errorText, folderFromParam, replyDraft, roleOf } from "./pure"
import { Reader } from "./reader"
import type { MailAccount, MailFolder, MailSummary } from "./types"
import { onNewMail, refreshMail } from "./unread"

type View =
  | { kind: "list" }
  | { kind: "read"; uid: number; thread: MailSummary[] }
  | { kind: "compose"; draft: { to: string; subject: string; body: string }; inReplyTo?: number; inReplyFolder?: string }

const INBOX_ONLY: MailFolder[] = [{ name: "INBOX", label: "INBOX", role: "inbox" }]

export default function Messages({ lang }: { lang: Locale }): React.JSX.Element | null {
  const isAr = lang === "ar"
  const t = tr(isAr)
  const inApp = useInMachine()
  const { dept } = useDepartment()
  const params = useSearchParams()
  const [accounts, setAccounts] = useState<MailAccount[] | null>(null)
  const [folders, setFolders] = useState<MailFolder[] | null>(null)
  const [view, setView] = useState<View>({ kind: "list" })
  const [notice, setNotice] = useState<string | null>(null)
  const [tick, setTick] = useState(0)

  const address = addressOfBox(params.get("box")) ?? defaultMailbox(dept)
  const folder = folders ? folderFromParam(params.get("folder"), folders) : params.get("folder")?.trim() || "INBOX"
  const account = accounts?.find((a) => a.address === address)
  const connected = !!account?.connected

  const loadAccounts = useCallback(() => mailAccounts().then(setAccounts).catch(() => setAccounts([])), [])
  useEffect(() => {
    if (inApp) void loadAccounts()
  }, [inApp, loadAccounts])

  // The folders of the open mailbox.
  useEffect(() => {
    if (!inApp || !connected) return
    let live = true
    setFolders(null)
    mailFolders(address)
      .then((f) => live && setFolders(f.length ? f : INBOX_ONLY))
      .catch(() => live && setFolders(INBOX_ONLY))
    return () => {
      live = false
    }
  }, [inApp, connected, address])

  // The sidebar picked another mailbox or folder: back to its list.
  useEffect(() => {
    setView({ kind: "list" })
    setNotice(null)
  }, [address, folder])

  // New mail in the open mailbox: the list asks again.
  useEffect(() => onNewMail((a) => (!a || a === address) && setTick((n) => n + 1)), [address])

  if (inApp === null) return null
  if (!inApp)
    return (
      <PageShell title={t(copy.title)}>
        <OpenInMachine lang={lang} />
      </PageShell>
    )

  const role = roleOf(folders ?? INBOX_ONLY, folder)
  return (
    <PageShell crumbs={<OfficeCrumbs lang={lang} />} title={t(copy.title)} className="max-w-3xl gap-4">
      {connected && view.kind === "list" && (
        <div className="flex justify-end">
          <Button size="icon" variant="ghost" aria-label={t(copy.newMessage)} title={t(copy.newMessage)} onClick={() => setView({ kind: "compose", draft: { to: "", subject: "", body: "" } })}>
            <SquarePen />
          </Button>
        </div>
      )}

      {notice && view.kind === "list" && (
        <p role="status" className="text-muted-foreground text-sm">
          {notice}
        </p>
      )}

      {accounts === null ? (
        <p className="text-muted-foreground text-sm">{t(copy.loading)}</p>
      ) : !connected ? (
        <ConnectForm key={address} address={address} isAr={isAr} onDone={loadAccounts} />
      ) : view.kind === "compose" ? (
        <Composer
          key={`${address}:${view.inReplyTo ?? "new"}`}
          address={address}
          isAr={isAr}
          draft={view.draft}
          inReplyTo={view.inReplyTo}
          inReplyFolder={view.inReplyFolder}
          onClose={(filed) => {
            setNotice(filed === undefined ? null : t(filed ? copy.sentOk : copy.notFiled))
            setView({ kind: "list" })
          }}
        />
      ) : view.kind === "read" ? (
        <Reader
          address={address}
          folder={folder}
          folders={folders ?? INBOX_ONLY}
          uid={view.uid}
          thread={view.thread}
          lang={lang}
          onBack={() => {
            setView({ kind: "list" })
            setTick((n) => n + 1)
          }}
          onReply={(m) => setView({ kind: "compose", draft: replyDraft(m), inReplyTo: m.uid, inReplyFolder: folder })}
          onOpen={(uid) => setView({ ...view, uid })}
        />
      ) : (
        <>
          <MailList
            address={address}
            folder={folder}
            isSent={role === "sent" || role === "drafts"}
            lang={lang}
            tick={tick}
            onOpen={(uid, thread) => setView({ kind: "read", uid, thread })}
            onDisconnect={() => void mailDisconnect(address).finally(() => { refreshMail(); void loadAccounts() })}
          />
        </>
      )}
    </PageShell>
  )
}

function ConnectForm({ address, isAr, onDone }: { address: string; isAr: boolean; onDone: () => void }) {
  const t = tr(isAr)
  const [password, setPassword] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (!password || busy) return
    setBusy(true)
    setError(null)
    try {
      await mailConnect(address, password)
      setPassword("")
      refreshMail()
      onDone()
    } catch (err) {
      setError(t(errorText(err)))
      if (errorCode(err) !== "bad_password") setPassword("")
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={submit} className="flex max-w-md flex-col gap-3">
      <p className="text-muted-foreground text-sm">{t(copy.connectLead)}</p>
      <label className="flex flex-col gap-1.5 text-sm">
        <span className="font-medium" dir="ltr">
          {address}
        </span>
        <Input
          type="password"
          autoComplete="off"
          spellCheck={false}
          dir="ltr"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder={t(copy.password)}
          aria-label={t(copy.password)}
        />
      </label>
      {error && (
        <p role="alert" className="text-destructive text-sm">
          {error}
        </p>
      )}
      <Button type="submit" disabled={!password || busy} className="self-start">
        {busy ? t(copy.connecting) : t(copy.connect)}
      </Button>
    </form>
  )
}
