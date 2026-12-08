"use client"

// An index and its pages: the layout the Docs guide and the Wallet share. No side list (Abdout, 2026-12-02):
// the first page is the index, one blue link per page; a page opens full width with a blue link back to it.
import { ArrowLeftIcon } from "lucide-react"

export interface Item {
  id: string
  label: string
  /** How far it sits under the item above it: 1 is indented (the order chain's stations), 2 is indented again and a size smaller. */
  depth?: 0 | 1 | 2
}

const blue = "text-blue-600 underline-offset-4 transition-colors hover:underline dark:text-blue-400"

export function SplitLayout({
  label,
  items,
  active,
  onPick,
  indexLabel,
  intro,
  wide,
  bare,
  children,
}: {
  label: string
  items: Item[]
  /** The open page; null shows the index. */
  active: string | null
  /** A page id, or null for the index. */
  onPick: (id: string | null) => void
  /** The link back to the index ("Index" / «الفهرس»). */
  indexLabel: string
  /** A line above the index's links. */
  intro?: React.ReactNode
  /** An open page uses the whole work area instead of a reading column (the Docs guide). */
  wide?: boolean
  /** The page draws its own link back to the index (Docs puts it on Back's line), so none is drawn here. */
  bare?: boolean
  children: React.ReactNode
}) {
  if (active === null)
    return (
      <nav aria-label={label} className="flex min-w-0 max-w-2xl flex-col gap-6">
        {intro}
        <ol className="flex flex-col gap-3">
          {items.map((it) => (
            <li key={it.id}>
              <button type="button" onClick={() => onPick(it.id)} className={`text-start ${it.depth === 2 ? "ps-12 text-sm" : it.depth === 1 ? "ps-6 text-base" : "text-lg"} ${blue}`}>
                {it.label}
              </button>
            </li>
          ))}
        </ol>
      </nav>
    )

  return (
    <div className={`flex min-w-0 flex-col gap-6 ${wide ? "max-w-none" : "max-w-2xl"}`}>
      {!bare && <IndexLink label={indexLabel} onClick={() => onPick(null)} />}
      {children}
    </div>
  )
}

/** The blue link back to the index. */
export function IndexLink({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className={`flex w-fit items-center gap-1.5 text-sm ${blue}`}>
      <ArrowLeftIcon className="size-3.5 rtl:rotate-180" aria-hidden />
      {label}
    </button>
  )
}
