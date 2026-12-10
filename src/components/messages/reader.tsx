"use client"

// The right pane: the toolbar, then one message: round avatar, sender, subject, To/Cc, folder · time, the
// cleaned HTML in a sealed iframe that fills the rest of the height (or the plain text), attachments, the
// other messages of its conversation. Remote images stay blocked until "Show images". Trash deletes for
// good only inside Trash.
import { Download } from "lucide-react"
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
import { MailReaderSkeleton } from "./loading"
import { getBody, putBody } from "./memo"
import { READER } from "./styles"
import { cn } from "@/lib/utils"
import { folderByRole, roleOf } from "./route"
import { errorText, folderLabel } from "./words"
import { type FullProps, Toolbar, type MessageActions, type SearchProps } from "./toolbar"
import type { DraftKind, FolderRole, MailFolder, MailMessage, MailSummary } from "./types"
import { InviteCard } from "../calendar/invite"
import { MessageHeader } from "./message-header"
import { ThreadList } from "./thread-list"
import { refreshMail } from "./unread"
import { notesCreate, notesLinked } from "../notes/actions"
import { notesHref } from "../notes/pure"
import { NoteTile } from "../notes/tile"
import type { NoteFile } from "../notes/types"

export type { DraftKind }

const MOVE_ROLES: Exclude<FolderRole, "sent" | "drafts" | "other">[] = ["inbox", "archive", "junk", "trash"]

