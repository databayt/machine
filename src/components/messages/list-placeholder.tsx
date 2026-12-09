"use client"

// What the list shows in place of its rows when there is nothing to read: why the mailboxes could not be read, a mailbox that is
// not connected, or the skeleton while they load.
import { Button } from "@/components/ui/button"
import type { Locale } from "@/components/local/config"

import { tr } from "../chat/config"
import { copy, type Text } from "./config"
import { MailListSkeleton } from "./loading"
import type { MailAccount } from "./types"

export function ListPlaceholder({
  lang,
  accounts,
  accountsError,
  showConnect,
  onConnect,
}: {
  lang: Locale
  accounts: MailAccount[] | null
  accountsError: Text | null
  /** The open mailbox is a single one and not connected. */
  showConnect: boolean
  onConnect: () => void
}) {
  const t = tr(lang === "ar")
  return accountsError ? (
    <p role="alert" className="text-destructive px-4 py-3 text-sm">
      {t(accountsError)}
    </p>
  ) : accounts && showConnect ? (
    <div className="flex flex-col items-start gap-2 px-4 py-4">
      <p className="text-muted-foreground text-sm">{t(copy.notConnected)}</p>
      <Button size="sm" onClick={onConnect}>
        {t(copy.connect)}
      </Button>
    </div>
  ) : accounts === null ? (
    <MailListSkeleton />
  ) : null
}
