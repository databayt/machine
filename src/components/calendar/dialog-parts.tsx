"use client"

// calendar — what the editor and the details window share: the language picker, the label class and the error line.
import { errorText } from "./words"

export const tr = (isAr: boolean) => (k: { en: string; ar: string }) => (isAr ? k.ar : k.en)

export const label = "text-muted-foreground mb-1 block text-xs"

export function ErrorLine({ error, isAr }: { error: unknown; isAr: boolean }) {
  if (!error) return null
  return (
    <p role="alert" className="text-destructive text-sm">
      {tr(isAr)(errorText(error))}
    </p>
  )
}
