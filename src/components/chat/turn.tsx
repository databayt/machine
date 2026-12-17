"use client"

import { memo, useState } from "react"
import { CheckIcon, CopyIcon, PenLineIcon, RefreshCwIcon, ThumbsDownIcon, ThumbsUpIcon } from "lucide-react"

import { cn } from "@/lib/utils"
import { sentAttachments } from "./attach-view-pure"
import { ComposerAttachments } from "./composer-attachments"
import { clampLines } from "./clamp-pure"
import { copy, tr } from "./config"

/**
 * The user's turn as Claude draws it: a rounded bubble at the end side, a 5% tint of the text colour, up to 85% of the
 * column. A message over three lines folds to three with a fade and Show more / Show less; the first message of a
 * session starts folded (`first`), the others start open.
 */
export const UserTurn = memo(function UserTurn({ text, first = false, isAr = false }: { text: string; first?: boolean; isAr?: boolean }) {
  const t = tr(isAr)
  // What was attached is drawn as chatgpt.com does: pictures as tiles above the bubble, which keeps only the words.
  const sent = sentAttachments(text)
  const words = sent ? sent.body : text
  const long = clampLines(words).clamped
  const [open, setOpen] = useState(!first)
  const folded = long && !open
  return (
    <li className="flex flex-col items-end gap-2">
      {sent && <ComposerAttachments items={sent.items} isAr={isAr} t={t} />}
      {words.trim() && (
        <div className="max-w-[85%] rounded-2xl bg-foreground/5 px-4 py-3 text-[17px] leading-[1.45] text-foreground md:text-base">
          <p
            dir="auto"
            className={cn("whitespace-pre-wrap break-words", folded && "line-clamp-3 [mask-image:linear-gradient(to_bottom,#000_55%,transparent)]")}
          >
            {words}
          </p>
          {long && (
            <button
              type="button"
              onClick={() => setOpen(!open)}
              aria-expanded={open}
              className="mt-1 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground"
            >
              {open ? t(copy.showLess) : t(copy.showMore)}
            </button>
          )}
        </div>
      )}
    </li>
  )
})

/**
 * The answered questions in the transcript, as the Claude app leaves them: one white card headed "Questions", each
 * question in full in grey with the answer under it in black, in place of a user bubble.
 */
export function AnswerBlock({ lines, isAr = false }: { lines: readonly { question: string; answer: string }[]; isAr?: boolean }) {
  const t = tr(isAr)
  return (
    <li
      dir={isAr ? "rtl" : "ltr"}
      className="min-w-0 rounded-[20px] border border-[color:var(--ask-summary-border)] bg-[color:var(--ask-summary)] px-4 pb-2.5 pt-3 text-start font-sans"
    >
      <p className="mb-2.5 text-[15px] leading-5 text-[color:var(--ask-muted)]">{t(copy.wizQuestions)}</p>
      <div className="space-y-2">
        {lines.map((l, i) => (
          <div key={i}>
            <p dir="auto" className="break-words text-[17px] leading-6 text-[color:var(--ask-muted)]">
              {l.question}
            </p>
            <p dir="auto" className="mt-1 break-words text-[17px] leading-6 text-[color:var(--ask-ink)]">
              {l.answer}
            </p>
          </div>
        ))}
      </div>
    </li>
  )
}

/**
 * A request composed in the settings panel: ONE compact line with the sentence, which opens to the full prompt the
 * run was sent (the `UserTurn` bubble) and folds back.
 */
