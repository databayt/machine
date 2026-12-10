"use client"

// composer — the From row's borderless select: "Databayt – hi@databayt.org".
import { ChevronsUpDown } from "lucide-react"

import { fromLabel } from "./signature"

export interface FromOption {
  address: string
  displayName: string
}

export function FromSelect({ value, options, onChange, label }: { value: string; options: FromOption[]; onChange: (address: string) => void; label: string }) {
  return (
    <span dir="ltr" className="relative flex min-w-0 flex-1 items-center">
      <select
        value={value}
        aria-label={label}
        onChange={(e) => onChange(e.target.value)}
        dir="ltr"
        className="h-8 w-full min-w-0 cursor-pointer appearance-none truncate bg-transparent pe-6 text-start text-sm outline-none focus-visible:underline"
      >
        {options.map((o) => (
          <option key={o.address} value={o.address}>
            {fromLabel(o.displayName, o.address)}
          </option>
        ))}
      </select>
      <ChevronsUpDown className="text-muted-foreground pointer-events-none absolute right-0 size-3.5" />
    </span>
  )
}
