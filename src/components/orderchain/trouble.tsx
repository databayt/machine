// orderchain — why the loop did not go on, in the app's words when it knows the reason, else in the words it was given.
import type { T } from "../support/parts"
import { copy, troubles } from "./config"
import { troubleOf, whenOf } from "./pure"

export function TroubleLine({ error, isAr, t }: { error: string; isAr: boolean; t: T }) {
  const { code, detail } = troubleOf(error)
  const words = troubles[code]
  return (
    <p role="alert" dir={words ? undefined : "auto"} className="text-destructive line-clamp-4 text-sm">
      {words ? t(words) : detail}
      {code === "limit" && detail ? ` ${t(copy.opens)} ${whenOf(detail, new Date(), isAr ? "ar" : "en")}.` : ""}
    </p>
  )
}
