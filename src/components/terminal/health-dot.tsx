// terminal — a card's quiet health dot; nothing when the card has no reading.
import { dotClass, dotTitle, type Health } from "./health"

/** A card's quiet health dot; nothing when the card has no reading. */
export function HealthDot({ h, isAr }: { h: Health | undefined; isAr: boolean }) {
  if (!h) return null
  const title = dotTitle(h, isAr)
  return <span role="img" title={title} aria-label={title} className={dotClass(h.level)} />
}
