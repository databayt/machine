"use client"

// contacts — an address input that suggests from the company address books. It wraps the plain
// `Input`: the value is still the comma-separated line the caller already holds, and a choice puts a
// bare address in place of the word under the caret (what `splitAddresses` reads). The list is the
// only thing it adds: no title, no toolbar. Up/Down choose, Enter takes, Esc closes, a click takes.
//
// Built from spans so it is valid inside the `<label>` the forms wrap their fields in.
import { useEffect, useId, useRef, useState, type ComponentProps } from "react"

import { cn } from "@/lib/utils"
import { Input } from "@/components/ui/input"

import { contactsSearch } from "./actions"
import { copy, SUGGEST_DELAY, SUGGEST_LIMIT, SUGGEST_MIN } from "./config"
import { alreadyListed, replaceToken, stepIndex, tokenAt } from "./pure"
import type { Contact } from "./types"

type Props = Omit<ComponentProps<typeof Input>, "value" | "onChange"> & {
  value: string
  onChange: (line: string) => void
  isAr: boolean
}

export function SuggestInput({ value, onChange, isAr, onKeyDown, onBlur, onFocus, className, ...rest }: Props) {
  const id = useId()
  const ref = useRef<HTMLInputElement>(null)
  const seq = useRef(0)
  const [caret, setCaret] = useState(value.length)
  const [focused, setFocused] = useState(false)
  const [items, setItems] = useState<Contact[]>([])
  const [active, setActive] = useState(-1)
  const [dismissed, setDismissed] = useState(false)

  const word = tokenAt(value, caret).text

  // Ask a moment after the typing stops; an answer for an older word is dropped.
  useEffect(() => {
    const mine = ++seq.current
    if (!focused || word.length < SUGGEST_MIN) {
      setItems([])
      return
    }
    const timer = setTimeout(() => {
      void contactsSearch(word, SUGGEST_LIMIT).then((found) => {
        if (mine !== seq.current) return
        // One row per address, and none that the line already holds.
        setItems(found.filter((c) => c.emails[0] && !alreadyListed(value, c.emails[0])))
        setActive(-1)
      })
    }, SUGGEST_DELAY)
    return () => clearTimeout(timer)
  }, [word, focused]) // eslint-disable-line react-hooks/exhaustive-deps -- `value` is only used to filter

  const open = focused && !dismissed && items.length > 0

  function sync(el: HTMLInputElement) {
    setCaret(el.selectionStart ?? el.value.length)
  }

  function choose(c: Contact) {
    const addr = c.emails[0]
    if (!addr) return
    const next = replaceToken(value, ref.current?.selectionStart ?? caret, addr)
    onChange(next.line)
    setCaret(next.caret)
    setItems([])
    setActive(-1)
    // The caret goes after the address once React has put the new line in the field.
    requestAnimationFrame(() => ref.current?.setSelectionRange(next.caret, next.caret))
  }

  function keys(e: React.KeyboardEvent<HTMLInputElement>) {
    onKeyDown?.(e)
    if (e.defaultPrevented || e.nativeEvent.isComposing || !open) return
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault()
      setActive((i) => stepIndex(i, items.length, e.key === "ArrowDown" ? 1 : -1))
    } else if (e.key === "Enter" && active >= 0) {
      e.preventDefault()
      choose(items[active]!)
    } else if (e.key === "Escape") {
      // Closes the list only: a dialog around the field stays open.
      e.preventDefault()
      e.stopPropagation()
      setDismissed(true)
    }
  }

  return (
    <span className="relative block">
      <Input
        {...rest}
        ref={ref}
        value={value}
        className={className}
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={open}
        aria-controls={`${id}-list`}
        aria-activedescendant={open && active >= 0 ? `${id}-${active}` : undefined}
        onChange={(e) => {
          onChange(e.target.value)
          sync(e.target)
          setDismissed(false)
        }}
        onSelect={(e) => sync(e.currentTarget)}
        onKeyDown={keys}
        onFocus={(e) => {
          setFocused(true)
          onFocus?.(e)
        }}
        onBlur={(e) => {
          setFocused(false)
          onBlur?.(e)
        }}
      />
      {open && (
        <span
          id={`${id}-list`}
          role="listbox"
          aria-label={isAr ? copy.suggestions.ar : copy.suggestions.en}
          // Keeps the focus in the field while the list is pressed.
          onMouseDown={(e) => e.preventDefault()}
          className="bg-popover text-popover-foreground border-border absolute inset-x-0 top-full z-50 mt-1 flex max-h-64 flex-col overflow-y-auto rounded-md border p-1 shadow-md"
        >
          {items.map((c, i) => {
            const addr = c.emails[0]!
            return (
              <span
                key={`${c.uid}:${addr}`}
                id={`${id}-${i}`}
                role="option"
                aria-selected={i === active}
                onMouseEnter={() => setActive(i)}
                onClick={() => choose(c)}
                className={cn("flex cursor-pointer flex-col rounded-sm px-2 py-1.5 text-start", i === active && "bg-accent text-accent-foreground")}
              >
                {c.name && c.name.toLowerCase() !== addr.toLowerCase() && (
                  <span className="truncate text-sm font-medium">
                    <bdi dir="auto">{c.name}</bdi>
                  </span>
                )}
                <span className="text-muted-foreground truncate text-xs">
                  <bdi dir="ltr">{addr}</bdi>
                </span>
              </span>
            )
          })}
        </span>
      )}
    </span>
  )
}
