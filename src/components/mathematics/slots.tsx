"use client"

// mathematics/slots — the live widgets by the slot id a Wallet page names. The strip runs sideways, so each has a fixed width
// and scrolls inside when it is tall. All but "rounds" need the app.
import type { Locale } from "@/components/local/config"
import { Skeleton } from "@/components/ui/skeleton"
import { cn } from "@/lib/utils"

import { OpenInMachine } from "../shell/content"
import { ContributionGraph } from "./graph"
import { Owed } from "./owed"
import { Rounds } from "./rounds"
import { Scored } from "./scored"
import type { useWallet } from "./use-wallet"
import { Verify } from "./verify"

function Box({ narrow, children }: { narrow?: boolean; children: React.ReactNode }) {
  return <div className={cn("max-h-full shrink-0 overflow-y-auto", narrow ? "w-[24rem]" : "w-[44rem]")}>{children}</div>
}

export function walletSlots(lang: Locale, inApp: boolean | null, data: ReturnType<typeof useWallet>): Record<string, React.ReactNode> {
  const isAr = lang === "ar"
  const { raw, summary, login, activity, onData } = data
  const needsApp = (widget: React.ReactNode, narrow?: boolean) => (
    <Box narrow={narrow}>
      {inApp === null ? <Skeleton aria-hidden className="h-40 w-full" /> : inApp ? widget : <OpenInMachine lang={lang} />}
    </Box>
  )
  return {
    rounds: (
      <Box narrow>
        <Rounds isAr={isAr} />
      </Box>
    ),
    graph: needsApp(<ContributionGraph isAr={isAr} onData={onData} />),
    score: needsApp(<Scored isAr={isAr} summary={summary} login={login} activity={activity} />, true),
    verify: needsApp(<Verify isAr={isAr} raw={raw} />),
    owed: needsApp(<Owed isAr={isAr} summary={summary} login={login} />),
  }
}
