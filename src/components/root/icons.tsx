import { ArrowDown, Plug, User } from "lucide-react"
import { useId } from "react"

import { cn } from "@/lib/utils"

/** What the small mark on a document stands for. */
export type Glyph = "md" | "sh" | "json" | "env" | "mcp" | "none"

interface IconProps {
  /** Available, not on this computer: reduced opacity and a download badge. */
  dimmed?: boolean
  /** Disabled: greyscale. */
  off?: boolean
  /** Yours, not kun's: a small person badge. */
  personal?: boolean
  /** Has an update: a small dot. */
  update?: boolean
  className?: string
}

/** The little round badge at the icon's corner. */
function Badge({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <span
      className={cn(
        "absolute -bottom-0.5 -end-0.5 flex size-5 items-center justify-center rounded-full bg-foreground text-background ring-2 ring-muted",
        className,
      )}
    >
      {children}
    </span>
  )
}

function Frame({ dimmed, off, personal, update, className, children }: IconProps & { children: React.ReactNode }) {
  return (
    <span
      aria-hidden
      className={cn(
        "relative inline-block size-14 shrink-0 sm:size-16",
        className,
      )}
    >
      <span className={cn("block size-full", dimmed && "opacity-45", off && "opacity-70 grayscale")}>{children}</span>
      {dimmed && (
        <Badge>
          <ArrowDown className="size-3" strokeWidth={3} />
        </Badge>
      )}
      {personal && (
        <Badge>
          <User className="size-3" strokeWidth={2.5} />
        </Badge>
      )}
      {update && <span className="absolute -end-0.5 -top-0.5 size-3 rounded-full bg-sky-500 ring-2 ring-muted" />}
    </span>
  )
}

/**
 * A folder, drawn after macOS's own (GenericFolderIcon at 256 px): a pale back panel with a tab on the
 * left, a brighter front panel with a soft highlight at its top edge, the page edges at the bottom and a
 * thin shadow under it.
 */
export function FolderIcon(props: IconProps) {
  const id = useId()
  return (
    <Frame {...props}>
      <svg viewBox="0 0 256 256" className="size-full" fill="none">
        <defs>
          <linearGradient id={`${id}f`} x1="0" y1="66" x2="0" y2="220" gradientUnits="userSpaceOnUse">
            <stop offset="0" stopColor="#66caf8" />
            <stop offset=".5" stopColor="#78d3fb" />
            <stop offset=".78" stopColor="#7ad2f9" />
            <stop offset="1" stopColor="#6ec6ef" />
          </linearGradient>
        </defs>
        <rect x="12" y="214" width="231" height="10" rx="5" fill="#000" fillOpacity=".08" />
        <path
          d="M10 47c0-6 5-11 11-11h55.5c3.4 0 6.6 1.6 8.7 4.3l8.6 11.4c1.1 1.5 2.9 2.3 4.7 2.3H234c6 0 11 5 11 11V209c0 6-5 11-11 11H21c-6 0-11-5-11-11V47Z"
          fill="#94ddff"
        />
        <rect x="10" y="66" width="235" height="154" rx="10" fill={`url(#${id}f)`} />
        <path d="M18 66.8h219" stroke="#9fe0ff" strokeWidth="1.6" strokeLinecap="round" />
        <path d="M14 208.5h227" stroke="#8fd5f4" strokeWidth="1.4" />
        <path d="M14 212.5h227" stroke="#5fbdea" strokeWidth="1.4" />
        <path d="M16 216.5h223" stroke="#78c9ef" strokeWidth="1.2" />
      </svg>
    </Frame>
  )
}

/**
 * A document, drawn after macOS's own (GenericDocumentIcon): a white sheet whose top-right corner is
 * turned down in a soft grey curl, a faint edge, a thin shadow under it; the type's mark sits low.
 */
export function DocIcon({ glyph = "md", ...props }: IconProps & { glyph?: Glyph }) {
  const id = useId()
  return (
    <Frame {...props}>
      <svg viewBox="0 0 256 256" className="size-full" fill="none">
        <defs>
          <linearGradient id={`${id}s`} x1="0" y1="4" x2="0" y2="120" gradientUnits="userSpaceOnUse">
            <stop offset="0" stopColor="#ebebeb" />
            <stop offset="1" stopColor="#ffffff" />
          </linearGradient>
          <linearGradient id={`${id}c`} x1="150" y1="20" x2="200" y2="80" gradientUnits="userSpaceOnUse">
            <stop offset="0" stopColor="#fbfbfb" />
            <stop offset=".55" stopColor="#e6e6e6" />
            <stop offset="1" stopColor="#c9c9c9" />
          </linearGradient>
        </defs>
        <rect x="40" y="232" width="175" height="10" rx="5" fill="#000" fillOpacity=".1" />
        <path
          d="M46 4h96c10 0 18 3 26 10l38 38c8 8 11 16 11 26v152c0 4.4-3.6 8-8 8H46c-4.4 0-8-3.6-8-8V12c0-4.4 3.6-8 8-8Z"
          fill={`url(#${id}s)`}
          stroke="#000"
          strokeOpacity=".09"
          strokeWidth="1.5"
        />
        <path d="M142 4c10 0 18 3 26 10l38 38c8 8 11 16 11 26-14-10-34-12-52-9 3-20 0-46-23-65Z" fill={`url(#${id}c)`} />
        <path d="M142 4c23 19 26 45 23 65 18-3 38-1 52 9" stroke="#000" strokeOpacity=".08" strokeWidth="1.5" />
        {glyph === "mcp" ? null : (
          <text
            x="128"
            y="196"
            direction="ltr"
            unicodeBidi="isolate"
            textAnchor="middle"
            fontSize="40"
            fontWeight="700"
            fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
            fill="#8e8e93"
          >
            {glyphText[glyph]}
          </text>
        )}
      </svg>
      {glyph === "mcp" && (
        <span className="absolute inset-x-0 bottom-[18%] flex justify-center text-neutral-500">
          <Plug className="size-[22px]" strokeWidth={2} />
        </span>
      )}
    </Frame>
  )
}

const glyphText: Record<Exclude<Glyph, "mcp">, string> = { md: ".md", sh: ".sh", json: "{ }", env: ".env", none: "" }
