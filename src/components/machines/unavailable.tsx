"use client"

import { Button } from "@/components/ui/button"

import type { Copy } from "../chat/config"
import { copy } from "./config"
import type { Failure, RegisterCode } from "./format"

type T = (c: Copy) => string

/** Why the registry is empty, in words that match the cause: not registered (with the button), a refused registration, or no connection. */
export function Unavailable({
  failure, t, registering, error, onRegister,
}: {
  failure: Failure | null
  t: T
  registering: boolean
  error: RegisterCode | "other" | null
  onRegister: () => void
}) {
  if (!failure) return <p className="text-muted-foreground text-sm">{t(copy.loading)}</p>
  if (failure === "unreachable") return <p className="text-muted-foreground text-sm">{t(copy.failed)}</p>
  return (
    <div className="bg-background flex w-fit max-w-xl flex-col gap-3 rounded-2xl p-4">
      <div className="flex flex-col gap-1">
        <p className="font-medium">{t(failure === "auth" ? copy.rejected : copy.notRegistered)}</p>
        {failure === "no-token" && <p className="text-muted-foreground text-sm">{t(copy.notRegisteredHint)}</p>}
      </div>
      {error && <p className="text-destructive text-sm">{t(copy.registerErrors[error])}</p>}
      <div>
        <Button onClick={onRegister} disabled={registering} className="rounded-full">
          {t(registering ? copy.registering : copy.register)}
        </Button>
      </div>
    </div>
  )
}