export function RequestLine({ sentence, prompt, isAr }: { sentence: string; prompt: string; isAr: boolean }) {
  const t = tr(isAr)
  const [open, setOpen] = useState(false)
  const toggle = (
    <button
      type="button"
      onClick={() => setOpen(!open)}
      aria-expanded={open}
      className="text-sm font-medium text-muted-foreground transition-colors hover:text-foreground"
    >
      {open ? t(copy.showLess) : t(copy.showMore)}
    </button>
  )
  if (open)
    return (
      <li className="flex justify-end">
        <div className="max-w-[85%] rounded-2xl bg-foreground/5 px-4 py-3 text-[17px] leading-[1.45] text-foreground md:text-base">
          <p dir="auto" className="whitespace-pre-wrap break-words">
            {prompt}
          </p>
          <span className="mt-1 block">{toggle}</span>
        </div>
      </li>
    )
  return (
    <li className="min-w-0 font-mono text-[13px] leading-6 text-foreground/75">
      <p dir="auto" className="flex items-baseline gap-[1ch] text-start">
        <span aria-hidden dir="ltr" className="w-[2ch] shrink-0 text-[color:var(--cli-dim)]">⎿</span>
        <span className="min-w-0 break-words">{sentence}</span>
        <span className="shrink-0 font-sans">{toggle}</span>
      </p>
    </li>
  )
}

/** The wizard was cancelled: one quiet line. */
export function DeclinedLine({ text }: { text: string }) {
  return (
    <li className="min-w-0 font-mono text-[13px] leading-6 text-[color:var(--cli-dim)]">
      <p dir="auto" className="flex items-baseline gap-[1ch]">
        <span aria-hidden dir="ltr" className="w-[2ch] shrink-0">⎿</span>
        <span>{text}</span>
      </p>
    </li>
  )
}

/** The agent's turn: no bubble and no avatar — its steps, then plain full-width text. */
export function AgentTurn({ children }: { children?: React.ReactNode }) {
  return <li className="min-w-0 scroll-mt-16 space-y-2.5 text-[17px] leading-7 md:text-base">{children}</li>
}

/** The row under the latest answer: copy, 👍, 👎. The thumbs are local state only. */
export function TurnActions({ text, isAr, onRegenerate, onEdit }: { text: string; isAr: boolean; onRegenerate?: () => void; onEdit?: () => void }) {
  const t = tr(isAr)
  const [copied, setCopied] = useState(false)
  const [vote, setVote] = useState<"good" | "bad" | null>(null)
  const plain = text.replace(/\*\*/g, "").replace(/^#{1,4}\s+/gm, "")
  const doCopy = () => {
    void navigator.clipboard?.writeText(plain).then(() => {
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    })
  }
  const button = "flex size-9 items-center justify-center rounded-lg text-foreground/70 transition-colors hover:bg-muted hover:text-foreground disabled:opacity-40 [&_svg]:size-[19px]"
  const copyLabel = copied ? t(copy.copied) : t(copy.copy)

  return (
    <div className="-ms-2 flex items-center">
      <button type="button" className={button} aria-label={copyLabel} title={copyLabel} onClick={doCopy}>
        {copied ? <CheckIcon aria-hidden /> : <CopyIcon aria-hidden />}
      </button>
      {vote !== "bad" && (
        <button type="button" className={button} aria-pressed={vote === "good"} aria-label={t(copy.good)} title={t(copy.good)} onClick={() => setVote(vote === "good" ? null : "good")}>
          <ThumbsUpIcon className={cn(vote === "good" && "fill-current text-foreground")} aria-hidden />
        </button>
      )}
      {vote !== "good" && (
        <button type="button" className={button} aria-pressed={vote === "bad"} aria-label={t(copy.bad)} title={t(copy.bad)} onClick={() => setVote(vote === "bad" ? null : "bad")}>
          <ThumbsDownIcon className={cn(vote === "bad" && "fill-current text-foreground")} aria-hidden />
        </button>
      )}
      {onRegenerate && (
        <button type="button" className={button} aria-label={t(copy.regenerate)} title={t(copy.regenerate)} onClick={onRegenerate}>
          <RefreshCwIcon aria-hidden />
        </button>
      )}
      {onEdit && (
        <button type="button" className={button} aria-label={t(copy.editMessage)} title={t(copy.editMessage)} onClick={onEdit}>
          <PenLineIcon aria-hidden />
        </button>
      )}
    </div>
  )
}
