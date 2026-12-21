// sales — the keys of the screens, the same on a Mac, Windows and Linux. No DOM (node --test src/components/sales/keys.test.ts).
import { isMacUA } from "../chat/command-parse.ts"

/** Enter with ⌘ (Mac) or Ctrl (Windows, Linux) sends or saves; either one works on any computer. */
export const isSubmitKey = (e: { key: string; metaKey: boolean; ctrlKey: boolean; isComposing?: boolean }): boolean => e.key === "Enter" && (e.metaKey || e.ctrlKey) && !e.isComposing

/** The word for the modifier on this computer: ⌘ on a Mac, Ctrl elsewhere. Pass `navigator.userAgent`. */
export const modName = (ua: string | null | undefined): string => (isMacUA(ua) ? "⌘" : "Ctrl")

/** "⌘Enter" on a Mac, "Ctrl+Enter" elsewhere. */
export const submitHint = (ua: string | null | undefined): string => (isMacUA(ua) ? "⌘Enter" : "Ctrl+Enter")

/** "⇧⌘D" on a Mac, "Ctrl+Shift+D" elsewhere. */
export const sendMailHint = (ua: string | null | undefined): string => (isMacUA(ua) ? "⇧⌘D" : "Ctrl+Shift+D")

/** The user agent of this window; empty on the server. */
export const agent = (): string => (typeof navigator === "undefined" ? "" : navigator.userAgent)
