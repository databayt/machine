"use client"

// One message: header, the cleaned HTML in a sealed iframe (or the plain text), attachments, the other
// messages of its conversation. Actions are icon buttons: reply, mark unread, archive, trash (delete for
// good inside Trash). Remote images stay blocked until "Show images".
import { Archive, Download, Inbox, MailOpen, NotebookPen, Reply, Trash2, UserPlus } from "lucide-react"
import { useEffect, useState } from "react"
import { useRouter } from "next/navigation"

import { Button } from "@/components/ui/button"
import type { Locale } from "@/components/local/config"

import { tr } from "../chat/config"
import { contactsAdd, contactsSearch } from "../contacts/actions"
import { copy as contactsCopy } from "../contacts/config"
import { errorText as contactsErrorText } from "../contacts/pure"
import { mailDelete, mailDownload, mailMove, mailRead, mailSetSeen } from "./actions"
import { copy, READER_SANDBOX } from "./config"
import { errorText, folderByRole, folderLabel, readerDoc, roleOf, sizeText, whenShort, who } from "./pure"
import type { MailFolder, MailMessage, MailSummary } from "./types"
import { InviteCard } from "../calendar/invite"
import { refreshMail } from "./unread"
import { notesCreate, notesLinked } from "../notes/actions"
import { notesHref } from "../notes/pure"
import { NoteTile } from "../notes/tile"
import type { NoteFile } from "../notes/types"

