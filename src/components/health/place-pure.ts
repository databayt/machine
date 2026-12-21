// health — which address a silent update opens again. Pure (node --test src/components/health/place-pure.test.ts).

/** Pages whose address starts something (joins a call, opens a terminal, runs setup): only the page itself is opened again. */
const STARTS_SOMETHING = ["/meeting/", "/terminal/", "/install/", "/setup/", "/brainstorm/"]
/** What of the home's address names a chat. The rest (`prompt`, `task`, `setup`) would start or fill something again. */
const CHAT = ["s", "session", "title", "seat", "thread"]

/** The address to come back to from `pathname` + `search` (with or without its `?`). */
export function placeOf(pathname: string, search: string): string {
  const path = pathname.endsWith("/") ? pathname : `${pathname}/`
  if (STARTS_SOMETHING.some((p) => path.includes(p))) return path
  const params = new URLSearchParams(search)
  if (/^\/[a-z]{2}\/$/.test(path)) for (const key of [...params.keys()]) if (!CHAT.includes(key)) params.delete(key)
  const q = params.toString()
  return q ? `${path}?${q}` : path
}
