// social — a platform's mark, drawn small and plain (lucide ships no brand marks). An unknown platform shows a globe.
// With `color` the marks are the brands' own (Facebook blue, Instagram gradient, WhatsApp green...), as plain SVG paths; without it
// they are one-colour (the queue's meta line, the post card).
import { GlobeIcon, MessageCircleIcon } from "lucide-react"
import { useId } from "react"

const WHITE = "#fff"

const COLOR = new Set(["facebook", "instagram", "linkedin", "tiktok", "whatsapp", "x", "twitter", "snapchat"])

/** The platform's own colours (only for a name in COLOR). */
function ColorMark({ name: key, className }: { name: string; className: string }) {
  const gid = useId()
  const svg = (children: React.ReactNode) => (
    <svg viewBox="0 0 24 24" className={className} aria-hidden>
      {children}
    </svg>
  )
  if (key === "facebook")
    return svg(
      <>
        <circle cx="12" cy="12" r="11" fill="#1877F2" />
        <path fill={WHITE} d="M13.5 22v-8h2.6l.4-3.1h-3V9c0-.9.3-1.5 1.6-1.5h1.7V4.7c-.3 0-1.3-.1-2.4-.1-2.4 0-4 1.4-4 4.1v2.2H7.7V14h2.7v8z" />
      </>,
    )
  if (key === "instagram")
    return svg(
      <>
        <defs>
          <linearGradient id={gid} x1="0" y1="1" x2="1" y2="0">
            <stop offset="0" stopColor="#FEDA75" />
            <stop offset=".35" stopColor="#FA7E1E" />
            <stop offset=".6" stopColor="#D62976" />
            <stop offset=".8" stopColor="#962FBF" />
            <stop offset="1" stopColor="#4F5BD5" />
          </linearGradient>
        </defs>
        <rect x="1.5" y="1.5" width="21" height="21" rx="6" fill={`url(#${gid})`} />
        <rect x="5.5" y="5.5" width="13" height="13" rx="4" fill="none" stroke={WHITE} strokeWidth="1.6" />
        <circle cx="12" cy="12" r="3.1" fill="none" stroke={WHITE} strokeWidth="1.6" />
        <circle cx="16.1" cy="7.9" r=".95" fill={WHITE} />
      </>,
    )
  if (key === "linkedin")
    return svg(
      <>
        <rect x="1.5" y="1.5" width="21" height="21" rx="4" fill="#0A66C2" />
        <path fill={WHITE} d="M5.5 9.5h2.7V18H5.5zM6.85 5.4a1.55 1.55 0 110 3.1 1.55 1.55 0 010-3.1zM10 9.5h2.6v1.2c.4-.7 1.3-1.4 2.7-1.4 2.8 0 3.3 1.8 3.3 4.2V18h-2.7v-4.1c0-1 0-2.2-1.4-2.2s-1.6 1.1-1.6 2.2V18H10z" />
      </>,
    )
  if (key === "tiktok") {
    const note = "M12.5 1h3.4c.1 1.5.7 3.1 1.8 4.2 1.1 1.1 2.7 1.6 4.2 1.8v3.5c-1.4 0-2.9-.3-4.2-1-.6-.3-1.1-.6-1.6-.9v8.7a6.4 6.4 0 11-6.4-6.4c.3 0 .6 0 .9.1v3.6a2.9 2.9 0 100 5.7 2.9 2.9 0 002.7-3V1z"
    return svg(
      <>
        <path d={note} transform="translate(-.8 .6)" fill="#25F4EE" />
        <path d={note} transform="translate(.8 -.6)" fill="#FE2C55" />
        <path d={note} fill="currentColor" />
      </>,
    )
  }
  if (key === "whatsapp")
    return svg(
      <>
        <circle cx="12" cy="12" r="11" fill="#25D366" />
        <path fill="none" stroke={WHITE} strokeWidth="1.6" strokeLinejoin="round" d="M12 5.2a6.8 6.8 0 00-5.8 10.3L5.3 18.7l3.3-.9A6.8 6.8 0 1012 5.2z" />
        <path fill={WHITE} d="M9.6 8.9c.2-.4.5-.4.7-.4l.5.1.7 1.5c0 .2 0 .4-.2.6l-.4.5c.6 1.1 1.4 1.8 2.6 2.4l.5-.6c.2-.2.4-.2.6-.1l1.4.7c.2.1.2.4.1.7-.2.6-.9 1.1-1.6 1.1-1.9-.2-4.5-2-5.1-4.5-.1-.7.1-1.5.2-2z" />
      </>,
    )
  if (key === "x" || key === "twitter")
    return svg(<path fill="currentColor" d="M17.8 3h3L14.2 10.5 22 21h-6.1l-4.8-6.3L5.6 21h-3l7.1-8.1L2.2 3h6.2l4.3 5.7zm-1 16.2h1.7L7.4 4.7H5.6z" />)
  if (key === "snapchat")
    return svg(
      <>
        <rect x="1.5" y="1.5" width="21" height="21" rx="5" fill="#FFFC00" />
        <path fill={WHITE} stroke="#1a1a1a" strokeWidth=".9" strokeLinejoin="round" d="M12 4.6c-2.3 0-3.7 1.6-3.7 3.7v1.5c-.5.1-1 .1-1.2.3-.2.3.1.6.6.8.4.1.7.3.5.7-.5 1.1-1.3 1.7-2.4 2 .1.5 1 .6 1.7.8.2.4.1.9.6.9.4 0 .9-.2 1.5-.1.9.1 1.6 1.7 3.4 1.7s2.5-1.6 3.4-1.7c.6-.1 1.1.1 1.5.1.5 0 .4-.5.6-.9.7-.2 1.6-.3 1.7-.8-1.1-.3-1.9-.9-2.4-2-.2-.4.1-.6.5-.7.5-.2.8-.5.6-.8-.2-.2-.7-.2-1.2-.3V8.3c0-2.1-1.4-3.7-3.7-3.7z" />
      </>,
    )
  return null
}

export function PlatformIcon({ id, className = "size-4", color }: { id: string | null | undefined; className?: string; /** The brand's own colours instead of one. */ color?: boolean }) {
  const key = (id ?? "").toLowerCase()
  if (color && COLOR.has(key)) return <ColorMark name={key} className={className} />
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
