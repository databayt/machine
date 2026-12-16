"use client"

// docs/passes-map — the passes of a chat message as a network, drawn by the Video Network tab's own map: tap a scenario to light the
// passes it goes through and the places its words reach, and read beside the map what each one does and why the others stay dark.
import { useState } from "react"

import { tr } from "@/components/chat/config"
import type { Locale } from "@/components/local/config"

import { NetworkMap } from "../production/network-map"
import { darkPasses, leaves, litPasses, litScenario, sceneOf } from "./passes-map-pure"
import { NETS, PASSES } from "./stations/passes-table"

const copy = {
  message: { en: "Message", ar: "الرسالة" },
  scenario: { en: "Scenario", ar: "الحالة" },
  pass: { en: "Pass", ar: "الخطوة" },
  reaches: { en: "Reaches", ar: "تصل إلى" },
  runs: { en: "Runs", ar: "تعمل" },
  skipped: { en: "Skipped", ar: "لا تعمل" },
  leaves: { en: "Leaves this computer to", ar: "تخرج من هذا الجهاز إلى" },
  stays: { en: "Nothing leaves this computer.", ar: "لا شيء يخرج من هذا الجهاز." },
}

export function PassesMap({ lang }: { lang: Locale }) {
  const isAr = lang === "ar"
  const t = tr(isAr)
  const [picked, setPicked] = useState("open")
  const scene = sceneOf(picked)
  const [lit, dark, out] = [litPasses(scene), darkPasses(scene), leaves(scene)]
  const list = (names: string[]) => names.join(isAr ? "، " : ", ")
  return (
    <div className="flex h-full min-h-0 shrink-0 gap-8">
      <div className="max-h-full w-[760px] shrink-0 overflow-y-auto">
        <NetworkMap
          lit={litScenario(picked)}
          isAr={isAr}
          t={t}
          canStage={false}
          onStage={() => {}}
          onLane={setPicked}
          heads={[t(copy.message), t(copy.scenario), t(copy.pass), t(copy.reaches)]}
          toolName={(id) => t(NETS.find((n) => n.id === id)!.label)}
        />
      </div>
      <div className="flex max-h-full w-96 shrink-0 flex-col gap-4 overflow-y-auto pe-2 text-sm leading-relaxed" aria-live="polite">
        <div>
          <p className="font-semibold">{t(scene.label)}</p>
          <p>{t(scene.say)}</p>
          <p className="mt-2 text-muted-foreground">{t(scene.ends)}</p>
          <p className="mt-2">{out.length ? `${t(copy.leaves)}: ${list(out.map((n) => t(n.label)))}` : t(copy.stays)}</p>
        </div>
        <div>
          <p className="font-semibold">{`${t(copy.runs)} (${lit.length}/${PASSES.length})`}</p>
          <ul className="mt-1 flex flex-col gap-2">
            {lit.map(({ pass, nets }) => (
              <li key={pass.id}>
                <span className="font-medium">{t(pass.label)}</span>
                {nets.length > 0 && <span className="text-emerald-600 dark:text-emerald-400">{` · ${list(nets.map((n) => t(n.label)))}`}</span>}
                <span className="block text-muted-foreground">{t(pass.does)}</span>
              </li>
            ))}
          </ul>
        </div>
        {dark.length > 0 && (
          <div>
            <p className="font-semibold">{`${t(copy.skipped)} (${dark.length})`}</p>
            <ul className="mt-1 flex flex-col gap-2 text-muted-foreground">
              {dark.map((p) => (
                <li key={p.id}>
                  <span className="font-medium">{t(p.label)}</span>
                  <span className="block">{t(p.when)}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </div>
  )
}
