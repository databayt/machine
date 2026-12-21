"use client"

// health — mounted once in the layout: opens the page a silent update closed, and keeps Rust told about this one.
import { useEffect } from "react"
import { usePathname, useRouter, useSearchParams } from "next/navigation"

import { holdUpdate, setPage, updateBack } from "./place"
import { placeOf } from "./place-pure"

/** How often a field that was typed in is looked at again: sending or saving empties it without an input event. */
const LOOK_MS = 30_000

type Field = HTMLInputElement | HTMLTextAreaElement | HTMLElement

const isField = (t: EventTarget | null): t is Field =>
  t instanceof HTMLTextAreaElement || (t instanceof HTMLInputElement && t.type !== "search") || (t instanceof HTMLElement && t.isContentEditable)

const hasText = (f: Field) => f.isConnected && ("value" in f ? String(f.value) : (f.textContent ?? "")).trim().length > 0

export function KeepPlace() {
  const router = useRouter()
  const path = usePathname()
  const query = useSearchParams().toString()

  useEffect(() => {
    updateBack().then((url) => url && router.replace(url), () => null)
  }, [router])

  useEffect(() => setPage(placeOf(path, query)), [path, query])

  // Words typed on this page and still in their field: a restart would lose them.
  useEffect(() => {
    const typed = new Set<Field>()
    let release: (() => void) | null = null
    const look = () => {
      for (const f of typed) if (!hasText(f)) typed.delete(f)
      if (typed.size > 0) release ??= holdUpdate()
      else {
        release?.()
        release = null
      }
    }
    const onInput = (e: Event) => {
      if (!isField(e.target)) return
      typed.add(e.target)
      look()
    }
    document.addEventListener("input", onInput, true)
    const id = setInterval(look, LOOK_MS)
    return () => {
      document.removeEventListener("input", onInput, true)
      clearInterval(id)
      release?.()
    }
  }, [path])

  return null
}
