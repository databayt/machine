// homes — the words of Mkan's three tabs.
import type { Copy } from "../chat/config"

export const copy = {
  loading: { en: "Reading", ar: "جارٍ القراءة" },
  failed: { en: "Could not be read", ar: "تعذّرت القراءة" },
  retry: { en: "Again", ar: "أعد" },
  withPhotos: { en: "with photos", ar: "بصور" },
  waiting: { en: "waiting", ar: "بالانتظار" },
  running: { en: "running", ar: "يعمل الآن" },
  nextBatch: { en: "Start the next batch", ar: "ابدأ الدفعة التالية" },
  photos: { en: "photos", ar: "صور" },
  noPhotos: { en: "No pictures", ar: "لا صور" },
  makeAgain: { en: "Make again", ar: "أعد الصنع" },
  undo: { en: "Undo", ar: "تراجع" },
  undoAsk: { en: "Put the old photos and text back?", ar: "هل نعيد الصور والنص القديم؟" },
  yes: { en: "Yes", ar: "نعم" },
  no: { en: "No", ar: "لا" },
  postNow: { en: "Post now", ar: "انشر الآن" },
  postAsk: { en: "This posts today's homes to the public TikTok page. Go on?", ar: "سينشر هذا منازل اليوم على صفحة تيك توك العامة. هل نتابع؟" },
  today: { en: "today", ar: "اليوم" },
  views: { en: "views", ar: "مشاهدة" },
  posted: { en: "posted", ar: "نُشر" },
  empty: { en: "Nothing today", ar: "لا شيء اليوم" },
  run: { en: "Run", ar: "شغّل" },
  pause: { en: "Pause", ar: "أوقف" },
  resume: { en: "Resume", ar: "استأنف" },
  runAsk: { en: "This runs on the live site and pages. Run it now?", ar: "يعمل هذا على الموقع والصفحات الحية. هل نشغّله الآن؟" },
} satisfies Record<string, Copy>

export const queueStates: Record<string, Copy> = {
  ready: { en: "ready", ar: "جاهز" },
  waiting: { en: "waiting", ar: "بالانتظار" },
  pending: { en: "not confirmed", ar: "غير مؤكد" },
  refused: { en: "refused", ar: "مرفوض" },
}
