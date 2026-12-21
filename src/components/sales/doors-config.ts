// sales — the strings of Sales > Doors, ar + en. The public name is Balqalam; no school reads this screen.
import type { Copy } from "../chat/config.ts"

export const doorsCopy = {
  pending: { en: "Door counts start after the next release.", ar: "تبدأ أعداد الأبواب بعد الإصدار القادم." },
  loading: { en: "Loading…", ar: "جارٍ التحميل…" },
  empty: { en: "No clicks or leads in these weeks yet.", ar: "لا نقرات ولا عملاء في هذه الأسابيع بعد." },
  waiting: { en: "Waiting for an answer", ar: "في انتظار الرد" },
  noneWaiting: { en: "Every lead has an answer.", ar: "كل العملاء لهم ردّ." },
  markAnswered: { en: "Mark answered", ar: "تم الرد" },
  refresh: { en: "Refresh", ar: "تحديث" },
  weekOf: { en: "Week of", ar: "أسبوع" },
  door: { en: "Door", ar: "الباب" },
  clicks: { en: "Clicks", ar: "النقرات" },
  leads: { en: "Leads", ar: "العملاء" },
  answered: { en: "Answered", ar: "تم الرد" },
  notAnswered: { en: "Not answered", ar: "بلا رد" },
  trials: { en: "Trials", ar: "تجارب" },
  paid: { en: "Paid", ar: "دفعوا" },
  failed: { en: "Could not read the door counts:", ar: "تعذّرت قراءة أعداد الأبواب:" },
  answerFailed: { en: "Could not save the answer:", ar: "تعذّر حفظ الرد:" },
} satisfies Record<string, Copy>
