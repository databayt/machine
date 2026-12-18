"use client"

// docs/step-dialog — the dialog a card or a question of a flowchart opens, in Liquid Glass (globals.css .glass): its part and name, then
// Approach (what it does, why this way, what happens when it fails), References (the code, the issue or decision, a page that tells more)
// and Settings (the app's own control for its model, or a line that the app sets it). `message` and `discuss` are two optional places
// for what the main session adds below Settings: the message as it stands at this step, and the line that starts a chat about the step.
// The layer is 110: above the full-screen strip (100), under a model's panel (120).
import { Close } from "@radix-ui/react-dialog"
import { ArrowUpRightIcon, XIcon } from "lucide-react"
import { createContext, use, type ReactNode } from "react"

import { tr } from "@/components/chat/config"
import type { Locale } from "@/components/local/config"
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"

import { PAGES, type FlowStep, type Text } from "./config"
import { Panel } from "./model-panel"
import { MODELS } from "./models"
import type { StepDetail } from "./stations/chat-detail"
import { switchesOf } from "./switches-pure"

/** Opens a guide page by its id (the Docs' own navigation, content.tsx). Without a provider the dialog shows no link. */
export const DocsNavContext = createContext<((id: string) => void) | null>(null)

export interface StepDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  lang: Locale
  step: FlowStep
  /** The name of the part the card is in, such as "7. Understand". */
  part: Text
  detail: StepDetail
  /** The chart's card whose switches and message follow, when it is not the step itself (the chat network's nodes). */
  card?: string
  /** A line at the head of Settings, in place of "Set by the app" when there is no control. */
  setting?: Text
  /** A control of the step's own, under that line (a lane's model and effort in the chat network). */
  control?: ReactNode
  /** The selects that try this step another way (the chat network); shown first when given. */
  simulate?: ReactNode
  /** The message as it stands at this step; shown under Settings when given. */
  message?: ReactNode
  /** The line that starts a chat about this step; shown last when given. */
  discuss?: ReactNode
}

const copy = {
  approach: { en: "Approach", ar: "الطريقة" },
  does: { en: "What it does", ar: "ماذا يفعل" },
  why: { en: "Why this way", ar: "لماذا هكذا" },
  fails: { en: "When it fails", ar: "حين يفشل" },
  refs: { en: "References", ar: "المراجع" },
  code: { en: "Code", ar: "الكود" },
  issues: { en: "Issues and decisions", ar: "القضايا والقرارات" },
  settings: { en: "Settings", ar: "الإعدادات" },
  below: { en: "Its switches are just below.", ar: "مفاتيحها في الأسفل مباشرة." },
  fixed: { en: "Set by the app. You do not change it here.", ar: "يحدده التطبيق. ولا تغيّره من هنا." },
  more: { en: "Read more", ar: "اقرأ المزيد" },
  close: { en: "Close", ar: "إغلاق" },
} satisfies Record<string, Text>

const head = { margin: 0, fontSize: 12, fontWeight: 600, letterSpacing: 0, color: "var(--muted-foreground)" } as const
const body = { margin: 0, fontSize: 14, lineHeight: 1.6 } as const

export function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section style={{ display: "flex", flexDirection: "column", gap: 10, paddingBlockStart: 16, borderBlockStart: "1px solid var(--border)" }}>
      <h3 style={{ ...head, fontSize: 13, color: "var(--foreground)" }}>{title}</h3>
      {children}
    </section>
  )
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
      <h4 style={head}>{label}</h4>
      <p style={body}>{children}</p>
    </div>
  )
}

