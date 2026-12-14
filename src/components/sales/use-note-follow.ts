// sales — the note keeps the line being typed between the floating buttons, as Notes keeps it above the keyboard.
import { useCallback, useLayoutEffect, type RefObject } from "react"

/** The page's points the buttons cover, top and bottom. */
const TOP = 112
const BOTTOM = 104

/** `copy` holds the same words as the field, laid out alike: the caret's line is read off it. Runs on typing; call what it
 * returns when the caret moves without it. */
export function useNoteFollow(page: RefObject<HTMLDivElement | null>, copy: RefObject<HTMLDivElement | null>, field: RefObject<HTMLTextAreaElement | null>, text: string) {
  const follow = useCallback(() => {
    const box = page.current
    const words = copy.current?.firstChild
    const el = field.current
    if (!box || !words || !el) return
    const range = document.createRange()
    const at = el.selectionDirection === "backward" ? el.selectionStart : el.selectionEnd
    range.setStart(words, at)
    range.setEnd(words, at + 1)
    const line = range.getClientRects()[0]
    if (!line) return
    const frame = box.getBoundingClientRect()
    // Screen pixels; the phone may be drawn scaled.
    const scale = frame.height / box.clientHeight || 1
    const top = (line.top - frame.top) / scale
    const under = top + line.height / scale - (box.clientHeight - BOTTOM)
    if (under > 0) box.scrollTop += under
    else if (top < TOP) box.scrollTop -= TOP - top
  }, [page, copy, field])
  useLayoutEffect(follow, [follow, text])
  return follow
}
