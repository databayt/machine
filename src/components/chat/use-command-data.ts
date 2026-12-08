"use client"

// chat — what the commands read: the agents installed here, the seats, the tools, and each agent's models and effort
// levels. Small reads, all through the existing actions; the models only when a command or its menu needs them.
import { useCallback, useEffect, useMemo, useRef, useState } from "react"

import { driverModels, drivers } from "../driver/actions"
import type { DriverKind } from "../driver/types"
import { tools as readTools } from "../tools/actions"
import type { ToolStatus } from "../tools/types"
import { webSeats } from "../web/actions"
import { FAMILIES, modelName } from "./model-pure"
import { buildLanes, driverOf, isMacUA, type DriverModelsLike, type Lane } from "./command-pure"
import { targetRows, type TargetRow } from "./target-pure"

export interface CommandSnapshot {
  /** Agent kinds installed; null when the read failed. */
  installed: ReadonlySet<string> | null
  seats: { id: string; name: string }[] | null
  tools: ToolStatus[] | null
  /** Ids of the installed tools; null until read, so a tool command is not offered before it is known. */
  toolIds: ReadonlySet<string> | null
  rows: TargetRow[]
  lanes: Lane[]
}

/** `/image` is offered on macOS only (the seats' picture pipeline runs there); it is a "tool" id the command list asks for. */
const onMac = (): boolean => typeof navigator !== "undefined" && isMacUA(navigator.userAgent)

const EMPTY: CommandSnapshot = { installed: null, seats: null, tools: null, toolIds: null, rows: [], lanes: [] }

/** Claude's families, for when Rust cannot say (an older app): no effort levels are invented. */
const CLAUDE_FALLBACK: DriverModelsLike = { kind: "claude", models: FAMILIES.map((f) => ({ id: f, name: modelName(f) })), free_text: false, efforts: [] }

export function useCommandData(enabled: boolean, kunName: string) {
  const [snap, setSnap] = useState<CommandSnapshot>(() => ({ ...EMPTY, toolIds: onMac() ? new Set(["image"]) : null }))
  const models = useRef<Record<string, DriverModelsLike | null>>({})
  const names = useRef(kunName)
  names.current = kunName

  /** Reads the lists; with `withModels`, each installed agent's models too. Returns what it read and keeps it for the menu. */
  const load = useCallback(
    async (withModels: boolean): Promise<CommandSnapshot> => {
      const [d, s, t] = await Promise.all([
        drivers().then((l) => new Set(l.filter((x) => x.installed).map((x) => x.kind)) as ReadonlySet<string>).catch(() => null),
        webSeats().then((l) => l.seats.map((x) => ({ id: x.id, name: x.name }))).catch(() => null),
        readTools().catch(() => null),
      ])
      const rows = targetRows(d, s ?? [], names.current)
      if (withModels) {
        const kinds = new Set<string>(["claude"])
        for (const r of rows) {
          const k = driverOf(r.target)
          if (k) kinds.add(k)
        }
        await Promise.all(
          [...kinds].map(async (k) => {
            if (k in models.current) return
            const m = await driverModels(k as DriverKind)
            // A failed read is tried again next time; Claude falls back to its families meanwhile.
            if (m) models.current[k] = m
          }),
        )
      }
      const read = { ...models.current }
      if (!read.claude) read.claude = CLAUDE_FALLBACK
      const next: CommandSnapshot = {
        installed: d,
        seats: s,
        tools: t,
        toolIds: t || onMac() ? new Set([...(t ?? []).filter((x) => x.installed).map((x) => x.id), ...(onMac() ? ["image"] : [])]) : null,
        rows,
        lanes: buildLanes(rows, read),
      }
      setSnap(next)
      return next
    },
    [],
  )

  useEffect(() => {
    if (enabled) void load(false)
  }, [enabled, load, kunName])

  return useMemo(() => ({ snap, load }), [snap, load])
}
