"use client"

// mathematics — the Wallet: the Docs screen over the guide's `wallet` folder (one copy of the text), with live widgets in the
// places its pages name: the made-up rounds, your grid and score, what you are owed, and a ledger anyone can verify. A
// transparent ledger (a local hash chain), not a blockchain. `?view=points` opens what you are owed.
import { Suspense, useEffect, useMemo, useState } from "react"
import { useSearchParams } from "next/navigation"

import { tr } from "@/components/chat/config"
import type { Locale } from "@/components/local/config"

import Finder from "../docs/finder"
import { WALLET } from "../docs/guide/wallet/index"
import { PagesContext } from "../docs/pages"
import { DocsNavContext } from "../docs/step-dialog"
import { FsContext, FullScreenButton } from "../docs/strip"
import { under } from "../docs/under-pure"
import { useInMachine } from "../shell/content"
import { PageShell } from "../shell/page"
import { copy } from "./config"
import { WalletSkeleton } from "./loading"
import { walletSlots } from "./slots"
import { useWallet } from "./use-wallet"

const PAGES = under("wallet", WALLET)
const FIRST = "wallet-model"
const OWED = "wallet-owed"
/** The Docs screen's own frame: the strip fills the window under Back's line, to its end edge. */
const SHELL = "-me-6 min-h-0 max-w-none flex-1 lg:-me-16"

export default function WalletContent({ lang }: { lang: Locale }) {
  return (
    <Suspense
      fallback={
        <PageShell title={tr(lang === "ar")(copy.title)} className={SHELL}>
          <WalletSkeleton />
        </PageShell>
      }
    >
      <Wallet lang={lang} />
    </Suspense>
  )
}

function Wallet({ lang }: { lang: Locale }) {
  const t = tr(lang === "ar")
  const inApp = useInMachine()
  // The query is read in the client: a static export cannot read it on the server.
  const view = useSearchParams().get("view")
  const [id, setId] = useState(view === "points" ? OWED : FIRST)
  useEffect(() => {
    if (view === "points") setId(OWED)
  }, [view])
  // Full screen is held here, above the strip, so a new page keeps it.
  const [fsOn, setFsOn] = useState(false)
  const fs = useMemo(() => ({ on: fsOn, set: setFsOn }), [fsOn])
  const data = useWallet(inApp)

  return (
    <PagesContext value={PAGES}>
      <DocsNavContext value={setId}>
        <FsContext value={fs}>
          <PageShell title={t(copy.title)} className={SHELL} aside={<FullScreenButton lang={lang} />}>
            <Finder lang={lang} id={id} onPick={setId} live={walletSlots(lang, inApp, data)} />
          </PageShell>
        </FsContext>
      </DocsNavContext>
    </PagesContext>
  )
}
