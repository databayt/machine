// composer — the pure side of the body: plain text in, editor HTML out, and the signature block. No React, no editor:
// node --test src/components/messages/composer/signature.test.ts

export function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;")
}

/** Plain lines to paragraphs (an empty line is an empty paragraph). */
function paragraphs(lines: string[]): string {
  return lines.map((l) => (l.trim() ? `<p>${escapeHtml(l)}</p>` : "<p></p>")).join("")
}

/**
 * A draft's plain body as editor HTML. Lines that start with "> " are the quoted original and become one
 * blockquote; the leading blank lines collapse to a single empty paragraph (where the cursor starts).
 */
export function textToHtml(body: string): string {
  const lines = body.replace(/\r\n?/g, "\n").split("\n")
  while (lines.length && !lines[lines.length - 1].trim()) lines.pop()
  let lead = 0
  while (lead < lines.length && !lines[lead].trim()) lead++
  const rest = lines.slice(lead)
  const out: string[] = ["<p></p>"]
  let quote: string[] = []
  const flush = () => {
    if (quote.length) out.push(`<blockquote>${paragraphs(quote)}</blockquote>`)
    quote = []
  }
  let plain: string[] = []
  const flushPlain = () => {
    if (plain.length) out.push(paragraphs(plain))
    plain = []
  }
  for (const line of rest) {
    const m = /^>\s?(.*)$/.exec(line)
    if (m) {
      flushPlain()
      quote.push(m[1].replace(/^(?:>\s?)+/, ""))
    } else {
      flush()
      plain.push(line)
    }
  }
  flush()
  flushPlain()
  return out.join("")
}

export interface SignatureSource {
  signatureHtml?: string
  signatureText?: string
}

/** The signature as HTML (its own, else its text), or "" when there is none. */
export function signatureBody(s: SignatureSource | null | undefined): string {
  if (!s) return ""
  const html = s.signatureHtml ?? ""
  if (html.replace(/<[^>]*>/g, "").trim() || /<img/i.test(html)) return html
  const text = (s.signatureText ?? "").trim()
  return text ? paragraphs(text.split("\n")) : ""
}

/** The block the editor holds: marked, with the "-- " separator above the signature. */
export function signatureBlock(s: SignatureSource | null | undefined): string {
  const body = signatureBody(s)
  return body ? `<div data-signature="true"><p>-- </p>${body}</div>` : ""
}

/** Whether a signature applies to this draft: new mail by `useOnNew`, a reply or forward by `useOnReply`. */
export function wantsSignature(opts: { useOnNew?: boolean; useOnReply?: boolean } | null | undefined, quoted: boolean): boolean {
  if (!opts) return false
  return quoted ? !!opts.useOnReply : !!opts.useOnNew
}

/** "Databayt – hi@databayt.org", or the address alone. */
export function fromLabel(displayName: string | undefined, address: string): string {
  const name = (displayName ?? "").trim()
  return name ? `${name} – ${address}` : address
}

/** The plain "-- " separator line the editor's text carries: trailing spaces are lost on the way, so restore them. */
export function fixSeparator(text: string): string {
  return text.replace(/^--[ \t]*$/gm, "-- ")
}
