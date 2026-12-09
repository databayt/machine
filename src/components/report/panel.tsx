"use client"

// report — the panel inside the dialog or sheet: the New / My reports tabs, the send flow (voice upload, payload,
// submit, cooldown), and which view shows: the form, the success page or the list.
import * as React from "react"

import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"

import { myReports, submitReport, uploadReportFile } from "./actions"
import { getConsoleErrors } from "./console-buffer"
import { COOLDOWN_MS, ERROR_KEY } from "./config"
import type { ReportDict, ReportLang } from "./dictionary"
import { ReportForm } from "./form"
import type { ReportCategory, ReportSeverity } from "./limits"
import { MyReports } from "./my-reports"
import { buildReportPayload, collectContext, floorFor, meetsFloor } from "./payload"
import type { ReportIssueProps } from "./report-issue"
import type { SubmitResult } from "./schema"
import { SuccessView } from "./success"
import { useCooldown } from "./use-cooldown"
import { useVoiceRecorder } from "./voice"

type Phase =
  | { name: "form" }
  | { name: "sending" }
  | { name: "success"; result: Extract<SubmitResult, { ok: true }>; attachmentFailed: boolean }


export interface PanelProps {
  t: ReportDict
  lang: ReportLang
  signedIn: boolean
  lowFloor: boolean
  appVersion?: string
  lockVersion?: string
  voiceEnabled: boolean
  mineEnabled: boolean
  signInHref: string
  onSubmit: NonNullable<ReportIssueProps["onSubmit"]>
  loadMine: NonNullable<ReportIssueProps["loadMine"]>
  onUpload: NonNullable<ReportIssueProps["onUpload"]>
  seed?: string
  onClose: () => void
}


export function ReportPanel(props: PanelProps) {
  const { t, lang, signedIn, lowFloor } = props
  const [tab, setTab] = React.useState<"new" | "mine">("new")
  const [phase, setPhase] = React.useState<Phase>({ name: "form" })
  const [error, setError] = React.useState<string | null>(null)

  const [description, setDescription] = React.useState(props.seed ?? "")
  const [category, setCategory] = React.useState<ReportCategory>("other")
  const [steps, setSteps] = React.useState("")
  const [expected, setExpected] = React.useState("")
  const [actual, setActual] = React.useState("")
  const [severity, setSeverity] = React.useState<ReportSeverity | "">("")

  const voice = useVoiceRecorder()

  const [cooldownUntil, setCooldownUntil] = React.useState<number | null>(null)
  const cooldownActive = useCooldown(cooldownUntil)

  const floor = floorFor({ signedIn, lowFloor })
  const trimmed = description.trim()
  const ok = meetsFloor(description, floor)
  const canSend =
    ok &&
    phase.name === "form" &&
    !cooldownActive &&
    voice.phase !== "recording"

  async function send() {
    if (!canSend) return
    setPhase({ name: "sending" })
    setError(null)

    let attachmentFailed = false
    let voiceKey: string | undefined
    if (voice.note) {
      const ext = voice.note.blob.type.includes("mp4") ? "m4a" : "webm"
      voiceKey =
        (await props.onUpload(voice.note.blob, `voice.${ext}`)) ?? undefined
      attachmentFailed ||= !voiceKey
    }

    const payload = buildReportPayload({
      description,
      category,
      steps,
      expected,
      actual,
      severityHint: severity || undefined,
      context: collectContext(window, lang),
      consoleErrors: getConsoleErrors(),
      appVersion: props.appVersion,
      lockVersion: props.lockVersion,
      voiceKey,
    })

    let result: SubmitResult
    try {
      result = await props.onSubmit(payload)
    } catch {
      result = { ok: false, error: "unavailable" }
    }

    if (result.ok) {
      setCooldownUntil(Date.now() + COOLDOWN_MS)
      setPhase({ name: "success", result, attachmentFailed })
    } else {
      setError(t[ERROR_KEY[result.error]])
      setPhase({ name: "form" })
    }
  }

  function reset() {
    setDescription("")
    setCategory("other")
    setSteps("")
    setExpected("")
    setActual("")
    setSeverity("")
    voice.remove()
    setError(null)
    setPhase({ name: "form" })
  }

  const showTabs = props.mineEnabled

  return (
    <div className="flex min-h-0 flex-col gap-4">
      {showTabs && (
        <Tabs value={tab} onValueChange={(v) => setTab(v as "new" | "mine")}>
          <TabsList className="w-full">
            <TabsTrigger value="new">{t.tabNew}</TabsTrigger>
            <TabsTrigger value="mine">{t.tabMine}</TabsTrigger>
          </TabsList>
        </Tabs>
      )}

      {tab === "mine" && showTabs ? (
        <MyReports
          t={t}
          locale={lang}
          load={props.loadMine}
          signInHref={props.signInHref}
        />
      ) : phase.name === "success" ? (
        <SuccessView
          t={t}
          result={phase.result}
          attachmentFailed={phase.attachmentFailed}
          onAnother={reset}
          onClose={props.onClose}
          onMine={showTabs ? () => setTab("mine") : undefined}
        />
      ) : (
        <ReportForm
          t={t}
          lang={lang}
          description={description}
          setDescription={setDescription}
          category={category}
          setCategory={setCategory}
          steps={steps}
          setSteps={setSteps}
          expected={expected}
          setExpected={setExpected}
          actual={actual}
          setActual={setActual}
          severity={severity}
          setSeverity={setSeverity}
          voice={voice}
          voiceEnabled={props.voiceEnabled}
          error={error}
          cooldownActive={cooldownActive}
          sending={phase.name === "sending"}
          canSend={canSend}
          ok={ok}
          trimmed={trimmed}
          floor={floor}
          send={send}
        />
      )}
    </div>
  )
}
