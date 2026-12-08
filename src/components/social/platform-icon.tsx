// social — a platform's mark, drawn small and plain (lucide ships no brand marks). An unknown platform shows a globe.
import { GlobeIcon, MessageCircleIcon } from "lucide-react"

export function PlatformIcon({ id, className = "size-4" }: { id: string | null | undefined; className?: string }) {
  const key = (id ?? "").toLowerCase()
  if (key === "facebook") {
    return (
      <svg viewBox="0 0 24 24" className={className} fill="currentColor" aria-hidden>
        <path d="M13.5 21v-7.6h2.6l.4-3h-3V8.5c0-.9.3-1.5 1.6-1.5h1.6V4.3c-.3 0-1.2-.1-2.3-.1-2.3 0-3.9 1.4-3.9 4v2.2H8v3h2.5V21h3z" />
      </svg>
    )
  }
  if (key === "instagram") {
    return (
      <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
        <rect x="3.5" y="3.5" width="17" height="17" rx="5" />
        <circle cx="12" cy="12" r="4" />
        <circle cx="17.2" cy="6.8" r="1" fill="currentColor" stroke="none" />
      </svg>
    )
  }
  if (key === "x" || key === "twitter") {
    return (
      <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
        <path d="M5 4.5l14 15M19 4.5l-14 15" />
      </svg>
    )
  }
  if (key === "whatsapp") return <MessageCircleIcon className={className} aria-hidden />
  return <GlobeIcon className={className} aria-hidden />
}
