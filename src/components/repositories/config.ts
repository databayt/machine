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

/** The quiet line above the sections: `2 selected · Clear` (the count, the word, then the action). */
export const selectedLine = (isAr: boolean, n: number): string => `${n} ${isAr ? copy.selected.ar : copy.selected.en}`
