"use client"

// `/messages/` — the company mailboxes in the app. Bare: no title, no toolbar. One mailbox switcher
// (hi@ / sales@) and Inbox / Sent over a list; a message opens in the same place (Back returns), the
// composer swaps in for a reply or a new message. A mailbox that is not connected shows a small connect
// form instead (the password is checked with the mail server and kept in the OS store; it never comes
// back to this page). Subjects and bodies render dir="auto" so Arabic reads right-to-left.
import { useCallback, useEffect, useState } from "react"

import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import type { Locale } from "@/components/local/config"

import { tr } from "../chat/config"
import { useDepartment } from "../menu/use-department"
import { OpenInMachine, useInMachine } from "../shell/content"
import { PageShell } from "../shell/page"
import { mailAccounts, mailConnect, mailDisconnect, mailList, mailRead, mailSend } from "./actions"
import { copy, MAILBOXES } from "./config"
import { defaultMailbox, errorCode, errorText, replyDraft, sizeText, splitAddresses, whenShort, who } from "./pure"
import type { Folder, MailAccount, MailMessage, MailPage } from "./types"
import { refreshMail } from "./unread"

type View =
  | { kind: "list" }
  | { kind: "read"; uid: number }
  | { kind: "compose"; draft: { to: string; subject: string; body: string }; inReplyTo?: number }

const pill = (on: boolean) =>
  cn(
    "min-h-9 rounded-full px-4 text-sm font-medium transition-colors",
    on ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
  )
const field =
  "dark:bg-input/30 border-input w-full rounded-md border bg-transparent px-3 py-2 text-base shadow-xs outline-none focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px] md:text-sm"

