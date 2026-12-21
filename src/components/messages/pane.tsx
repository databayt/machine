"use client"

// The right pane of the three: the compose form, the connect form, the open message, or the empty state, each under the toolbar.
import { cn } from "@/lib/utils"
import type { Locale } from "@/components/local/config"

import { tr } from "../chat/config"
import { Composer } from "./composer"
import { copy } from "./config"
import { ConnectForm } from "./connect-form"
import { MailReaderSkeleton } from "./loading"
import { type DraftKind, Reader } from "./reader"
import { rowKey } from "./route"
import { type FullProps, Toolbar, type SearchProps } from "./toolbar"
import type { Draft, MailFolder, MailMessage, Replace, Thread } from "./types"

export interface Compose {
  id: number
  address: string
  draft: Draft
  inReplyTo?: number
  inReplyFolder?: string
  /** Set when the form was opened from a message in Drafts: sending deletes that draft. */
  replace?: Replace
}

export function MessagePane({
  lang,
  reading,
  compose,
  connectFor,
  selected,
  folders,
  thread,
  search,
  full,
  onBack,
  onCompose,
  onComposeDone,
  onConnected,
  onClose,
  onChanged,
  onDraft,
  onEdit,
  onOpen,
}: {
  lang: Locale
  reading: boolean
  compose: Compose | null
  connectFor: string | null
  selected: { address: string; folder: string; uid: number } | null
  /** The open message's mailbox folders, once known. */
  folders: MailFolder[] | undefined
  thread: Thread["items"]
  search: SearchProps
  full: FullProps
  onBack: () => void
  onCompose: () => void
  onComposeDone: (done?: { filed: boolean; draftKept: boolean }) => void
  onConnected: () => void
  onClose: () => void
  onChanged: () => void
  onDraft: (kind: DraftKind, m: MailMessage) => void
  onEdit: () => void
  onOpen: (uid: number) => void
}) {
  const isAr = lang === "ar"
  const t = tr(isAr)
  return (
    <section aria-label={t(copy.title)} className={cn("min-h-0 min-w-0 flex-1 flex-col lg:flex", reading ? "flex" : "hidden")}>
      {compose ? (
        <>
          <Toolbar isAr={isAr} onBack={onBack} onCompose={onCompose} search={search} full={full} />
          <div className="flex min-h-0 flex-1 flex-col overflow-y-auto px-5 py-4">
            <Composer
              key={compose.id}
              address={compose.address}
              isAr={isAr}
              draft={compose.draft}
              inReplyTo={compose.inReplyTo}
              inReplyFolder={compose.inReplyFolder}
              replace={compose.replace}
              onClose={onComposeDone}
            />
          </div>
        </>
      ) : connectFor ? (
        <>
          <Toolbar isAr={isAr} onBack={onBack} onCompose={onCompose} search={search} full={full} />
          <div className="px-5 py-4">
            <ConnectForm key={connectFor} address={connectFor} isAr={isAr} onDone={onConnected} />
          </div>
        </>
      ) : selected && folders ? (
        <Reader
          key={rowKey(selected.address, selected.folder, selected.uid)}
          address={selected.address}
          folder={selected.folder}
          folders={folders}
          uid={selected.uid}
          thread={thread}
          lang={lang}
          search={search}
          full={full}
          onBack={onBack}
          onCompose={onCompose}
          onClose={onClose}
          onChanged={onChanged}
          onDraft={onDraft}
          onEdit={onEdit}
          onOpen={onOpen}
        />
      ) : (
        <>
          <Toolbar isAr={isAr} onBack={onBack} onCompose={onCompose} search={search} full={full} />
          {selected ? <MailReaderSkeleton /> : <p className="text-muted-foreground m-auto text-sm">{t(copy.noMessage)}</p>}
        </>
      )}
    </section>
  )
}
