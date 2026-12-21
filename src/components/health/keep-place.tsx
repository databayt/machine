"use client"

// health — mounted once in the layout: opens the page a silent update closed, and keeps Rust told about this one.
import { useEffect } from "react"
import { usePathname, useRouter, useSearchParams } from "next/navigation"

import { holdUpdate, setPage, updateBack } from "./place"
import { placeOf } from "./place-pure"

/** How often a field that was typed in is looked at again: sending or saving empties it without an input event. */
const LOOK_MS = 30_000

/** A one-line field (a filter, a saved setting) often keeps its text for good: it counts for this long after the last key. */
const LINE_MS = 60 * 60_000
const LINE_TYPES = ["text", "email", "url", "tel", "number", "password"]

type Field = HTMLInputElement | HTMLTextAreaElement | HTMLElement

const isLine = (t: Field) => t instanceof HTMLInputElement
const isField = (t: EventTarget | null): t is Field =>
  t instanceof HTMLInputElement ? LINE_TYPES.includes(t.type) : t instanceof HTMLTextAreaElement || (t instanceof HTMLElement && t.isContentEditable)

/** `data-autosave`: what is typed there is already on disk. */
const hasText = (f: Field) => f.isConnected && f.dataset.autosave === undefined && ("value" in f ? String(f.value) : (f.textContent ?? "")).trim().length > 0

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
    const typed = new Map<Field, number>()
    let release: (() => void) | null = null
    const look = () => {
      for (const [f, at] of typed) if (!hasText(f) || (isLine(f) && Date.now() - at > LINE_MS)) typed.delete(f)
      if (typed.size > 0) release ??= holdUpdate()
      else {
        release?.()
        release = null
      }
    }
    const onInput = (e: Event) => {
      if (!isField(e.target)) return
      typed.set(e.target, Date.now())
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
