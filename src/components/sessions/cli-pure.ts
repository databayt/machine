// cli — the terminal's own sessions in the Sessions screen. Pure: no React, no IPC (node --test src/components/sessions/cli-pure.test.ts).

/** Where a terminal session opens: the chat resumes its id (in code mode, in the same clone) under its first prompt. */
export function cliHref(lang: string, s: { id: string; title: string }): string {
  const title = s.title ? `&title=${encodeURIComponent(s.title)}` : ""
  return `/${lang}/?s=${encodeURIComponent(s.id)}${title}`
}

/** A terminal session the app already remembers is listed once, in the app's own group. */
export function terminalOnly<T extends { id: string }>(cli: readonly T[], known: readonly { id: string }[]): T[] {
  const have = new Set(known.map((s) => s.id))
  return cli.filter((s) => !have.has(s.id))
}