export function Reader({
  address,
  folder,
  folders,
  uid,
  thread,
  lang,
  onBack,
  onReply,
  onOpen,
}: {
  address: string
  folder: string
  folders: MailFolder[]
  uid: number
  /** The conversation this message is in, newest first (just this message when alone). */
  thread: MailSummary[]
  lang: Locale
  onBack: () => void
  onReply: (m: MailMessage) => void
  onOpen: (uid: number) => void
}) {
  const isAr = lang === "ar"
  const t = tr(isAr)
  const [msg, setMsg] = useState<MailMessage | null>(null)
  const [allowRemote, setAllowRemote] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const router = useRouter()
  // The Message-ID is on the list row (`MailSummary`), not on the opened message: the conversation holds this message's row.
  const messageId = thread.find((m) => m.uid === uid)?.messageId ?? null
  const [linked, setLinked] = useState<NoteFile[]>([])
  // Whether the sender is already in a company address book: null while it is being asked.
  const [known, setKnown] = useState<boolean | null>(null)
  const senderAddr = msg?.from.addr.trim() ?? ""
  const role = roleOf(folders, folder)
  const trash = folderByRole(folders, "trash")
  const archive = folderByRole(folders, "archive")

  // Another message (or mailbox) starts blocked again; "Show images" re-reads with them allowed.
  useEffect(() => {
    setAllowRemote(false)
    setMsg(null)
    setError(null)
    setNotice(null)
  }, [address, folder, uid])

  // The "add to contacts" button shows only for a sender the address books do not hold.
  useEffect(() => {
    setKnown(null)
    if (!senderAddr || senderAddr.toLowerCase() === address.toLowerCase()) return setKnown(true)
    let live = true
    void contactsSearch(senderAddr).then((found) => {
      if (live) setKnown(found.some((c) => c.emails.some((e) => e.toLowerCase() === senderAddr.toLowerCase())))
    })
    return () => {
      live = false
    }
  }, [address, senderAddr])

  async function addSender() {
    if (!msg || busy) return
    setBusy(true)
    try {
      await contactsAdd(address, msg.from.name, senderAddr)
      setKnown(true)
      setNotice(t(contactsCopy.added))
    } catch (e) {
      setNotice(t(contactsErrorText(e)))
    }
    setBusy(false)
  }

  useEffect(() => {
    let live = true
    mailRead(address, folder, uid, allowRemote)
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
  }, [address, folder, uid, allowRemote])

  useEffect(() => {
    setLinked([])
    if (!messageId) return
    let live = true
    notesLinked({ mail: messageId, event: null })
      .then((l) => live && setLinked(l))
      .catch(() => live && setLinked([]))
    return () => {
      live = false
    }
  }, [messageId])

  async function newNote() {
    if (busy || !messageId || !msg) return
    setBusy(true)
    setError(null)
    try {
      const n = await notesCreate({ title: msg.subject || t(copy.noSubject), mail: messageId, event: null })
      router.push(notesHref(lang, n.path))
    } catch (e) {
      setError(t(errorText(e)))
      setBusy(false)
    }
  }

  async function act(run: () => Promise<void>) {
    if (busy) return
    setBusy(true)
    setError(null)
    try {
      await run()
      refreshMail()
      onBack()
    } catch (e) {
      setError(t(errorText(e)))
      setBusy(false)
    }
  }

  async function save(part: number) {
    setError(null)
    try {
      setNotice(`${t(copy.savedTo)} ${await mailDownload(address, folder, uid, part)}`)
    } catch (e) {
      setError(t(errorText(e)))
    }
  }

  const names = (l: MailMessage["to"]) => l.map((p) => (p.name ? `${p.name} <${p.addr}>` : p.addr)).join(", ")
  const others = thread.filter((m) => m.uid !== uid)
  const now = Date.now()
  const canReply = role !== "sent" && role !== "drafts"
  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-3">
        <button type="button" onClick={onBack} className="text-muted-foreground hover:text-foreground text-sm transition-colors">
          {(() => {
            const f = folders.find((x) => x.name === folder)
            return f ? folderLabel(f, isAr ? "ar" : "en") : folder
          })()}
        </button>
        {msg && (
          <div className="flex items-center gap-1">
            {canReply && (
              <Button size="icon" variant="ghost" aria-label={t(copy.reply)} title={t(copy.reply)} onClick={() => onReply(msg)}>
                <Reply />
              </Button>
            )}
            {messageId && (
              <Button size="icon" variant="ghost" disabled={busy} aria-label={t(copy.newNote)} title={t(copy.newNote)} onClick={() => void newNote()}>
                <NotebookPen />
              </Button>
            )}
            <Button
              size="icon"
              variant="ghost"
              disabled={busy}
              aria-label={t(copy.markUnread)}
              title={t(copy.markUnread)}
              onClick={() => void act(() => mailSetSeen(address, folder, uid, false))}
            >
              <MailOpen />
            </Button>
            {(role === "trash" || role === "archive" || role === "junk") && (
              <Button
                size="icon"
                variant="ghost"
                disabled={busy}
                aria-label={t(copy.moveInbox)}
                title={t(copy.moveInbox)}
                onClick={() => void act(() => mailMove(address, folder, uid, "inbox"))}
              >
                <Inbox />
              </Button>
            )}
            {archive && role !== "archive" && role !== "trash" && (
              <Button
                size="icon"
                variant="ghost"
                disabled={busy}
                aria-label={t(copy.moveArchive)}
                title={t(copy.moveArchive)}
                onClick={() => void act(() => mailMove(address, folder, uid, "archive"))}
              >
                <Archive />
              </Button>
            )}
            {role === "trash" ? (
              <Button
                size="icon"
                variant="ghost"
                disabled={busy}
                aria-label={t(copy.deleteForever)}
                title={t(copy.deleteForever)}
                onClick={() => void act(() => mailDelete(address, folder, uid))}
              >
                <Trash2 className="text-destructive" />
              </Button>
            ) : (
              trash && (
                <Button
                  size="icon"
                  variant="ghost"
                  disabled={busy}
                  aria-label={t(copy.moveTrash)}
                  title={t(copy.moveTrash)}
                  onClick={() => void act(() => mailMove(address, folder, uid, "trash"))}
                >
                  <Trash2 />
                </Button>
              )
            )}
          </div>
        )}
      </div>

      {notice && (
        <p role="status" className="text-muted-foreground text-sm break-all" dir="auto">
          {notice}
        </p>
      )}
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
            <dd className="flex min-w-0 items-center gap-1">
              <span dir="auto" className="min-w-0 break-words">{names([msg.from])}</span>
              {known === false && (
                <Button
                  size="icon-sm"
                  variant="ghost"
                  disabled={busy}
                  aria-label={t(contactsCopy.add)}
                  title={t(contactsCopy.add)}
                  onClick={() => void addSender()}
                >
                  <UserPlus />
                </Button>
              )}
            </dd>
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

          {msg.inviteIcs && <InviteCard ics={msg.inviteIcs} address={address} />}

          {msg.html !== undefined && msg.remoteBlocked && !allowRemote && (
            <div className="bg-muted flex flex-wrap items-center justify-between gap-2 rounded-xl px-3 py-2 text-sm">
              <span className="text-muted-foreground">{t(copy.imagesBlocked)}</span>
              <Button size="sm" variant="ghost" onClick={() => setAllowRemote(true)}>
                {t(copy.showImages)}
              </Button>
            </div>
          )}

          {msg.html !== undefined ? (
            // Sealed: no scripts, no same-origin (READER_SANDBOX). The iframe fills the screen and scrolls
            // inside: a sealed frame cannot report its content's height to this page.
            <iframe
              title={msg.subject || t(copy.noSubject)}
              sandbox={READER_SANDBOX}
              srcDoc={readerDoc(msg.html, { allowRemote })}
              referrerPolicy="no-referrer"
              className="border-border/60 h-[65vh] min-h-96 w-full rounded-xl border bg-white"
            />
          ) : (
            <div dir="auto" className="text-base leading-7 whitespace-pre-wrap break-words">
              {msg.body}
            </div>
          )}

          {msg.attachments.length > 0 && (
            <ul className="flex flex-col gap-1 text-sm" aria-label={t(copy.attachments)}>
              {msg.attachments.map((a) => (
                <li key={a.part} className="text-muted-foreground flex items-center justify-between gap-3">
                  <span dir="auto" className="min-w-0 truncate">
                    {a.name} · {sizeText(a.size)}
                  </span>
                  <Button size="icon-sm" variant="ghost" aria-label={`${t(copy.download)}: ${a.name}`} title={t(copy.download)} onClick={() => void save(a.part)}>
                    <Download />
                  </Button>
                </li>
              ))}
            </ul>
          )}

          {linked.length > 0 && (
            <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3" aria-label={t(copy.linkedNotes)}>
              {linked.map((n) => (
                <li key={n.path}>
                  <NoteTile lang={lang} note={n} compact />
                </li>
              ))}
            </ul>
          )}

          {others.length > 0 && (
            <section aria-label={t(copy.messagesInThread)} className="flex flex-col gap-1">
              <h3 className="text-muted-foreground text-sm font-medium">{t(copy.messagesInThread)}</h3>
              <ul className="bg-background divide-border/60 divide-y overflow-hidden rounded-2xl">
                {others.map((m) => (
                  <li key={m.uid}>
                    <button
                      type="button"
                      onClick={() => onOpen(m.uid)}
                      className="hover:bg-muted/50 flex w-full min-w-0 items-center gap-3 px-4 py-2.5 text-start text-sm transition-colors"
                    >
                      <span className="min-w-0 flex-1 truncate" dir="auto">
                        <bdi>{who(m.from, t(copy.unknownSender))}</bdi> · {m.snippet || m.subject}
                      </span>
                      <span className="text-muted-foreground shrink-0 text-xs">{whenShort(m.date, now, lang)}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </article>
      )}
    </div>
  )
}
