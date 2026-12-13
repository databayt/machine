// sales — the glyphs of iPhone WhatsApp that the clone's own set lacks, drawn to match the phone's screenshots.
import { cn } from "@/lib/utils"

type P = { className?: string }

/** One of the clone's glyphs (public/icons/whatsapp), in the text's colour. */
export function Icon({ name, className }: { name: string; className: string }) {
  const url = `url(/icons/whatsapp/ic-wa-${name}.svg)`
  return <span aria-hidden className={cn("inline-block shrink-0 bg-current", className)} style={{ WebkitMaskImage: url, maskImage: url, WebkitMaskRepeat: "no-repeat", maskRepeat: "no-repeat", WebkitMaskSize: "contain", maskSize: "contain", WebkitMaskPosition: "center", maskPosition: "center" }} />
}

const Line = ({ className, box = "0 0 24 24", width = 1.7, children }: P & { box?: string; width?: number; children: React.ReactNode }) => (
  <svg aria-hidden viewBox={box} className={className} fill="none" stroke="currentColor" strokeWidth={width} strokeLinecap="round" strokeLinejoin="round">
    {children}
  </svg>
)

export const BellSlash = ({ className }: P) => (
  <svg aria-hidden viewBox="0 0 14 15" className={className} fill="currentColor">
    <path d="M7 1.2c-2.4 0-3.9 1.8-3.9 4.2 0 3-.9 4.1-1.5 4.8-.4.5-.1 1.1.5 1.1h9.8c.6 0 .9-.6.5-1.1-.6-.7-1.5-1.8-1.5-4.8 0-2.4-1.5-4.2-3.9-4.2Z" />
    <path d="M5.3 12.3a1.8 1.8 0 0 0 3.4 0Z" />
    <path d="M1 1.4 13 13.6" stroke="#f3f0eb" strokeWidth="2.6" />
    <path d="M1 1.4 13 13.6" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
  </svg>
)

export const Cellular = ({ className }: P) => (
  <svg aria-hidden viewBox="0 0 19 12" className={className} fill="currentColor">
    <rect x="0" y="8" width="3.4" height="4" rx="1" />
    <rect x="5.2" y="5.6" width="3.4" height="6.4" rx="1" />
    <rect x="10.4" y="3" width="3.4" height="9" rx="1" />
    <rect x="15.6" y="0" width="3.4" height="12" rx="1" />
  </svg>
)

export const Wifi = ({ className }: P) => (
  <svg aria-hidden viewBox="0 0 17 12.5" className={className} fill="currentColor">
    <path d="M8.5 0C5.2 0 2.3 1.3 0 3.4l1.7 1.8C3.5 3.5 5.9 2.5 8.5 2.5s5 1 6.8 2.7L17 3.4C14.7 1.3 11.8 0 8.5 0Z" />
    <path d="M8.5 4.3c-2.1 0-4 .8-5.4 2.2l1.8 1.8c1-.9 2.2-1.5 3.6-1.5s2.6.6 3.6 1.5l1.8-1.8a7.7 7.7 0 0 0-5.4-2.2Z" />
    <path d="M8.5 8.6c-.9 0-1.8.4-2.4 1l2.4 2.6 2.4-2.6a3.4 3.4 0 0 0-2.4-1Z" />
  </svg>
)

export const Battery = ({ className }: P) => (
  <svg aria-hidden viewBox="0 0 27 13" className={className}>
    <rect x="0.5" y="0.5" width="23" height="12" rx="3.8" fill="none" stroke="currentColor" strokeOpacity="0.4" />
    <rect x="2" y="2" width="7" height="9" rx="2.2" fill="currentColor" />
    <path d="M25 4.4c.9.3 1.5 1.1 1.5 2.1s-.6 1.8-1.5 2.1Z" fill="currentColor" fillOpacity="0.45" />
  </svg>
)

export const Back = ({ className }: P) => (
  <Line className={className} box="0 0 12 22" width={2.4}>
    <path d="M10 2 2 11l8 9" />
  </Line>
)

