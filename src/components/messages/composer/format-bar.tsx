"use client"

// composer — the right-aligned glass format bar: Aa (size, font), colour, bold, list, indent, outdent and a ⋯ menu.
import { type Editor, useEditorState } from "@tiptap/react"
import {
  Bold,
  Eraser,
  IndentDecrease,
  IndentIncrease,
  Italic,
  Link2,
  List,
  ListOrdered,
  MoreHorizontal,
  Quote,
  Strikethrough,
  Underline,
} from "lucide-react"

import { cn } from "@/lib/utils"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"

import { tr } from "../../chat/config"
import { COLORS, words } from "./copy"
import { glass, tool } from "./glass"

const SIZES = [
  { id: "small", size: "12px", label: words.small },
  { id: "normal", size: null, label: words.normal },
  { id: "large", size: "19px", label: words.large },
] as const

const FAMILIES = [
  { id: "system", family: null, label: words.system, css: "inherit" },
  { id: "serif", family: "Georgia, 'Times New Roman', serif", label: words.serif, css: "Georgia, serif" },
  { id: "mono", family: "ui-monospace, Menlo, Consolas, monospace", label: words.mono, css: "ui-monospace, Menlo, monospace" },
] as const

/** Indent: sink a list item, else quote the paragraph. Outdent is the opposite. */
function indent(editor: Editor, out: boolean) {
  const chain = editor.chain().focus()
  if (editor.isActive("listItem")) return out ? chain.liftListItem("listItem").run() : chain.sinkListItem("listItem").run()
  if (out) return chain.lift("blockquote").run()
  return chain.setBlockquote().run()
}

export function FormatBar({ editor, isAr, className }: { editor: Editor | null; isAr: boolean; className?: string }) {
  const t = tr(isAr)
  const s = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      bold: !!e?.isActive("bold"),
      italic: !!e?.isActive("italic"),
      underline: !!e?.isActive("underline"),
      strike: !!e?.isActive("strike"),
      link: !!e?.isActive("link"),
      quote: !!e?.isActive("blockquote"),
      bullet: !!e?.isActive("bulletList"),
      ordered: !!e?.isActive("orderedList"),
      size: (e?.getAttributes("textStyle").fontSize as string | undefined) ?? "",
      family: (e?.getAttributes("textStyle").fontFamily as string | undefined) ?? "",
      color: (e?.getAttributes("textStyle").color as string | undefined) ?? "",
    }),
  })
  if (!editor || !s) return null
  const run = () => editor.chain().focus()

  function link() {
    const prev = (editor!.getAttributes("link").href as string | undefined) ?? ""
    const href = window.prompt(t(words.linkPrompt), prev)
    if (href === null) return
    if (!href.trim()) run().extendMarkRange("link").unsetLink().run()
    else run().extendMarkRange("link").setLink({ href: href.trim() }).run()
  }

  return (
    <div role="toolbar" aria-label={t(words.format)} className={cn(glass, "flex w-fit items-center gap-0.5 p-1", className)}>
      <Popover>
        <PopoverTrigger asChild>
          <button type="button" className={cn(tool(), "w-9 text-sm font-semibold")} aria-label={t(words.font)} title={t(words.font)}>
            Aa
          </button>
        </PopoverTrigger>
        <PopoverContent align="end" className="w-56 space-y-3 p-3">
          <div className="space-y-1.5">
            <p className="text-muted-foreground text-xs">{t(words.size)}</p>
            <div className="flex gap-1">
              {SIZES.map((o) => (
                <button
                  key={o.id}
                  type="button"
                  onClick={() => (o.size ? run().setFontSize(o.size).run() : run().unsetFontSize().run())}
                  className={cn("hover:bg-accent flex-1 rounded-md border px-2 py-1 text-sm", (s.size || null) === o.size && "bg-accent")}
                >
                  {t(o.label)}
                </button>
              ))}
            </div>
          </div>
          <div className="space-y-1.5">
            <p className="text-muted-foreground text-xs">{t(words.family)}</p>
            <div className="flex flex-col gap-1">
              {FAMILIES.map((o) => (
                <button
                  key={o.id}
                  type="button"
                  style={{ fontFamily: o.css }}
                  onClick={() => (o.family ? run().setFontFamily(o.family).run() : run().unsetFontFamily().run())}
                  className={cn("hover:bg-accent rounded-md border px-2 py-1 text-start text-sm", (s.family || null) === o.family && "bg-accent")}
                >
                  {t(o.label)}
                </button>
              ))}
            </div>
          </div>
        </PopoverContent>
      </Popover>

      <Popover>
        <PopoverTrigger asChild>
          <button type="button" className={tool()} aria-label={t(words.color)} title={t(words.color)}>
            <span className="size-4 rounded-full border border-black/20" style={{ background: s.color || "conic-gradient(#dc2626,#ca8a04,#16a34a,#2563eb,#7c3aed,#dc2626)" }} />
          </button>
        </PopoverTrigger>
        <PopoverContent align="end" className="w-auto p-2">
          <div className="grid grid-cols-5 gap-1.5">
            {COLORS.map((c) => (
              <button
                key={c}
                type="button"
                aria-label={c}
                onClick={() => run().setColor(c).run()}
                className={cn("size-6 rounded-full border border-black/20", s.color === c && "ring-ring ring-2 ring-offset-1")}
                style={{ background: c }}
              />
            ))}
          </div>
          <button type="button" onClick={() => run().unsetColor().run()} className="hover:bg-accent mt-2 w-full rounded-md px-2 py-1 text-xs">
            {t(words.defaultColor)}
          </button>
        </PopoverContent>
      </Popover>

      <button type="button" className={tool(s.bold)} aria-pressed={s.bold} aria-label={t(words.bold)} title={t(words.bold)} onClick={() => run().toggleBold().run()}>
        <Bold />
      </button>
      <button type="button" className={tool(s.bullet)} aria-pressed={s.bullet} aria-label={t(words.bullets)} title={t(words.bullets)} onClick={() => run().toggleBulletList().run()}>
        <List />
      </button>
      <button type="button" className={tool()} aria-label={t(words.indent)} title={t(words.indent)} onClick={() => indent(editor, false)}>
        <IndentIncrease className="rtl:-scale-x-100" />
      </button>
      <button type="button" className={tool()} aria-label={t(words.outdent)} title={t(words.outdent)} onClick={() => indent(editor, true)}>
        <IndentDecrease className="rtl:-scale-x-100" />
      </button>

      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button type="button" className={tool()} aria-label={t(words.more)} title={t(words.more)}>
            <MoreHorizontal />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onSelect={() => run().toggleItalic().run()}>
            <Italic /> {t(words.italic)}
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => run().toggleUnderline().run()}>
            <Underline /> {t(words.underline)}
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => run().toggleStrike().run()}>
            <Strikethrough /> {t(words.strike)}
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={link}>
            <Link2 /> {t(words.link)}
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => run().toggleBlockquote().run()}>
            <Quote /> {t(words.quote)}
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => run().toggleOrderedList().run()}>
            <ListOrdered /> {t(words.numbered)}
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={() => run().unsetAllMarks().clearNodes().run()}>
            <Eraser /> {t(words.clear)}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  )
}
