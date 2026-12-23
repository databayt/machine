"use client"

// One step of a plan, opened for a change before Accept: what is done, by which department, how, and what proves it.
import { useState } from "react"

import { Input } from "@/components/ui/input"
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select"
import { tr } from "../chat/config"
import { DEPARTMENTS } from "../plugins/registry"
import type { PlanStep, StepEdit } from "./actions"
import { copy } from "./config"
import { LANES, STEP_AGENTS, laneLabel, readsOnly } from "./pure"

const quiet = "shrink-0 whitespace-nowrap text-sm text-muted-foreground transition-colors hover:text-foreground disabled:opacity-50"

export function StepEditor({ step, only, busy, isAr, onSave, onClose }: { step: PlanStep; /** The last step left: it cannot be removed. */ only: boolean; busy: boolean; isAr: boolean; onSave: (e: StepEdit) => void; onClose: () => void }) {
  const t = tr(isAr)
  const [title, setTitle] = useState(step.title)
  const [acceptance, setAcceptance] = useState(step.acceptance)
  const [dept, setDept] = useState(step.dept)
  const [lane, setLane] = useState(step.lane)
  const [agent, setAgent] = useState(step.agent ?? "claude")
  const save = (drop: boolean) =>
    onSave({
      n: step.n,
      title: title.trim() !== step.title ? title : null,
      acceptance: acceptance.trim() !== step.acceptance ? acceptance : null,
      dept: dept !== step.dept ? dept : null,
      lane: lane !== step.lane ? lane : null,
      agent: readsOnly(lane) && agent !== (step.agent ?? "claude") ? agent : null,
      drop,
    })
  return (
    <form
      className="flex min-w-0 flex-col gap-2"
      onSubmit={(e) => {
        e.preventDefault()
        save(false)
      }}
    >
      <Input dir="auto" value={title} aria-label={t(copy.stepTitle)} onChange={(e) => setTitle(e.target.value)} autoFocus />
      <Input dir="auto" value={acceptance} aria-label={t(copy.stepProof)} onChange={(e) => setAcceptance(e.target.value)} />
      <div className="flex flex-wrap items-center gap-2">
        <NativeSelect value={dept} aria-label={t(copy.stepDept)} onChange={(e) => setDept(e.target.value)}>
          {!DEPARTMENTS.some((d) => d.name === dept) && <NativeSelectOption value={dept}>{dept}</NativeSelectOption>}
          {DEPARTMENTS.map((d) => (
            <NativeSelectOption key={d.name} value={d.name}>
              {t(d.title)}
            </NativeSelectOption>
          ))}
        </NativeSelect>
        <NativeSelect value={lane} aria-label={t(copy.stepLane)} onChange={(e) => setLane(e.target.value)}>
          {LANES.map((l) => (
            <NativeSelectOption key={l} value={l}>
              {laneLabel(l, isAr)}
            </NativeSelectOption>
          ))}
        </NativeSelect>
        {readsOnly(lane) && (
          <NativeSelect value={agent} aria-label={t(copy.stepAgent)} onChange={(e) => setAgent(e.target.value)}>
            {STEP_AGENTS.map((a) => (
              <NativeSelectOption key={a.id} value={a.id}>
                {a.name}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        )}
        <button type="submit" className={`${quiet} font-medium text-foreground`} disabled={busy || !title.trim() || !acceptance.trim()}>
          {t(busy ? copy.checking : copy.save)}
        </button>
        {!only && (
          <button type="button" className={quiet} disabled={busy} onClick={() => save(true)}>
            {t(copy.remove)}
          </button>
        )}
        <button type="button" className={quiet} disabled={busy} onClick={onClose}>
          {t(copy.cancel)}
        </button>
      </div>
    </form>
  )
}
