// The lease logic behind useLive, with no React and no Tauri: given what is true now (enabled, visible), it decides
// when the watch is on. Tested with node --test.

export type LeaseDeps = {
  /** Grants or renews the Rust lease (`true`), or ends it (`false`). */
  watch: (on: boolean) => unknown
  setInterval: (fn: () => void, ms: number) => unknown
  clearInterval: (id: unknown) => void
}

export type Lease = {
  /** The window became visible (true) or hidden (false). */
  visible: (v: boolean) => void
  /** Ends the lease for good (unmount or disabled). */
  dispose: () => void
}

/** While visible: `watch(true)` now and again every `renewMs`; hidden or disposed: `watch(false)` once. A watch call
 *  that fails must not break the page, so rejections are swallowed. */
export function leaseKeeper(deps: LeaseDeps, renewMs: number, startVisible: boolean): Lease {
  let timer: unknown = null
  let on = false
  let dead = false
  const call = (v: boolean) => {
    try {
      const r = deps.watch(v)
      if (r && typeof (r as Promise<unknown>).catch === "function") (r as Promise<unknown>).catch(() => {})
    } catch {
      /* the next renewal tries again */
    }
  }
  const start = () => {
    if (on || dead) return
    on = true
    call(true)
    timer = deps.setInterval(() => call(true), renewMs)
  }
  const stop = () => {
    if (!on) return
    on = false
    deps.clearInterval(timer)
    timer = null
    call(false)
  }
  if (startVisible) start()
  return {
    visible: (v) => (v ? start() : stop()),
    dispose: () => {
      stop()
      dead = true
    },
  }
}
