// The invoke timer: wraps the one IPC door every `invoke` goes through, keeps a duration × count table
// per command and flushes it to the app log (perf/rust.rs) every ten seconds. On only in a dev build or
// when localStorage.kunPerf is "1"; otherwise it never touches the IPC.

type Row = { n: number; total: number; max: number }
type Internals = { invoke: (cmd: string, args?: unknown, opts?: unknown) => Promise<unknown> }

const REPORT = "plugin:perf|report"

export function enabled(): boolean {
  if (typeof window === "undefined") return false
  if (process.env.NODE_ENV === "development") return true
  try {
    return window.localStorage.getItem("kunPerf") === "1"
  } catch {
    return false
  }
}

/** Formats the table, slowest total first. Pure, for the test. */
export function lines(table: Map<string, Row>, since: number, now: number): string[] {
  const rows = [...table.entries()].sort((a, b) => b[1].total - a[1].total)
  const head = `window ${Math.round((now - since) / 1000)}s · ${rows.length} commands`
  return [head, ...rows.map(([cmd, r]) => `${cmd} n=${r.n} avg=${(r.total / r.n).toFixed(1)}ms max=${r.max.toFixed(1)}ms total=${r.total.toFixed(0)}ms`)]
}

let installed = false

/** The command an IPC fetch carries, or null for any other request. Pure, for the test. */
export function ipcCommand(url: string): string | null {
  const m = /^(?:ipc:\/\/localhost|https?:\/\/ipc\.localhost)\/([^?#]+)/.exec(url)
  if (!m) return null
  try {
    return decodeURIComponent(m[1])
  } catch {
    return m[1]
  }
}

export function install(): void {
  if (installed || !enabled()) return
  const w = window as unknown as { __TAURI_INTERNALS__?: Internals }
  const ipc = w.__TAURI_INTERNALS__
  if (!ipc?.invoke) return
  installed = true
  // Tauri freezes __TAURI_INTERNALS__.invoke, but every invoke travels as fetch("ipc://localhost/<cmd>")
  // (or http://ipc.localhost/<cmd> on Windows), and window.fetch is ours to wrap.
  const raw = ipc.invoke.bind(ipc)
  const realFetch = window.fetch.bind(window)
  let table = new Map<string, Row>()
  let since = performance.now()
  window.fetch = (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url
    const cmd = ipcCommand(url)
    if (!cmd || cmd === REPORT || cmd.startsWith("plugin:event|")) return realFetch(input, init)
    const t0 = performance.now()
    const done = () => {
      const ms = performance.now() - t0
      const r = table.get(cmd) ?? { n: 0, total: 0, max: 0 }
      r.n += 1
      r.total += ms
      r.max = Math.max(r.max, ms)
      table.set(cmd, r)
    }
    const p = realFetch(input, init)
    p.then(done, done)
    return p
  }
  const nav = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined
  const boot = [
    `boot dcl=${nav ? nav.domContentLoadedEventEnd.toFixed(0) : "?"}ms load=${nav ? nav.loadEventEnd.toFixed(0) : "?"}ms probe=${performance.now().toFixed(0)}ms path=${location.pathname}`,
  ]
  void raw(REPORT, { lines: boot }).catch(() => {})
  setInterval(() => {
    if (table.size === 0) return
    const out = lines(table, since, performance.now())
    table = new Map()
    since = performance.now()
    void raw(REPORT, { lines: out }).catch(() => {})
  }, 10_000)
}