export function Reader({
  address,
  folder,
  folders,
  uid,
  thread,
  lang,
  search,
  full,
  onBack,
  onCompose,
  onClose,
  onChanged,
  onDraft,
  onOpen,
}: {
  address: string
  folder: string
  folders: MailFolder[]
  uid: number
  /** The conversation this message is in, newest first (empty until the list has loaded). */
  thread: MailSummary[]
  lang: Locale
  search: SearchProps
  full: FullProps
  /** Below `lg`: back to the list. */
  onBack: () => void
  onCompose: () => void
  /** The message left this folder (moved, deleted): nothing is open any more. */
  onClose: () => void
  /** Counts and the list changed (read, moved, marked): ask again. */
  onChanged: () => void
  onDraft: (kind: DraftKind, m: MailMessage) => void
  onOpen: (uid: number) => void
}) {
  const isAr = lang === "ar"
  const t = tr(isAr)
  const [msg, setMsg] = useState<MailMessage | null>(() => getBody(address, folder, uid, false))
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

  // Another message (or mailbox) starts blocked again; "Show images" re-reads with them allowed.
  useEffect(() => {
    setAllowRemote(false)
    setMsg(getBody(address, folder, uid, false))
    setError(null)
    setNotice(null)
    setBusy(false)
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
        putBody(address, folder, uid, allowRemote, m)
        if (!live) return
        setMsg(m)
        refreshMail()
        onChanged()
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
      const n = await notesCreate({
        title: msg.subject || t(copy.noSubject),
        mail: messageId,
        event: null,
      })
      router.push(notesHref(lang, n.path))
    } catch (e) {
      setError(t(errorText(e)))
      setBusy(false)
    }
  }

  /** Runs a change on this message; a move or delete closes it, marking unread keeps nothing open either (as before). */
  async function act(run: () => Promise<void>) {
    if (busy) return
    setBusy(true)
    setError(null)
    try {
      await run()
      refreshMail()
      onChanged()
      onClose()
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

  const move = (to: FolderRole) => () => void act(() => mailMove(address, folder, uid, to))
  const canAnswer = role !== "sent" && role !== "drafts"
  const actions: MessageActions | undefined = msg
    ? {
        busy,
        onReply: canAnswer ? () => onDraft("reply", msg) : undefined,
        onReplyAll: canAnswer ? () => onDraft("replyAll", msg) : undefined,
        onForward: () => onDraft("forward", msg),
        onArchive: folderByRole(folders, "archive") && role !== "archive" && role !== "trash" ? move("archive") : undefined,
        onTrash: role !== "trash" && folderByRole(folders, "trash") ? move("trash") : undefined,
        onDeleteForever: role === "trash" ? () => void act(() => mailDelete(address, folder, uid)) : undefined,
        onJunk: folderByRole(folders, "junk") && role !== "junk" && role !== "trash" ? move("junk") : undefined,
        moves: MOVE_ROLES.filter((r) => r !== role && folderByRole(folders, r)).map((r) => ({ role: r, label: copy[r] })),
        onMove: (r) => move(r)(),
        onMarkUnread: () => void act(() => mailSetSeen(address, folder, uid, false)),
        onNote: messageId ? () => void newNote() : undefined,
      }
    : undefined

  const others = thread.filter((m) => m.uid !== uid)
  const now = Date.now()
  const here = folders.find((x) => x.name === folder)
  const when = msg?.date
    ? new Intl.DateTimeFormat(isAr ? "ar-u-nu-latn" : "en", {
        dateStyle: "medium",
        timeStyle: "short",
      }).format(new Date(msg.date))
    : ""
  return (
    // One scroller: the toolbar is sticky glass at its top, the message scrolls under it.
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain">
      <Toolbar isAr={isAr} onBack={onBack} onCompose={onCompose} search={search} actions={actions} full={full} />

      {notice && (
        <p role="status" className="text-muted-foreground shrink-0 px-5 pt-3 text-sm break-all" dir="auto">
          {notice}
        </p>
      )}
      {error ? (
        <p role="alert" className="text-destructive px-5 py-4 text-sm">
          {error}
        </p>
      ) : !msg ? (
        <MailReaderSkeleton />
      ) : (
        <article className={cn("flex min-h-0 flex-1 flex-col", READER.gap, READER.pad)}>
          <MessageHeader msg={msg} lang={lang} meta={[here && folderLabel(here, lang), when].filter(Boolean).join(" · ")} addable={known === false} busy={busy} onAdd={() => void addSender()} />

          {msg.inviteIcs && <InviteCard ics={msg.inviteIcs} address={address} />}

          {msg.doc !== undefined && msg.remoteBlocked && !allowRemote && (
            <div className="bg-muted flex shrink-0 flex-wrap items-center justify-between gap-2 rounded-xl px-3 py-2 text-sm">
              <span className="text-muted-foreground">{t(copy.imagesBlocked)}</span>
              <Button size="sm" variant="ghost" onClick={() => setAllowRemote(true)}>
                {t(copy.showImages)}
              </Button>
            </div>
          )}

          {msg.doc !== undefined ? (
            // Sealed: no scripts, no same-origin (READER_SANDBOX). The iframe takes the height that is left
            // and scrolls inside: a sealed frame cannot report its content's height to this page.
            <iframe
              title={msg.subject || t(copy.noSubject)}
              sandbox={READER_SANDBOX}
              srcDoc={msg.doc}
              referrerPolicy="no-referrer"
              className="border-border/60 min-h-96 w-full flex-1 rounded-xl border bg-white"
            />
          ) : (
            <div dir="auto" className="text-base leading-7 whitespace-pre-wrap break-words">
              {msg.body}
            </div>
          )}

          {msg.attachments.length > 0 && (
            <ul className="flex shrink-0 flex-col gap-1 text-sm" aria-label={t(copy.attachments)}>
              {msg.attachments.map((a) => (
                <li key={a.part} className="text-muted-foreground flex items-center justify-between gap-3">
                  <span dir="auto" className="min-w-0 truncate">
                    {a.name} · {a.sizeText}
                  </span>
                  <Button size="icon-sm" variant="ghost" aria-label={`${t(copy.download)}: ${a.name}`} title={t(copy.download)} onClick={() => void save(a.part)}>
                    <Download />
                  </Button>
                </li>
              ))}
            </ul>
          )}

          {linked.length > 0 && (
            <ul className="grid shrink-0 grid-cols-2 gap-2 sm:grid-cols-3" aria-label={t(copy.linkedNotes)}>
              {linked.map((n) => (
                <li key={n.path}>
                  <NoteTile lang={lang} note={n} compact />
                </li>
              ))}
            </ul>
          )}

          <ThreadList lang={lang} others={others} now={now} onOpen={onOpen} />
        </article>
      )}
    </div>
  )
}
