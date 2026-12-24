// docs/order — the seven stations drawn on the "Orderchain" page, as plain data.

import type { ChainData } from "./config.ts"

/** Every station reads the same way: what it is for in one line, then three short points. */
export const STATIONS: ChainData["stations"] = [
  {
    id: "doors",
    page: "order-doors",
    name: { en: "Doors", ar: "الأبواب" },
    note: { en: "Where a request comes in.", ar: "من هنا يدخل الطلب." },
    points: [
      { en: "Chat or the terminal", ar: "المحادثة أو الطرفية" },
      { en: "WhatsApp or Slack", ar: "WhatsApp أو Slack" },
      { en: "GitHub issues and cron jobs", ar: "قضايا GitHub والمهام المجدولة" },
    ],
  },
  {
    id: "gate",
    page: "order-gate",
    name: { en: "Gate", ar: "البوابة" },
    note: { en: "Finds the right department.", ar: "تجد القسم المناسب." },
    points: [
      { en: "Fixes the typos", ar: "تصحح الأخطاء الإملائية" },
      { en: "Scores every word", ar: "تحسب نقاط كل كلمة" },
      { en: "Picks the formula", ar: "تختار الصيغة" },
    ],
  },
  {
    id: "prompt",
    page: "order-prompt",
    name: { en: "Prompt", ar: "الطلب" },
    note: { en: "Writes a clear brief.", ar: "يكتب طلباً واضحاً." },
    points: [
      { en: "The goal and the context", ar: "الهدف والسياق" },
      { en: "What is still missing", ar: "ما لا يزال ناقصاً" },
      { en: "What done looks like", ar: "متى يكتمل العمل" },
    ],
  },
  {
    id: "jibril",
    page: "order-gabriel",
    name: { en: "Gabriel", ar: "جبريل" },
    note: { en: "Splits the big requests.", ar: "يقسّم الطلبات الكبيرة." },
    points: [
      { en: "First layer: Haiku 5.5 or a 2B", ar: "الطبقة الأولى: Haiku 5.5 أو 2B" },
      { en: "Puts the steps in order", ar: "يرتّب الخطوات" },
      { en: "Asks before it spends or posts", ar: "يستأذن قبل الإنفاق أو النشر" },
    ],
  },
  {
    id: "department",
    page: "order-department",
    name: { en: "Department", ar: "القسم" },
    note: { en: "Does the work.", ar: "ينجز العمل." },
    points: [
      { en: "Its lead agent runs each step", ar: "وكيله القائد ينفّذ كل خطوة" },
      { en: "Only in its own repos", ar: "داخل مستودعاته فقط" },
      { en: "By its own rules", ar: "وفق قواعده" },
    ],
  },
  {
    id: "steps",
    page: "order-steps",
    name: { en: "Steps", ar: "الخطوات" },
    note: { en: "Tracks every piece.", ar: "تتابع كل جزء." },
    points: [
      { en: "One GitHub issue per step", ar: "قضية على GitHub لكل خطوة" },
      { en: "A commit, link or screenshot", ar: "إيداع أو رابط أو لقطة شاشة" },
      { en: "No proof, no close", ar: "لا تُغلق بلا دليل" },
    ],
  },
  {
    id: "ledger",
    page: "order-ledger",
    name: { en: "Ledger", ar: "السجل" },
    note: { en: "Closes the loop.", ar: "يغلق الحلقة." },
    points: [
      { en: "Accepts the work", ar: "يقبل العمل" },
      { en: "Scores it", ar: "يقيّمه" },
      { en: "Teaches the gate new words", ar: "يعلّم البوابة كلمات جديدة" },
    ],
  },
]

/** The Orderchain page: the seven stations, and what the ledger (the last) sends back to the gate (the second). */
export const ORDER_CHAIN: ChainData = {
  stations: STATIONS,
  feedback: {
    name: { en: "Feedback", ar: "التغذية الراجعة" },
    note: { en: "The ledger teaches the gate new words and the routes it got wrong.", ar: "يعلّم السجل البوابة كلمات جديدة والمسارات التي أخطأت فيها." },
    from: 6,
    to: 1,
  },
}
