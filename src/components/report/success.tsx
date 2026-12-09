"use client"

// report — the view after a report is sent: its reference to copy, and what to do next.
import * as React from "react"
import { Check, Copy } from "lucide-react"

import { Button } from "@/components/ui/button"

import { format, type ReportDict } from "./dictionary"
import type { SubmitResult } from "./schema"

export function SuccessView({
  t,
  result,
  attachmentFailed,
  onAnother,
  onClose,
  onMine,
}: {
  t: ReportDict
  result: Extract<SubmitResult, { ok: true }>
  attachmentFailed: boolean
  onAnother: () => void
  onClose: () => void
  onMine?: () => void
}) {
  const [copied, setCopied] = React.useState(false)
  return (
    <div className="flex flex-col items-center gap-3 py-4 text-center" role="status">
      <span className="bg-primary/10 text-primary inline-flex size-12 items-center justify-center rounded-full">
        <Check className="size-6" aria-hidden />
      </span>
      {/* Honest: a number only when a GitHub issue exists. */}
      <p className="text-base font-medium">
        {result.status === "filed" && result.issue
          ? format(t.successFiled, { id: result.issue.number })
          : t.successReceived}
      </p>
      <p className="text-muted-foreground flex items-center gap-2 text-sm">
        {t.refLabel}
        <bdi className="text-foreground font-mono">{result.ref}</bdi>
        <button
          type="button"
          aria-label={t.copyRef}
          onClick={() => {
            void navigator.clipboard?.writeText(result.ref).then(() => {
              setCopied(true)
              setTimeout(() => setCopied(false), 1500)
            })
          }}
          className="hover:bg-accent inline-flex size-7 items-center justify-center rounded-md"
        >
          {copied ? <Check className="size-3.5" aria-hidden /> : <Copy className="size-3.5" aria-hidden />}
        </button>
        {copied && <span className="sr-only">{t.copied}</span>}
      </p>
      {attachmentFailed && (
        <p className="text-muted-foreground text-xs">{t.attachmentFailed}</p>
      )}
      <div className="mt-2 flex flex-wrap justify-center gap-2">
        {onMine && (
          <Button type="button" variant="outline" size="sm" onClick={onMine}>
            {t.viewMine}
          </Button>
        )}
        <Button type="button" variant="outline" size="sm" onClick={onAnother}>
          {t.sendAnother}
        </Button>
        <Button type="button" size="sm" onClick={onClose}>
          {t.close}
        </Button>
      </div>
    </div>
  )
}
