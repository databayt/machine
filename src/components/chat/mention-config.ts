// chat — the strings of the "@" menu, ar + en (the style of config.ts).
export const mentionCopy = {
  label: { en: "Files and assets", ar: "الملفات والأصول" },
  files: { en: "Files", ar: "ملفات" },
  assets: { en: "Assets", ar: "أصول" },
  thisFolder: { en: "This folder", ar: "هذا المجلد" },
  image: { en: "Image", ar: "صورة" },
  video: { en: "Video", ar: "فيديو" },
  seatPaths: { en: "This chat model cannot open files on your computer: it sees only the name of each path.", ar: "هذا النموذج لا يفتح ملفات جهازك: يرى اسم كل مسار فقط." },
} satisfies Record<string, { en: string; ar: string }>
