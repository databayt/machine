// social — the Post tab's brand is the repo (the footer select next to the department), not a choice of its own. Pure: no React.

/** The brand option that fits a repo: a value or label that matches it (case-insensitive), else hogwarts → balqalam, mkan → mkan, and anything else → databayt. Null when the options hold none of those. */
export function brandForRepo(options: { value: string; label: { en: string; ar: string } }[], repo: string): string | null {
  const r = repo.trim().toLowerCase()
  const has = (v: string) => options.find((o) => o.value.toLowerCase() === v)?.value ?? null
  if (r) {
    const hit = options.find((o) => o.value.toLowerCase() === r || o.label.en.toLowerCase() === r || o.label.ar.toLowerCase() === r)
    if (hit) return hit.value
  }
  return has(r === "hogwarts" ? "balqalam" : r === "mkan" ? "mkan" : "databayt")
}
