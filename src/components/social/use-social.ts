"use client"

// social — what the five tabs share: the Draft form, the Publish composer, the drafts still waiting, and kun's config.
// One store for the whole app session, so "Draft" on a calendar slot and "Use" on a draft land in the next tab already filled
// (Radix unmounts a tab that is not open). Held in memory only: nothing here is written to disk.
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react"

import { useInMachine } from "../shell/content"
import { socialConfig } from "./actions"
import { addPending, clearedComposer, dropPending, channelsFor, toggleChannel, toggleMedia, withProduct, withText } from "./pure"
import type { Composer, DraftForm, PendingDraft, SocialConfig } from "./types"

type State = {
  config: SocialConfig | null
  configError: string | null
  form: DraftForm
  composer: Composer
  pending: PendingDraft[]
}

const empty: State = {
  config: null,
  configError: null,
  form: { product: "", brief: "", slot: null, feature: null },
  composer: { product: "", text: "", channels: [], media: [], draftId: null, when: "" },
  pending: [],
}

let state: State = empty
const listeners = new Set<() => void>()
const set = (f: (s: State) => State) => {
  state = f(state)
  listeners.forEach((l) => l())
}
const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => void listeners.delete(l)
}
const snapshot = () => state

let loading: Promise<void> | null = null
function loadConfig(): Promise<void> {
  loading ??= socialConfig()
    .then((c) => {
      const config: SocialConfig = { products: c.products ?? [], channels: c.channels ?? [] }
      const first = config.products[0]?.id ?? ""
      set((s) => ({
        ...s,
        config,
        configError: null,
        form: { ...s.form, product: s.form.product || first },
        composer: { ...s.composer, product: s.composer.product || first },
      }))
    })
    .catch((e: unknown) => {
      loading = null
      set((s) => ({ ...s, configError: e instanceof Error ? e.message : String(e) }))
    })
  return loading
}

export function useSocial() {
  const inApp = useInMachine()
  const s = useSyncExternalStore(subscribe, snapshot, snapshot)
  useEffect(() => {
    if (inApp) void loadConfig()
  }, [inApp])
  const retryConfig = useCallback(() => {
    loading = null
    void loadConfig()
  }, [])

  return {
    inApp,
    ...s,
    retryConfig,
    available: channelsFor(s.config, s.composer.product),
    /** Changes what the Draft form holds. */
    setForm: (f: Partial<DraftForm>) => set((x) => ({ ...x, form: { ...x.form, ...f } })),
    /** The Draft form filled for a calendar slot. */
    fillForm: (f: DraftForm) => set((x) => ({ ...x, form: f })),
    setComposer: (c: Partial<Composer>) => set((x) => ({ ...x, composer: { ...x.composer, ...c } })),
    /** Typed text: emptying it completely lets go of the draft. */
    setComposerText: (text: string) => set((x) => ({ ...x, composer: withText(x.composer, text) })),
    /** A product for the composer: the channels that are not wired for it come off. */
    setComposerProduct: (product: string) =>
      set((x) => ({ ...x, composer: withProduct(x.composer, product, channelsFor(x.config, product)) })),
    toggleChannel: (id: string) => set((x) => ({ ...x, composer: { ...x.composer, channels: toggleChannel(x.composer.channels, id) } })),
    toggleMedia: (url: string) => set((x) => ({ ...x, composer: { ...x.composer, media: toggleMedia(x.composer.media, url) } })),
    /** Replaces the composer (a draft's copy and media). */
    replaceComposer: (c: Composer) => set((x) => ({ ...x, composer: c })),
    clearComposer: () => set((x) => ({ ...x, composer: clearedComposer(x.composer) })),
    addPending: (p: PendingDraft) => set((x) => ({ ...x, pending: addPending(x.pending, p) })),
    dropPending: (id: string) => set((x) => ({ ...x, pending: dropPending(x.pending, id) })),
  }
}

export type Social = ReturnType<typeof useSocial>

/** Loads something from kun on mount and whenever `key` changes, and again on `reload`; a failure is the reason in words, never a blank. */
export function useLoad<T>(load: () => Promise<T>, empty: T, enabled: boolean, key = "") {
  const [data, setData] = useState<T>(empty)
  const [error, setError] = useState<string | null>(null)
  const [loaded, setLoaded] = useState(false)
  const latest = useRef(load)
  latest.current = load
  const reload = useCallback(async () => {
    try {
      setData(await latest.current())
      setError(null)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setLoaded(true)
    }
  }, [])
  useEffect(() => {
    if (enabled) void reload()
  }, [enabled, key, reload])
  return { data, error, loaded, reload }
}
