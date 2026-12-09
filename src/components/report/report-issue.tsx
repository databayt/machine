"use client"

/**
 * The report block's UI: a trigger (footer link, icon or button) that opens a
 * dialog (>= 768px) or a full-height bottom sheet (< 768px) with the report form
 * and a "My reports" tab. Thin client over services/report: the form never sees
 * a key; `submitReport` / `myReports` run on the server.
 *
 * Language comes from the `lang` prop, else the `[lang]` route param, never from
 * `document` at render time (that mis-hydrated the Arabic dialog). Direction is
 * set on the portal content because the portal mounts outside the page's `dir`.
 */
import * as React from "react"
import { useParams } from "next/navigation"

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"

import { myReports, submitReport, uploadReportFile } from "./actions"
import { installConsoleBuffer } from "./console-buffer"
import { DESKTOP_QUERY } from "./config"
import { resolveDictionary, type ReportDict, type ReportLang } from "./dictionary"
import { REPORT_LIMITS } from "./limits"
import { ReportPanel } from "./panel"
import type { buildReportPayload } from "./payload"
import type { MineResult, SubmitResult } from "./schema"
import { MobileSheet, ReportTrigger } from "./surfaces"
import { useMediaQuery } from "./use-media"

export interface ReportIssueProps {
  /** "text" = underlined footer link, "icon" = bug icon button, "button" = outline button, "none" = no trigger (the machine app opens it from the menu or a shortcut). Default "none". */
  variant?: "text" | "icon" | "button" | "none"
  /** Active language. Defaults to the `[lang]` route param, then "en". */
  lang?: ReportLang
  /** True when the visitor is signed in: sets the intake floor (10 chars vs 30) and hides the captcha. */
  signedIn?: boolean
  /** Use the lowest floor (10 chars), for pages people reach because they cannot sign in. */
  lowFloor?: boolean
  /** Sent with every report so a fix can be tied to a release. */
  appVersion?: string
  /** The app's codebase.lock.json version of this block. */
  lockVersion?: string
  /** Per-key overrides for the built-in dictionary. */
  strings?: Partial<ReportDict>
  /** Feature switches. Voice hides itself where MediaRecorder is missing. */
  voice?: boolean
  mine?: boolean
  signInHref?: string
  /** Replace the server actions (tests, demos, custom transport). */
  onSubmit?: (payload: ReturnType<typeof buildReportPayload>) => Promise<SubmitResult>
  loadMine?: () => Promise<MineResult>
  /** Uploads a voice note; returns its key, or null on any failure. Default: the Tauri `report_upload` command. */
  onUpload?: (blob: Blob, filename: string) => Promise<string | null>
  /** Controlled open state. The block also opens on `window.dispatchEvent(new CustomEvent("open-report-issue", { detail: { description } }))`. */
  open?: boolean
  onOpenChange?: (open: boolean) => void
  className?: string
  iconClassName?: string
}

export function ReportIssue({
  variant = "none",
  lang,
  signedIn = true,
  lowFloor = false,
  appVersion,
  lockVersion,
  strings,
  voice: voiceEnabled = true,
  mine: mineEnabled = true,
  signInHref = "/login",
  onSubmit = submitReport,
  loadMine = myReports,
  onUpload = uploadReportFile,
  open: openProp,
  onOpenChange,
  className,
  iconClassName,
}: ReportIssueProps) {
  const params = useParams<{ lang?: string }>()
  const activeLang: ReportLang = lang ?? (params?.lang === "ar" ? "ar" : "en")
  const dir = activeLang === "ar" ? "rtl" : "ltr"
  const t = React.useMemo(
    () => resolveDictionary(activeLang, strings),
    [activeLang, strings]
  )
  const isDesktop = useMediaQuery(DESKTOP_QUERY)

  const [openState, setOpenState] = React.useState(false)
  const open = openProp ?? openState
  const setOpen = React.useCallback(
    (next: boolean) => {
      setOpenState(next)
      onOpenChange?.(next)
    },
    [onOpenChange]
  )
  const [seed, setSeed] = React.useState<string | undefined>()

  // Keep the last console errors from the moment the page loads, not the moment the dialog opens.
  React.useEffect(() => {
    installConsoleBuffer()
  }, [])

  // The chatbot's "Report a problem" opens this with the member's own text to edit.
  React.useEffect(() => {
    const onEvent = (event: Event) => {
      const text = (event as CustomEvent<{ description?: string }>).detail
        ?.description
      setSeed(typeof text === "string" ? text.slice(0, REPORT_LIMITS.maxChars) : undefined)
      setOpen(true)
    }
    window.addEventListener("open-report-issue", onEvent)
    return () => window.removeEventListener("open-report-issue", onEvent)
  }, [setOpen])

  const panel = (
    <ReportPanel
      t={t}
      lang={activeLang}
      signedIn={signedIn}
      lowFloor={lowFloor}
      appVersion={appVersion}
      lockVersion={lockVersion}
      voiceEnabled={voiceEnabled}
      mineEnabled={mineEnabled}
      signInHref={signInHref}
      onSubmit={onSubmit}
      loadMine={loadMine}
      onUpload={onUpload}
      seed={seed}
      onClose={() => setOpen(false)}
    />
  )

  return (
    <>
      <ReportTrigger
        variant={variant}
        label={t.triggerText}
        ariaLabel={t.triggerAriaLabel}
        onClick={() => {
          setSeed(undefined)
          setOpen(true)
        }}
        className={className}
        iconClassName={iconClassName}
      />

      {isDesktop ? (
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogContent
            dir={dir}
            data-report-ignore=""
            className="max-h-[90dvh] gap-4 overflow-y-auto sm:max-w-lg"
          >
            <DialogHeader className="text-start">
              <DialogTitle>{t.title}</DialogTitle>
              <DialogDescription>{t.description}</DialogDescription>
            </DialogHeader>
            {open && panel}
          </DialogContent>
        </Dialog>
      ) : (
        <MobileSheet open={open} onOpenChange={setOpen} dir={dir} t={t}>
          {open && panel}
        </MobileSheet>
      )}
    </>
  )
}
