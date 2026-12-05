// Shares one in-flight read between components that mount together, and keeps the answer for a short time.
type Entry = { at: number; promise: Promise<unknown> }

const entries = new Map<string, Entry>()

/** Run `run` once per `key` within `ttlMs`; concurrent and later callers get the same promise. A rejection drops the entry. */
export function shared<T>(key: string, ttlMs: number, run: () => Promise<T>): Promise<T> {
  const hit = entries.get(key)
  if (hit && Date.now() - hit.at < ttlMs) return hit.promise as Promise<T>
  const promise = run()
  const entry: Entry = { at: Date.now(), promise }
  entries.set(key, entry)
  promise.catch(() => {
    if (entries.get(key) === entry) entries.delete(key)
  })
  return promise
}

/** Drop every cached entry whose key starts with `keyPrefix` — call from the write paths that change that data. */
export function forget(keyPrefix: string): void {
  for (const key of entries.keys()) if (key.startsWith(keyPrefix)) entries.delete(key)
}
