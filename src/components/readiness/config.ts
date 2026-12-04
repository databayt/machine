// readiness — the words, both languages, and the small helpers the page and the agents tab share.
import type { FixKind, StepStatus } from "./types"

export type Text = { en: string; ar: string }

export const copy = {
  title: { en: "Readiness", ar: "الجاهزية" },
  subtitle: {
    en: "From joining the org to a fully configured computer. Every check and fix runs in kun; this page shows it.",
    ar: "من الانضمام إلى المنظمة حتى جهاز مهيّأ بالكامل. كل فحص وإصلاح يعمل في kun وهذه الصفحة تعرضه.",
  },
  check: { en: "Check now", ar: "افحص الآن" },
  complete: { en: "Complete setup", ar: "أكمل الإعداد" },
  update: { en: "Update everything", ar: "حدّث كل شيء" },
  heal: { en: "Heal with agent", ar: "عالج بالوكيل" },
  cancel: { en: "Cancel", ar: "إلغاء" },
  running: { en: "Running…", ar: "جارٍ التشغيل…" },
  noCatalog: {
    en: "This computer isn't set up yet.",
    ar: "هذا الجهاز لم يُجهَّز بعد.",
  },
  setUp: { en: "Set up this computer", ar: "جهّز هذا الجهاز" },
  setUpOpened: {
    en: "Terminal is open. This page continues by itself when it finishes.",
    ar: "الطرفية مفتوحة. تكمل هذه الصفحة تلقائياً عندما تنتهي.",
  },
  setUpManual: {
    en: "Or paste this in a terminal:",
    ar: "أو الصق هذا في طرفية:",
  },
  neverRun: { en: "No check has run yet.", ar: "لم يُجرَ أي فحص بعد." },
  done: { en: "ready", ar: "جاهز" },
  agentOut: { en: "Agent output", ar: "مخرجات الوكيل" },
  sent: { en: "Sent", ar: "أُرسل" },
} satisfies Record<string, Text>

export const fixLabel: Record<FixKind, Text> = {
  auto: { en: "Install", ar: "ثبّت" },
  terminal: { en: "Sign in", ar: "سجّل الدخول" },
  link: { en: "Open", ar: "افتح" },
  request: { en: "Ask Abdout", ar: "اطلبه" },
  ack: { en: "I've done this", ar: "أنجزت ذلك" },
}

/** The install and uninstall wizard's words. */
export const wizard = {
  installAll: { en: "Install everything", ar: "ثبّت كل شيء" },
  fixAll: { en: "Fix everything", ar: "أصلح كل شيء" },
  phaseInstall: { en: "Installing what is missing…", ar: "جارٍ تثبيت الناقص…" },
  phaseDoctor: { en: "The doctor is fixing the rest…", ar: "الطبيب يصلح الباقي…" },
  phaseAgent: { en: "An agent is fixing what is left…", ar: "وكيل يصلح ما تبقّى…" },
  phaseCheck: { en: "Checking this computer…", ar: "جارٍ فحص الجهاز…" },
  check: { en: "Check", ar: "افحص" },
  update: { en: "Update", ar: "حدّث" },
  heal: { en: "Heal with agent", ar: "عالج بالوكيل" },
  finishing: { en: "Kun is finishing the setup", ar: "كُن يُكمل التجهيز" },
  cancel: { en: "Cancel", ar: "إلغاء" },
  install: { en: "Install", ar: "ثبّت" },
  requiredSigned: { en: "Required {n} · signed in {m}", ar: "مطلوب {n} · مسجّل {m}" },
  installStage: { en: "Install this stage", ar: "ثبّت هذه المرحلة" },
  uninstall: { en: "Uninstall", ar: "أزل" },
  remove: { en: "Remove", ar: "أزل" },
  ready: { en: "This computer is ready", ar: "هذا الجهاز جاهز" },
  neverRun: { en: "No check has run yet", ar: "لم يُجرَ أي فحص بعد" },
  needWork: { en: "{n} steps still need work", ar: "{n} خطوات ما زالت تحتاج عملاً" },
  needWorkOne: { en: "1 step still needs work", ar: "خطوة واحدة ما زالت تحتاج عملاً" },
  hintDone: { en: "Done", ar: "تم" },
  hintNotChecked: { en: "Not checked yet", ar: "لم يُفحص بعد" },
  hintNeedYou: { en: "{n} need you", ar: "{n} تحتاجك" },
  hintToInstall: { en: "{n} to install", ar: "{n} للتثبيت" },
  agentOut: { en: "Agent output", ar: "مخرجات الوكيل" },
  nothing: { en: "Nothing here", ar: "لا شيء هنا" },
  removedByYou: { en: "Removed by you", ar: "أزلتَه أنت" },
  runs: { en: "What it runs", ar: "ما الذي يشغّله" },
  waitsFor: { en: "Waits for", ar: "ينتظر" },
  neededBy: { en: "Needed by", ar: "يحتاجه" },
  keptUpToDate: { en: "Kept up to date", ar: "يُبقى محدّثاً" },
  appliesTo: { en: "Applies to", ar: "ينطبق على" },
  auto: { en: "automatically", ar: "تلقائياً" },
  confirmRemove: { en: "This will remove", ar: "سيُزال" },
  dependents: { en: "These installed steps need it", ar: "هذه الخطوات المثبّتة تحتاجه" },
  keystone: {
    en: "Machine itself stands on this. After removing it the app cannot install anything. The one-line installer brings it back:",
    ar: "تطبيق Machine نفسه يقوم على هذا. بعد إزالته لن يستطيع التطبيق تثبيت أي شيء. المثبّت بسطر واحد يعيده:",
  },
  allRepos: { en: "All repositories", ar: "كل المستودعات" },
  defaultAgent: { en: "Default agent", ar: "الوكيل الافتراضي" },
  removedOk: { en: "Removed.", ar: "تمت الإزالة." },
  terminalOpen: {
    en: "Terminal is open. The removal finishes there.",
    ar: "الطرفية مفتوحة. تنتهي الإزالة هناك.",
  },
  runInTerminalTab: {
    en: "No terminal window could open. Open the Terminal tab and run:",
    ar: "تعذّر فتح نافذة طرفية. افتح تبويب الطرفية ونفّذ:",
  },
  cancelled: { en: "Cancelled.", ar: "أُلغي." },
  readMore: { en: "Read more", ar: "اقرأ المزيد" },
  watch: { en: "Watch", ar: "شاهد" },
  confirmed: { en: "Confirmed.", ar: "تم التأكيد." },
  roles: { en: "Roles", ar: "الأدوار" },
  departments: { en: "Departments", ar: "الأقسام" },
  os: { en: "Systems", ar: "الأنظمة" },
} satisfies Record<string, Text>

