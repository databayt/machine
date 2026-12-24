// orderchain — the app's own words around the loop. Everything about the work itself is written in the clone.
import type { Copy } from "../chat/config"

export const copy = {
  loading: { en: "Reading", ar: "جارٍ القراءة" },
  retry: { en: "Again", ar: "أعد" },
  output: { en: "Output", ar: "المخرج" },
  issue: { en: "Issue", ar: "الموضوع" },
  age: { en: "Age", ar: "العمر" },
  hero: { en: "Main character", ar: "البطل" },
  run: { en: "Run", ar: "شغّل" },
  goOn: { en: "Go on", ar: "تابع" },
  stop: { en: "Stop", ar: "أوقف" },
  drawing: { en: "The loop", ar: "الحلقة" },
  writing: { en: "writing", ar: "يكتب" },
  pictures: { en: "drawing", ar: "يرسم" },
  render: { en: "making the file", ar: "يصنع الملف" },
  of: { en: "of", ar: "من" },
  needs: { en: "Make and accept this first, with the same choices:", ar: "اصنع هذا واقبله أولًا، بالاختيارات نفسها:" },
  yes: { en: "Yes", ar: "نعم" },
  back: { en: "Send back", ar: "أعدها" },
  why: { en: "Why?", ar: "لماذا؟" },
  whichPages: { en: "Which pages? None means all of them.", ar: "أي صفحات؟ إن لم تختر فكلها." },
  cancel: { en: "Cancel", ar: "إلغاء" },
  send: { en: "Send", ar: "أرسل" },
  draftOnly: { en: "A yes keeps it as a team draft. Nothing is published.", ar: "نعم تحفظها مسودة للفريق، ولا يُنشر شيء." },
  accepted: { en: "Accepted by a person, as a team draft", ar: "قبلها إنسان مسودةً للفريق" },
  stopped: { en: "Stopped after two tries", ar: "توقفت بعد محاولتين" },
  waiting: { en: "Waiting for you", ar: "بانتظارك" },
  paused: { en: "Not running", ar: "متوقفة" },
  twoMore: { en: "Two more tries", ar: "محاولتان أخريان" },
  tries: { en: "Every try", ar: "كل المحاولات" },
  good: { en: "passed", ar: "نجحت" },
  notes: { en: "Notes for you, never sent to a model", ar: "ملاحظات لك، لا تُرسل إلى نموذج" },
  earlier: { en: "Earlier runs", ar: "مرات سابقة" },
  open: { en: "Open", ar: "افتح" },
  film: { en: "Film", ar: "الفيلم" },
  pdf: { en: "Magazine", ar: "المجلة" },
  noPicture: { en: "The picture could not be read", ar: "تعذّرت قراءة الصورة" },
  accounts: { en: "What this computer works through", ar: "ما يعمل به هذا الجهاز" },
  tools: { en: "Tools", ar: "الأدوات" },
  until: { en: "until", ar: "حتى" },
  opens: { en: "It opens again:", ar: "يفتح ثانية:" },
  notUsed: { en: "not used by the loop", ar: "لا تستعمله الحلقة" },
} satisfies Record<string, Copy>

/** Why the loop did not go on, and what to do about it. */
export const troubles: Record<string, Copy> = {
  "no-access": { en: "Your profile does not include this repository.", ar: "ملفك لا يشمل هذا المستودع." },
  "no-clone": { en: "The repository is not on this computer. Add it from Repos.", ar: "المستودع ليس على هذا الجهاز. أضفه من المستودعات." },
  "old-clone": { en: "The copy on this computer is older than the loop. Update it from Repos.", ar: "نسخة هذا الجهاز أقدم من الحلقة. حدّثها من المستودعات." },
  "not-installed": { en: "The repository's packages are not installed. Run pnpm install in its folder.", ar: "حزم المستودع غير مثبتة. شغّل pnpm install في مجلده." },
  "no-node": { en: "Node was not found on this computer.", ar: "لم نجد Node على هذا الجهاز." },
  busy: { en: "Another run is being worked on. Stop it or wait for it.", ar: "هناك عمل آخر جارٍ. أوقفه أو انتظره." },
  "picture-busy": { en: "Another picture is being drawn. Try again when it is done.", ar: "تُرسم صورة أخرى الآن. أعد المحاولة حين تنتهي." },
  "mac-only": { en: "Pictures are drawn on the Mac only. Everything written works here.", ar: "الصور تُرسم على ماك فقط. كل ما يُكتب يعمل هنا." },
  limit: { en: "The picture account reached its limit. What was drawn is kept.", ar: "بلغ حساب الصور حده. ما رُسم محفوظ." },
  login: { en: "The picture account needs a sign-in in the Chrome that Kun draws in.", ar: "حساب الصور يحتاج إلى تسجيل دخول في متصفح كروم الذي يرسم به كن." },
  "bad-input": { en: "That choice is not on the list.", ar: "هذا الاختيار ليس في القائمة." },
}

export const states: Record<string, Copy> = {
  ready: { en: "ready", ar: "جاهز" },
  planned: { en: "planned", ar: "مخطط" },
  blocked: { en: "blocked", ar: "متوقف" },
  missing: { en: "not on this computer", ar: "ليس على هذا الجهاز" },
  login: { en: "sign-in needed", ar: "يلزم تسجيل الدخول" },
  limit: { en: "at its limit", ar: "بلغ حده" },
  restricted: { en: "restricted on this account", ar: "مقيّد على هذا الحساب" },
  unknown: { en: "not known", ar: "غير معروف" },
}

export const accounts: Record<string, Copy> = {
  "agent:claude": { en: "Claude, your plan", ar: "كلود، خطتك" },
  "image:chatgpt": { en: "ChatGPT pictures", ar: "صور ChatGPT" },
  "image:gemini": { en: "Gemini pictures", ar: "صور Gemini" },
}
