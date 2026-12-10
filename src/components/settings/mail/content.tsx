"use client"

// settings › mail — one card per mailbox: connection, display name, signature. `?view=mail` on the settings route.
import { useCallback, useEffect, useState } from "react"

import type { Locale } from "@/components/local/config"
import { tr } from "../../chat/config"
import { mailAccounts } from "../../messages/actions"
import { loadMailSettings, type MailSetting } from "../../messages/composer/api"
import { words } from "../../messages/composer/copy"
import type { MailAccount } from "../../messages/types"
import { OpenInMachine, useInMachine } from "../../shell/content"
import { PageShell } from "../../shell/page"
import { AccountCard } from "./account-card"

export default function MailSettings({ lang }: { lang: Locale }) {
  const isAr = lang === "ar"
  const t = tr(isAr)
  const inApp = useInMachine()
  const [accounts, setAccounts] = useState<MailAccount[] | null>(null)
  const [settings, setSettings] = useState<MailSetting[]>([])

  const load = useCallback(async () => {
    const [a, s] = await Promise.all([mailAccounts().catch(() => [] as MailAccount[]), loadMailSettings()])
    setAccounts(a)
    setSettings(s)
  }, [])

  useEffect(() => {
    if (inApp) void load()
  }, [inApp, load])

  return (
    <PageShell title={t(words.mailTitle)}>
      {inApp === false ? (
        <OpenInMachine lang={lang} />
      ) : (
        <div className="flex w-full max-w-2xl flex-col gap-4">
          <p className="text-muted-foreground text-sm">{t(words.mailLead)}</p>
          {accounts?.length === 0 && <p className="text-muted-foreground text-sm">{t(words.noAccounts)}</p>}
          {(accounts ?? []).map((a) => (
            <AccountCard key={a.address} isAr={isAr} account={a} setting={settings.find((s) => s.address === a.address)} onChanged={() => void load()} />
          ))}
        </div>
      )}
    </PageShell>
  )
}