export function StepDialog({ open, onOpenChange, lang, step, part, detail, card, setting, control, simulate, message, discuss }: StepDialogProps) {
  const t = tr(lang === "ar")
  const nav = use(DocsNavContext)
  const model = step.model && step.model !== "none" ? MODELS[step.model] : null
  const page = detail.refs?.page ? PAGES.find((p) => p.id === detail.refs!.page) : undefined
  // The card's own code comes first; an issue it cites (kun#269) goes with the issues.
  const own = step.code ?? ""
  const codes = [...(own && !/^[\w.-]+#\d+$/.test(own) ? [own] : []), ...(detail.refs?.code ?? [])]
  const issues = [...(own && /^[\w.-]+#\d+$/.test(own) ? [own] : []), ...(detail.refs?.issues ?? [])]
  const intro = step.note
  const label = t(copy.close)

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        dir={lang === "ar" ? "rtl" : "ltr"}
        className="glass bg-transparent p-0 shadow-none"
        overlayClassName="glass-overlay bg-transparent"
        overlayStyle={{ zIndex: 110 }}
        style={{ zIndex: 110, width: 560, maxWidth: "calc(100vw - 32px)", maxHeight: "80vh", overflow: "hidden", display: "flex", flexDirection: "column" }}
      >
        <div style={{ overflowY: "auto", overscrollBehavior: "contain", padding: "24px 26px 26px", display: "flex", flexDirection: "column", gap: 16 }}>
          <header style={{ display: "flex", flexDirection: "column", gap: 4, paddingInlineEnd: 36 }}>
            {/* "7. الفهم" in a right-to-left line would show as ".7": a mark after the number keeps the point on its far side. */}
            <p style={{ ...head, fontSize: 12 }}>{t(part).replace(/^(\d+)\./, "$1\u200F.")}</p>
            <DialogTitle style={{ fontSize: 19, fontWeight: 600, lineHeight: 1.35 }}>{t(step.text)}</DialogTitle>
            {intro && <DialogDescription style={{ ...body, color: "var(--muted-foreground)" }}>{t(intro)}</DialogDescription>}
          </header>
          <Close
            aria-label={label}
            title={label}
            className="focus-visible:ring-2 focus-visible:ring-foreground/60"
            style={{ position: "absolute", insetBlockStart: 14, insetInlineEnd: 14, width: 30, height: 30, display: "flex", alignItems: "center", justifyContent: "center", borderRadius: 999, border: 0, background: "rgb(128 128 128 / 0.16)", color: "var(--foreground)", cursor: "pointer", outline: "none" }}
          >
            <XIcon style={{ width: 16, height: 16 }} aria-hidden />
          </Close>

          {simulate}
          <Section title={t(copy.approach)}>
            {step.kind === "ask" && detail.does && <Field label={t(copy.does)}>{t(detail.does)}</Field>}
            <Field label={t(copy.why)}>{t(detail.why)}</Field>
            <Field label={t(copy.fails)}>{t(detail.fails)}</Field>
          </Section>

          <Section title={t(copy.refs)}>
            {codes.length > 0 && (
              <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                <h4 style={head}>{t(copy.code)}</h4>
                {codes.map((c) => (
                  <bdi key={c} dir="ltr" style={{ display: "block", fontFamily: "var(--font-mono, ui-monospace, monospace)", fontSize: 12, lineHeight: 1.5, overflowWrap: "anywhere", textAlign: lang === "ar" ? "right" : "left" }}>
                    {c}
                  </bdi>
                ))}
              </div>
            )}
            {issues.length > 0 && (
              <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                <h4 style={head}>{t(copy.issues)}</h4>
                {issues.map((c) => (
                  <bdi key={c} dir="ltr" style={{ display: "block", fontFamily: "var(--font-mono, ui-monospace, monospace)", fontSize: 12, lineHeight: 1.5, overflowWrap: "anywhere", textAlign: lang === "ar" ? "right" : "left" }}>
                    {c}
                  </bdi>
                ))}
              </div>
            )}
            {page && nav && (
              <button
                type="button"
                onClick={() => {
                  onOpenChange(false)
                  nav(page.id)
                }}
                className="focus-visible:ring-2 focus-visible:ring-foreground/60"
                style={{ display: "inline-flex", width: "fit-content", alignItems: "center", gap: 6, padding: "4px 2px", border: 0, background: "none", color: "var(--foreground)", fontSize: 14, fontWeight: 500, textDecoration: "underline", textUnderlineOffset: 4, cursor: "pointer", borderRadius: 6, outline: "none" }}
              >
                {t(copy.more)}: {t(page.title)}
                <ArrowUpRightIcon style={{ width: 14, height: 14 }} className="rtl:-scale-x-100" aria-hidden />
              </button>
            )}
          </Section>

          <Section title={t(copy.settings)}>
            {setting && <p style={{ ...body, color: "var(--muted-foreground)" }}>{t(setting)}</p>}
            {control}
            {control ? null : model?.control ? (
              <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                <p style={{ ...body, fontWeight: 500 }}>{t(model.name)}</p>
                <Panel control={model.control} lang={lang} />
              </div>
            ) : switchesOf(card ?? step.text.en).length ? (
              <p style={body}>{t(copy.below)}</p>
            ) : (
              !setting && <p style={body}>{t(copy.fixed)}</p>
            )}
          </Section>

          {message}
          {discuss}
        </div>
      </DialogContent>
    </Dialog>
  )
}