export default function Messages({ lang }: { lang: Locale }): React.JSX.Element | null {
  const isAr = lang === "ar"
  const t = tr(isAr)
  const inApp = useInMachine()
  const { dept } = useDepartment()
  const [accounts, setAccounts] = useState<MailAccount[] | null>(null)
  const [chosen, setChosen] = useState<string | null>(null)
  const [folder, setFolder] = useState<Folder>("INBOX")
  const [view, setView] = useState<View>({ kind: "list" })
  const [notice, setNotice] = useState<string | null>(null)

  const address = chosen ?? defaultMailbox(dept)
  const account = accounts?.find((a) => a.address === address)

  const loadAccounts = useCallback(() => mailAccounts().then(setAccounts).catch(() => setAccounts([])), [])
  useEffect(() => {
    if (inApp) void loadAccounts()
  }, [inApp, loadAccounts])

  if (inApp === null) return null
  if (!inApp)
    return (
      <PageShell title={t(copy.title)}>
        <OpenInMachine lang={lang} />
      </PageShell>
    )

  function pick(next: string) {
    setChosen(next)
    setNotice(null)
    setView({ kind: "list" })
  }

  return (
    <PageShell title={t(copy.title)} className="max-w-3xl gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div role="radiogroup" aria-label={t(copy.title)} className="bg-muted flex gap-1 rounded-full p-1">
          {MAILBOXES.map((m) => (
            <button
              key={m.address}
              type="button"
              role="radio"
              aria-checked={address === m.address}
              onClick={() => pick(m.address)}
              className={pill(address === m.address)}
              dir="ltr"
            >
              {m.address}
            </button>
          ))}
        </div>
        {account?.connected && view.kind === "list" && (
          <Button size="sm" onClick={() => setView({ kind: "compose", draft: { to: "", subject: "", body: "" } })}>
            {t(copy.newMessage)}
          </Button>
        )}
      </div>

      {notice && view.kind === "list" && (
        <p role="status" className="text-muted-foreground text-sm">
          {notice}
        </p>
      )}

      {accounts === null ? (
        <p className="text-muted-foreground text-sm">{t(copy.loading)}</p>
      ) : !account?.connected ? (
        <ConnectForm key={address} address={address} isAr={isAr} onDone={loadAccounts} />
      ) : view.kind === "compose" ? (
        <Composer
          key={`${address}:${view.inReplyTo ?? "new"}`}
          address={address}
          isAr={isAr}
          draft={view.draft}
          inReplyTo={view.inReplyTo}
          onClose={(filed) => {
            setNotice(filed === undefined ? null : t(filed ? copy.sentOk : copy.notFiled))
            setView({ kind: "list" })
          }}
        />
      ) : view.kind === "read" ? (
        <Reader
          address={address}
          folder={folder}
          uid={view.uid}
          lang={lang}
          onBack={() => setView({ kind: "list" })}
          onReply={(m) => setView({ kind: "compose", draft: replyDraft(m), inReplyTo: folder === "INBOX" ? m.uid : undefined })}
        />
      ) : (
        <Folders
          address={address}
          folder={folder}
          lang={lang}
          onFolder={setFolder}
          onOpen={(uid) => setView({ kind: "read", uid })}
          onDisconnect={() => void mailDisconnect(address).finally(() => { refreshMail(); void loadAccounts() })}
        />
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

function Folders({
  address,
  folder,
  lang,
  onFolder,
  onOpen,
  onDisconnect,
}: {
  address: string
  folder: Folder
  lang: Locale
  onFolder: (f: Folder) => void
  onOpen: (uid: number) => void
  onDisconnect: () => void
}) {
  const isAr = lang === "ar"
  const t = tr(isAr)
  const [page, setPage] = useState(0)
  const [data, setData] = useState<MailPage | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let live = true
    setData(null)
    setError(null)
    mailList(address, folder, page)
      .then((p) => live && setData(p))
      .catch((e) => live && setError(t(errorText(e))))
    return () => {
      live = false
    }
    // `t` changes only with the language, which re-renders the page anyway.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [address, folder, page])

  const now = Date.now()
  return (
    <div className="flex flex-col gap-3">
      <div role="radiogroup" aria-label={t(copy.inbox)} className="flex gap-1">
        {(["INBOX", "Sent"] as const).map((f) => (
          <button
            key={f}
            type="button"
            role="radio"
            aria-checked={folder === f}
            onClick={() => {
              setPage(0)
              onFolder(f)
            }}
            className={cn(
              "min-h-9 rounded-full px-3 text-sm font-medium transition-colors",
              folder === f ? "text-foreground" : "text-muted-foreground hover:text-foreground",
            )}
          >
            {t(f === "INBOX" ? copy.inbox : copy.sent)}
          </button>
        ))}
      </div>

      {error ? (
        <p role="alert" className="text-destructive text-sm">
          {error}
        </p>
      ) : data === null ? (
        <p className="text-muted-foreground text-sm">{t(copy.loading)}</p>
      ) : data.items.length === 0 ? (
        <p className="text-muted-foreground text-sm">{t(copy.empty)}</p>
      ) : (
        <ul className="bg-background divide-border/60 divide-y overflow-hidden rounded-2xl">
          {data.items.map((m) => {
            const other = folder === "Sent" ? m.to[0] : m.from
            return (
              <li key={m.uid}>
                <button
                  type="button"
                  onClick={() => onOpen(m.uid)}
                  className="hover:bg-muted/50 flex w-full min-w-0 items-start gap-3 px-4 py-3.5 text-start transition-colors"
                >
                  <span aria-hidden className={cn("mt-2 size-2 shrink-0 rounded-full", !m.seen && folder === "INBOX" ? "bg-sky-500" : "bg-transparent")} />
                  <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className={cn("truncate", !m.seen && folder === "INBOX" ? "font-semibold" : "font-medium")} dir="auto">
                      <bdi>{who(other, t(copy.unknownSender))}</bdi>
                    </span>
                    <span className="truncate text-sm" dir="auto">
                      {m.subject || t(copy.noSubject)}
                    </span>
                    {m.snippet && (
                      <span className="text-muted-foreground line-clamp-1 text-sm" dir="auto">
                        {m.snippet}
                      </span>
                    )}
                  </span>
                  <span className="text-muted-foreground shrink-0 text-xs">{whenShort(m.date, now, lang)}</span>
                </button>
              </li>
            )
          })}
        </ul>
      )}

      <div className="flex items-center justify-between gap-3">
        <div className="flex gap-1">
          {page > 0 && (
            <Button variant="ghost" size="sm" onClick={() => setPage(page - 1)}>
              {t(copy.newer)}
            </Button>
          )}
          {data?.hasMore && (
            <Button variant="ghost" size="sm" onClick={() => setPage(page + 1)}>
              {t(copy.older)}
            </Button>
          )}
        </div>
        <button type="button" onClick={onDisconnect} className="text-muted-foreground hover:text-foreground text-xs transition-colors">
          {t(copy.disconnect)}
        </button>
      </div>
    </div>
  )
}

function Reader({
  address,
  folder,
  uid,
  lang,
  onBack,
  onReply,
}: {
  address: string
  folder: Folder
  uid: number
  lang: Locale
  onBack: () => void
  onReply: (m: MailMessage) => void
}) {
  const isAr = lang === "ar"
  const t = tr(isAr)
  const [msg, setMsg] = useState<MailMessage | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let live = true
    mailRead(address, folder, uid)
      .then((m) => {
        if (!live) return
        setMsg(m)
        refreshMail()
      })
      .catch((e) => live && setError(t(errorText(e))))
    return () => {
      live = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [address, folder, uid])

  const names = (l: MailMessage["to"]) => l.map((p) => (p.name ? `${p.name} <${p.addr}>` : p.addr)).join(", ")
  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-3">
        <button type="button" onClick={onBack} className="text-muted-foreground hover:text-foreground text-sm transition-colors">
          {t(folder === "INBOX" ? copy.inbox : copy.sent)}
        </button>
        {msg && folder === "INBOX" && (
          <Button size="sm" onClick={() => onReply(msg)}>
            {t(copy.reply)}
          </Button>
        )}
      </div>
      {error ? (
        <p role="alert" className="text-destructive text-sm">
          {error}
        </p>
      ) : !msg ? (
        <p className="text-muted-foreground text-sm">{t(copy.loading)}</p>
      ) : (
        <article className="flex flex-col gap-4">
          <h2 className="text-lg font-semibold" dir="auto">
            {msg.subject || t(copy.noSubject)}
          </h2>
          <dl className="text-muted-foreground grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
            <dt>{t(copy.from)}</dt>
            <dd dir="auto" className="min-w-0 break-words">{names([msg.from])}</dd>
            <dt>{t(copy.to)}</dt>
            <dd dir="auto" className="min-w-0 break-words">{names(msg.to)}</dd>
            {msg.cc.length > 0 && (
              <>
                <dt>{t(copy.cc)}</dt>
                <dd dir="auto" className="min-w-0 break-words">{names(msg.cc)}</dd>
              </>
            )}
            {msg.date && (
              <>
                <dt aria-hidden />
                <dd>{new Intl.DateTimeFormat(isAr ? "ar-u-nu-latn" : "en", { dateStyle: "medium", timeStyle: "short" }).format(new Date(msg.date))}</dd>
              </>
            )}
          </dl>
          <div dir="auto" className="text-base leading-7 whitespace-pre-wrap break-words">
            {msg.body}
          </div>
          {msg.attachments.length > 0 && (
            <ul className="text-muted-foreground flex flex-col gap-1 text-sm" aria-label={t(copy.attachments)}>
              {msg.attachments.map((a, i) => (
                <li key={`${a.name}:${i}`} dir="auto">
                  {a.name} · {sizeText(a.size)}
                </li>
              ))}
            </ul>
          )}
        </article>
      )}
    </div>
  )
}

function Composer({
  address,
  isAr,
  draft,
  inReplyTo,
  onClose,
}: {
  address: string
  isAr: boolean
  draft: { to: string; subject: string; body: string }
  inReplyTo?: number
  /** `filed` is set after a send; absent when the draft is discarded. */
  onClose: (filed?: boolean) => void
}) {
  const t = tr(isAr)
  const [to, setTo] = useState(draft.to)
  const [cc, setCc] = useState("")
  const [subject, setSubject] = useState(draft.subject)
  const [body, setBody] = useState(draft.body)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (busy) return
    setBusy(true)
    setError(null)
    try {
      const out = await mailSend({ address, to: splitAddresses(to), cc: splitAddresses(cc), subject, body, inReplyTo })
      refreshMail()
      onClose(out.filed)
    } catch (err) {
      setError(t(errorText(err)))
      setBusy(false)
    }
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-3">
      <label className="flex flex-col gap-1.5 text-sm">
        <span className="text-muted-foreground">{t(copy.to)}</span>
        <Input value={to} onChange={(e) => setTo(e.target.value)} dir="ltr" autoComplete="off" spellCheck={false} />
      </label>
      <label className="flex flex-col gap-1.5 text-sm">
        <span className="text-muted-foreground">{t(copy.cc)}</span>
        <Input value={cc} onChange={(e) => setCc(e.target.value)} dir="ltr" autoComplete="off" spellCheck={false} />
      </label>
      <label className="flex flex-col gap-1.5 text-sm">
        <span className="text-muted-foreground">{t(copy.subject)}</span>
        <Input value={subject} onChange={(e) => setSubject(e.target.value)} dir="auto" />
      </label>
      <label className="flex flex-col gap-1.5 text-sm">
        <span className="sr-only">{t(copy.body)}</span>
        <textarea value={body} onChange={(e) => setBody(e.target.value)} dir="auto" rows={12} className={cn(field, "min-h-48 resize-y leading-6")} />
      </label>
      {error && (
        <p role="alert" className="text-destructive text-sm">
          {error}
        </p>
      )}
      <div className="flex items-center gap-2">
        <Button type="submit" disabled={busy || splitAddresses(to).length === 0}>
          {busy ? t(copy.sending) : t(copy.send)}
        </Button>
        <Button type="button" variant="ghost" onClick={() => onClose()} disabled={busy}>
          {t(copy.discard)}
        </Button>
      </div>
    </form>
  )
}
