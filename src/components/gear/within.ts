// gear/within — tabs drawn inside another tab (`within` in kun's settings): which tab holds which, and the row that is left. Pure (node --test src/components/gear/within.test.ts).
import type { SettingTab } from "./pure.ts"

/** The tab that holds this one: the first of its `within` that is on screen. Null: it stands in the row itself. */
export const hostOf = (tab: SettingTab, tabs: readonly SettingTab[]): SettingTab | null => {
  for (const id of tab.within ?? []) {
    const host = tabs.find((t) => t.id === id && t.id !== tab.id)
    if (host) return host
  }
  return null
}

/** The tabs of the row, in kun's order. */
export const rowTabs = (tabs: readonly SettingTab[]): SettingTab[] => tabs.filter((t) => hostOf(t, tabs) === null)

/** The tabs drawn inside one, in kun's order. */
export const partsOf = (id: string, tabs: readonly SettingTab[]): SettingTab[] => tabs.filter((t) => hostOf(t, tabs)?.id === id)

/** The row's tab to open for a tab: itself, or the one that holds it. */
export const rowIdOf = (id: string, tabs: readonly SettingTab[]): string => {
  const tab = tabs.find((t) => t.id === id)
  return (tab && hostOf(tab, tabs)?.id) || id
}