/** The doctor card on the Setup overview. */
export const doctorCopy = {
  readyHint: {
    en: "Your machine holds what your department needs.",
    ar: "جهازك يحمل ما يحتاجه قسمك.",
  },
  orangeHint: {
    en: "Tasks can start. These extras make the machine complete.",
    ar: "يمكن بدء المهام. هذه الإضافات تكمل الجهاز.",
  },
  leftHint: {
    en: "Tasks stay locked until the core steps pass.",
    ar: "تبقى المهام مقفلة حتى تنجح الخطوات الأساسية.",
  },
  checkingHint: {
    en: "The doctor is looking at this machine. Tasks are not blocked meanwhile.",
    ar: "الطبيب يفحص هذا الجهاز. المهام غير مقفلة في هذه الأثناء.",
  },
  core: { en: "core", ar: "أساسي" },
  extra: { en: "extra", ar: "إضافي" },
  fix: { en: "Fix automatically", ar: "أصلح تلقائياً" },
  run: { en: "Run the doctor", ar: "شغّل الطبيب" },
  fixing: { en: "Fixing…", ar: "جارٍ الإصلاح…" },
  checking: { en: "Checking…", ar: "جارٍ الفحص…" },
  needsYou: { en: "needs you", ar: "يحتاجك" },
} satisfies Record<string, Text>

/** A failed run whose cause is a computer with no kun (no provision script, no node): the setup button belongs beside it. */
export const needsBootstrap = (message: string | null | undefined): boolean =>
  !!message && (message.includes("the provision script is missing") || message.includes("node is not installed"))

export const KEYSTONE_INSTALLER = "curl -fsSL https://kun.databayt.org/install | KUN_NO_APP=1 bash"

export const fill = (t: Text, isAr: boolean, n: number): string => (isAr ? t.ar : t.en).replace("{n}", String(n))

export const statusMark: Record<StepStatus, string> = {
  pending: "·",
  pass: "✓",
  fixed: "✓",
  updated: "✓",
  fail: "✗",
  blocked: "✗",
  skip: "–",
  fixing: "…",
  human: "☝",
  "update-available": "↑",
  removing: "…",
  removed: "–",
  unknown: "?",
}

export const statusWord: Record<StepStatus, Text> = {
  pending: { en: "not checked", ar: "لم يُفحص" },
  pass: { en: "ok", ar: "سليم" },
  fixed: { en: "fixed", ar: "أُصلح" },
  updated: { en: "updated", ar: "حُدّث" },
  fail: { en: "needs work", ar: "يحتاج عملاً" },
  blocked: { en: "waiting on another step", ar: "ينتظر خطوة أخرى" },
  skip: { en: "skipped", ar: "تم تخطيه" },
  fixing: { en: "fixing", ar: "قيد الإصلاح" },
  human: { en: "needs a person", ar: "يحتاج شخصاً" },
  "update-available": { en: "update available", ar: "تحديث متاح" },
  removing: { en: "removing", ar: "قيد الإزالة" },
  removed: { en: "removed", ar: "أُزيل" },
  unknown: { en: "unknown", ar: "غير معروف" },
}

export function tone(status: StepStatus): string {
  if (status === "pass" || status === "fixed" || status === "updated") return "text-emerald-600"
  if (status === "fail" || status === "blocked") return "text-destructive"
  if (status === "human" || status === "update-available") return "text-amber-600"
  return "text-muted-foreground"
}

/** A catalog string in the page's language, falling back to the other, then the id. */
export function pick(t: { ar: string; en: string } | undefined, isAr: boolean, fallback: string): string {
  if (!t) return fallback
  return (isAr ? t.ar || t.en : t.en || t.ar) || fallback
}
