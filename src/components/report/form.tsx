"use client"

// report — the new-report form: the description, the category, the optional details, the voice note and Send.
import { Loader2 } from "lucide-react"

import { Button } from "@/components/ui/button"
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select"
import { Textarea } from "@/components/ui/textarea"

import { DetailsFields } from "./details"
import { REPORT_CATEGORY_LABELS, format, type ReportDict, type ReportLang } from "./dictionary"
import { REPORT_CATEGORIES, REPORT_LIMITS, type ReportCategory, type ReportSeverity } from "./limits"
import type { floorFor } from "./payload"
import type { useVoiceRecorder } from "./voice"
import { VoiceBox } from "./voice-box"

export interface ReportFormProps {
  t: ReportDict
  lang: ReportLang
  description: string
  setDescription: (v: string) => void
  category: ReportCategory
  setCategory: (v: ReportCategory) => void
  steps: string
  setSteps: (v: string) => void
  expected: string
  setExpected: (v: string) => void
  actual: string
  setActual: (v: string) => void
  severity: ReportSeverity | ""
  setSeverity: (v: ReportSeverity | "") => void
  voice: ReturnType<typeof useVoiceRecorder>
  voiceEnabled: boolean
  error: string | null
  cooldownActive: boolean
  sending: boolean
  canSend: boolean
  ok: boolean
  trimmed: string
  floor: ReturnType<typeof floorFor>
  send: () => Promise<void>
}

export function ReportForm({
  t, lang, description, setDescription, category, setCategory, steps, setSteps, expected, setExpected, actual, setActual,
  severity, setSeverity, voice, voiceEnabled, error, cooldownActive, sending, canSend, ok, trimmed, floor, send,
}: ReportFormProps) {
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault()
        void send()
      }}
    >
      <div className="flex flex-col gap-2">
        <Textarea
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
              e.preventDefault()
              void send()
            }
          }}
          placeholder={t.descriptionPlaceholder}
          maxLength={REPORT_LIMITS.maxChars}
          className="min-h-28"
          autoFocus
          aria-label={t.title}
          enterKeyHint="enter"
        />
        <p className="text-muted-foreground text-xs" aria-live="polite">
          {!ok
            ? trimmed.length < floor.minChars
              ? format(t.descriptionHint, { count: trimmed.length, min: floor.minChars })
              : format(t.minHint, { min: floor.minChars })
            : t.readyHint}
        </p>
      </div>

      <label className="flex flex-col gap-1.5 text-sm font-medium">
        {t.categoryLabel}
        <NativeSelect
          className="w-full font-normal"
          value={category}
          onChange={(e) => setCategory(e.target.value as ReportCategory)}
        >
          {REPORT_CATEGORIES.map((c) => (
            <NativeSelectOption key={c} value={c}>
              {REPORT_CATEGORY_LABELS[lang][c]}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </label>

      <DetailsFields
        t={t}
        steps={steps}
        setSteps={setSteps}
        expected={expected}
        setExpected={setExpected}
        actual={actual}
        setActual={setActual}
        severity={severity}
        setSeverity={setSeverity}
      />

      {voiceEnabled && voice.supported && <VoiceBox t={t} voice={voice} voiceEnabled={voiceEnabled} />}

      {error && (
        <p className="text-destructive text-sm" role="alert">
          {error}
        </p>
      )}
      {cooldownActive && (
        <p className="text-muted-foreground text-xs">{t.cooldown}</p>
      )}

      <Button type="submit" disabled={!canSend}>
        {sending ? (
          <>
            <Loader2 className="animate-spin" aria-hidden />
            {t.submitting}
          </>
        ) : (
          t.send
        )}
      </Button>
    </form>
  )
}