/** The header's call button: a handset and the little chevron of its menu. */
export const Call = ({ className }: P) => (
  <Line className={className} box="0 0 32 24" width={1.8}>
    <path d="M5.2 2.6c1-.8 2.5-.6 3.2.5l2.2 3.3c.6.9.4 2-.4 2.7L8.6 10.4c1.3 2.800 3.600 5.100 6.400 6.400l1.300-1.600c.7-.8 1.800-1 2.700-.4l3.300 2.200c1.100.7 1.300 2.200.5 3.200-1.1 1.4-2.8 2.100-4.600 1.900C10.2 21.200 2.800 13.800 1.9 5.8c-.2-1.8.5-2.500 1.900-3.600Z" transform="translate(1 0)" />
    <path d="m24.5 10 3 3 3-3" />
  </Line>
)

export const DoubleCheck = ({ className }: P) => (
  <Line className={className} box="0 0 17 11" width={1.3}>
    <path d="m1 6 3.3 3.8L11.6 1" />
    <path d="m7.4 8.4 1.3 1.4L16 1" />
  </Line>
)

export const Reply = ({ className }: P) => (
  <Line className={className}>
    <path d="M10 4 2.500 11 10 18v-4c5.500-.2 9 1.600 11.500 6 0-8-4.500-11.800-11.500-12Z" />
  </Line>
)

export const Forward = ({ className }: P) => (
  <Line className={className}>
    <path d="m14 4 7.500 7-7.500 7v-4C8.500 13.800 5 15.600 2.500 20c0-8 4.500-11.800 11.500-12Z" />
  </Line>
)

export const CopyDocs = ({ className }: P) => (
  <Line className={className}>
    <path d="M9 5.500V4c0-1.100.9-2 2-2h5l4.500 4.500V16c0 1.100-.9 2-2 2h-3" />
    <path d="M15.500 2.500V7h5" />
    <path d="M5.500 6H11l4.500 4.500V20c0 1.100-.9 2-2 2h-8c-1.100 0-2-.9-2-2V8c0-1.100.9-2 2-2Z" />
    <path d="M10.500 6.500V11H15" />
  </Line>
)

export const Pencil = ({ className }: P) => (
  <Line className={className} width={2.6}>
    <path d="M7.500 16.500 18.500 5.500" />
    <path d="m3.500 20.500 1.200-3.6 2.4 2.4Z" fill="currentColor" strokeWidth={0.8} />
  </Line>
)

/** Meta AI's ring of loops. */
export const MetaAi = ({ className }: P) => (
  <Line className={className} width={1.7}>
    {[0, 45, 90, 135, 180, 225, 270, 315].map((a) => (
      <ellipse key={a} cx="12" cy="4.300" rx="2.400" ry="1.600" transform={`rotate(${a} 12 12) rotate(28 12 4.300)`} />
    ))}
  </Line>
)

export const Trash = ({ className }: P) => (
  <Line className={className}>
    <path d="M3.500 5.500h17M9 5V3.800C9 3 9.600 2.500 10.400 2.500h3.200c.8 0 1.400.5 1.400 1.3V5M5.500 6l1 13.500c.1 1.2 1 2 2.200 2h6.600c1.2 0 2.100-.8 2.200-2L18.500 6M9.300 9.500l.3 8.500M12 9.500V18M14.700 9.500l-.3 8.500" />
  </Line>
)

export const More = ({ className }: P) => (
  <Line className={className}>
    <circle cx="12" cy="12" r="10" />
    <path d="M7.500 12h.01M12 12h.01M16.500 12h.01" strokeWidth={2.6} />
  </Line>
)

/** WhatsApp's picture for a contact that has none. */
export const Avatar = ({ className }: P) => (
  <svg aria-hidden viewBox="0 0 40 40" className={className}>
    <circle cx="20" cy="20" r="20" fill="#d1d7db" />
    <circle cx="20" cy="15.500" r="7.200" fill="#fff" />
    <path d="M7.500 33.500C9.800 27.800 14.500 25 20 25s10.200 2.800 12.500 8.500C29 36.700 24.700 38.500 20 38.500s-9-1.800-12.500-5Z" fill="#fff" />
  </svg>
)
