// repositories — every string the Repos tab shows, ar + en (the `{ en, ar }` + `tr(isAr)` pattern of catalog).
export interface Copy {
  en: string
  ar: string
}

export const tr = (isAr: boolean) => (k: Copy) => (isAr ? k.ar : k.en)

export const copy = {
  title: { en: "Repos", ar: "المستودعات" },
  databayt: { en: "Databayt", ar: "داتابيت" },
  references: { en: "References", ar: "مراجع" },
  books: { en: "Books", ar: "كتب" },
  openPdf: { en: "Open the book", ar: "افتح الكتاب" },
  grid: { en: "Grid", ar: "شبكة" },
  list: { en: "List", ar: "قائمة" },
  selected: { en: "selected", ar: "محدد" },
  clear: { en: "Clear", ar: "مسح" },
  private: { en: "Private", ar: "خاص" },
  offline: {
    en: "Couldn't reach kun — showing the built-in list",
    ar: "تعذّر الوصول إلى كُن — القائمة المضمّنة",
  },
} satisfies Record<string, Copy>

/** The three parts of the page, in the order their tabs stand. */
export const TABS = ["repos", "references", "books"] as const
export type Tab = (typeof TABS)[number]
export const tabOf = (v: string | null): Tab => TABS.find((t) => t === v) ?? "repos"
export const tabName: Record<Tab, Copy> = { repos: copy.databayt, references: copy.references, books: copy.books }

/** The shelves of the references, in kun's order. `other` takes what has no shelf here. */
export const groups = {
  computer: { en: "Computer use and voice", ar: "استخدام الحاسوب والصوت" },
  agents: { en: "Agents and methods", ar: "الوكلاء والمنهجيات" },
  stack: { en: "What we build on", ar: "ما نبني عليه" },
  media: { en: "Video and pictures", ar: "الفيديو والصور" },
  growth: { en: "Marketing and sales", ar: "التسويق والمبيعات" },
  support: { en: "Support", ar: "الدعم" },
  other: { en: "More", ar: "المزيد" },
} satisfies Record<string, Copy>

/** The references by shelf, empty shelves left out. An older kun sends no shelf: one list, named References. */
export function byGroup<T extends { group?: string }>(refs: T[]): { name: Copy; items: T[] }[] {
  if (refs.every((r) => !r.group)) return refs.length ? [{ name: copy.references, items: refs }] : []
  const at = (r: T) => (r.group && r.group in groups ? r.group : "other")
  return Object.entries(groups).flatMap(([id, name]) => {
    const items = refs.filter((r) => at(r) === id)
    return items.length ? [{ name, items }] : []
  })
}

/** The quiet line above the sections: `2 selected · Clear` (the count, the word, then the action). */
export const selectedLine = (isAr: boolean, n: number): string => `${n} ${isAr ? copy.selected.ar : copy.selected.en}`
