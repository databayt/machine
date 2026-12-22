// sales — the strings of the runner's row on Sales > Going out, ar + en.
import type { Copy } from "../chat/config.ts"
import type { Hold } from "./runner-types.ts"

export const runnerCopy = {
  title: { en: "This computer sends school emails", ar: "هذا الجهاز يرسل رسائل المدارس" },
  off: { en: "Off. Do the dry run first, then switch it on.", ar: "متوقف. نفّذ التجربة أولًا ثم شغّله." },
  lastRun: { en: "Last run", ar: "آخر تشغيل" },
  running: { en: "Running now, since", ar: "يعمل الآن، منذ" },
  never: { en: "No run yet.", ar: "لم يعمل بعد." },
  failed: { en: "The last run ended with an error.", ar: "انتهى آخر تشغيل بخطأ." },
  timedOut: { en: "The last run took too long and was stopped.", ar: "استغرق آخر تشغيل وقتًا طويلًا فأُوقف." },
  waiting: { en: "Waiting:", ar: "بانتظار:" },
} satisfies Record<string, Copy>

export const holdCopy: Record<Hold, Copy> = {
  not_windows: { en: "only a Windows computer sends by itself.", ar: "الإرسال التلقائي من ويندوز فقط." },
  switched_off: { en: "sending is switched off here.", ar: "الإرسال متوقف على هذا الجهاز." },
  no_right: { en: "your profile does not allow sending.", ar: "ملفك لا يسمح بالإرسال." },
  no_checkout: { en: "the hogwarts code is not on this computer.", ar: "شيفرة hogwarts غير موجودة على هذا الجهاز." },
  no_modules: { en: "hogwarts packages are not installed.", ar: "حزم hogwarts غير مثبّتة." },
  no_node: { en: "Node.js is not installed.", ar: "Node.js غير مثبّت." },
  no_token: { en: "this computer is not signed in to kun.", ar: "هذا الجهاز غير مسجّل الدخول في kun." },
  no_crm_key: { en: "the CRM key is not set.", ar: "مفتاح CRM غير مضاف." },
  no_mailbox: { en: "connect sales@databayt.org in Mail.", ar: "اربط sales@databayt.org في البريد." },
  code_unknown: { en: "could not check that the code is up to date.", ar: "تعذّر التأكد من أن الشيفرة محدّثة." },
  code_changed: { en: "the sending code was changed on this computer.", ar: "شيفرة الإرسال عُدّلت على هذا الجهاز." },
  code_differs: { en: "the sending code is not up to date.", ar: "شيفرة الإرسال غير محدّثة." },
  could_not_start: { en: "the run could not be started.", ar: "تعذّر بدء التشغيل." },
}
