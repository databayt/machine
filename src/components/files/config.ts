// files — every string the column browser shows, ar + en.
export interface Copy {
  en: string
  ar: string
}

export const tr = (isAr: boolean) => (k: Copy) => (isAr ? k.ar : k.en)

export const copy = {
  loading: { en: "Loading…", ar: "جارٍ التحميل…" },
  empty: { en: "Empty", ar: "فارغ" },
  reveal: { en: "Open in Finder", ar: "افتح في Finder" },
  blocked: { en: "Outside the allowed folders", ar: "خارج المجلدات المسموحة" },
  bigOrBinary: { en: "No preview for this file.", ar: "لا توجد معاينة لهذا الملف." },
  size: { en: "Size", ar: "الحجم" },
  modified: { en: "Modified", ar: "التعديل" },
  pick: { en: "Choose a file to preview it.", ar: "اختر ملفاً لمعاينته." },
  notCloned: { en: "Not on this computer", ar: "ليس على هذا الجهاز" },
  getMachine: { en: "Get machine", ar: "حمّل machine" },
} satisfies Record<string, Copy>

export function formatSize(n: number): string {
  if (n < 1024) return `${n} B`
  const units = ["KB", "MB", "GB"]
  let v = n / 1024
  let i = 0
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024
    i++
  }
  return `${v < 10 ? v.toFixed(1) : Math.round(v)} ${units[i]}`
}
