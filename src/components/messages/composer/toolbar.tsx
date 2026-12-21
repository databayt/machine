"use client"

// composer — the centred glass pill on top (reply kind, Aa, emoji, header fields, attach) and the round Send button.
import type { Editor } from "@tiptap/react"
import { ArrowUp, Forward, LoaderCircle, Paperclip, Reply, Smile, SquarePen, UserRoundPlus } from "lucide-react"

import { cn } from "@/lib/utils"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"

import { tr } from "../../chat/config"
import { agent, sendMailHint } from "../../sales/keys"
import { EMOJI, words } from "./copy"
import { glass, tool } from "./glass"

export type Kind = "new" | "reply" | "forward"

export function kindOf(inReplyTo: number | undefined, subject: string): Kind {
  if (inReplyTo === undefined) return /^\s*(fwd?|fw)\s*:/i.test(subject) ? "forward" : "new"
  return /^\s*(fwd?|fw)\s*:/i.test(subject) ? "forward" : "reply"
}

export function TopBar({
  isAr,
  kind,
  editor,
  formatOn,
  onFormat,
  showBcc,
  showReplyTo,
  onBcc,
  onReplyTo,
  onAttach,
  canSend,
  busy,
}: {
  isAr: boolean
  kind: Kind
  editor: Editor | null
  formatOn: boolean
  onFormat: () => void
  showBcc: boolean
  showReplyTo: boolean
  onBcc: () => void
  onReplyTo: () => void
  onAttach: () => void
  canSend: boolean
  busy: boolean
}) {
  const t = tr(isAr)
  const KindIcon = kind === "reply" ? Reply : kind === "forward" ? Forward : SquarePen
  const kindLabel = kind === "reply" ? words.reply : kind === "forward" ? words.forward : words.newMessage
  return (
    <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 py-2">
      <span />
      <div className={cn(glass, "flex items-center gap-0.5 p-1")}>
        <span className={tool()} role="img" aria-label={t(kindLabel)} title={t(kindLabel)}>
          <KindIcon className="rtl:-scale-x-100" />
        </span>
        <button type="button" className={cn(tool(formatOn), "w-9 text-sm font-semibold")} aria-pressed={formatOn} aria-label={t(words.format)} title={t(words.format)} onClick={onFormat}>
          Aa
        </button>
        <Popover>
          <PopoverTrigger asChild>
            <button type="button" className={tool()} aria-label={t(words.emoji)} title={t(words.emoji)}>
              <Smile />
            </button>
          </PopoverTrigger>
          <PopoverContent align="center" className="w-64 p-2">
            <div className="grid grid-cols-8 gap-0.5">
              {EMOJI.map((e) => (
                <button key={e} type="button" className="hover:bg-accent rounded-md p-1 text-lg leading-none" onClick={() => editor?.chain().focus().insertContent(e).run()}>
                  {e}
                </button>
              ))}
            </div>
          </PopoverContent>
        </Popover>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button type="button" className={tool()} aria-label={t(words.headers)} title={t(words.headers)}>
              <UserRoundPlus />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="center">
            <DropdownMenuItem onSelect={onBcc}>
              {showBcc ? "✓ " : ""}
              {t(words.bcc).replace(/:$/, "")}
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={onReplyTo}>
              {showReplyTo ? "✓ " : ""}
              {t(words.replyTo).replace(/:$/, "")}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        <button type="button" className={tool()} aria-label={t(words.attach)} title={t(words.attach)} onClick={onAttach}>
          <Paperclip />
        </button>
      </div>
      <div className="flex justify-end">
        <button
          type="submit"
          disabled={!canSend || busy}
          aria-label={busy ? t(words.sending) : t(words.send)}
          title={`${t(words.send)} (${sendMailHint(agent())})`}
          className="bg-primary text-primary-foreground inline-flex size-9 items-center justify-center rounded-full shadow-sm transition-opacity outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:opacity-40"
        >
          {busy ? <LoaderCircle className="size-4 animate-spin" /> : <ArrowUp className="size-4" />}
        </button>
      </div>
    </div>
  )
}
