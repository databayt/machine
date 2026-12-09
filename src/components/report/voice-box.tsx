"use client"

// report — the voice note box: record, stop, listen back, remove.
import { Mic, Square, Trash2 } from "lucide-react"

import { Button } from "@/components/ui/button"

import { format, type ReportDict } from "./dictionary"
import { REPORT_LIMITS } from "./limits"
import type { useVoiceRecorder } from "./voice"

interface VoiceBoxProps {
  t: ReportDict
  voice: ReturnType<typeof useVoiceRecorder>
  voiceEnabled: boolean
}

export function VoiceBox({ t, voice, voiceEnabled }: VoiceBoxProps) {
  return (
    <div className="flex flex-col gap-3 rounded-lg border p-3">
      {voiceEnabled && voice.supported && (
        <div className="flex flex-wrap items-center gap-2">
          {voice.phase === "recording" ? (
            <>
              <Button type="button" variant="destructive" size="sm" onClick={voice.stop}>
                <Square className="size-3.5" aria-hidden />
                {t.voiceStop}
              </Button>
              <span className="text-muted-foreground text-xs tabular-nums" aria-live="off">
                {format(t.voiceRecording, {
                  seconds: voice.elapsed,
                  max: REPORT_LIMITS.audio.maxSeconds,
                })}
              </span>
            </>
          ) : voice.note ? (
            <>
              <audio src={voice.note.url} controls className="h-9 max-w-full" />
              <span className="text-muted-foreground text-xs">
                {format(t.voiceReady, { seconds: voice.note.seconds })}
              </span>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                onClick={voice.remove}
                aria-label={t.voiceRemove}
              >
                <Trash2 aria-hidden />
              </Button>
            </>
          ) : (
            <Button type="button" variant="outline" size="sm" onClick={() => void voice.start()}>
              <Mic className="size-3.5" aria-hidden />
              {t.voiceRecord}
            </Button>
          )}
          {voice.phase === "denied" && (
            <p className="text-destructive w-full text-xs" role="alert">
              {t.voiceDenied}
            </p>
          )}
        </div>
      )}
    </div>
  )
}
