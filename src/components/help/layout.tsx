"use client"

// A left list and its content: the layout the Help guide and the Wallet share. Under `md` the list is a row that scrolls sideways.
import { cn } from "@/lib/utils"

export interface Item {
  id: string
  label: string
}

export function SplitLayout({
  label,
  items,
  active,
  onPick,
  children,
}: {
  label: string
  items: Item[]
  active: string
  onPick: (id: string) => void
  children: React.ReactNode
}) {
  return (
    <div className="flex min-w-0 flex-col gap-6 md:flex-row md:gap-10">
      <nav aria-label={label} className="shrink-0 md:w-52">
        <ul className="flex gap-1 overflow-x-auto md:flex-col md:overflow-visible">
          {items.map((it) => (
            <li key={it.id} className="shrink-0">
              <button
                type="button"
                aria-current={it.id === active ? "page" : undefined}
                onClick={() => onPick(it.id)}
                className={cn(
                  "w-full rounded-md px-3 py-1.5 text-start text-sm transition-colors",
                  it.id === active ? "bg-muted font-medium text-foreground" : "text-muted-foreground hover:bg-muted/60 hover:text-foreground",
                )}
              >
                {it.label}
              </button>
            </li>
          ))}
        </ul>
      </nav>
      <div className="flex min-w-0 max-w-2xl flex-1 flex-col gap-6">{children}</div>
    </div>
  )
}
