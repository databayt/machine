// chat — the words the trace is shown in: Arabic digits, the front layer's kinds, parts and reasons, in both languages.
// Pure: no React, no IPC (node --test src/components/chat/trace-pure.test.ts).

const AR_DIGITS = "٠١٢٣٤٥٦٧٨٩"
export const digits = (s: string, isAr: boolean) => (isAr ? s.replace(/\d/g, (d) => AR_DIGITS[Number(d)]!).replace(/\./g, "٫") : s)

/** `claude-opus-5-5` -> `opus`; anything else as it is. */
export function shortModel(m: string | null): string | null {
  if (!m) return null
  const hit = m.match(/opus|sonnet|haiku|fable/i)
  return hit ? hit[0].toLowerCase() : m
}

/** `haiku` -> `Haiku`, `local` -> `This computer`. */
export const sourceName = (s: string, isAr = false): string => (s === "local" ? (isAr ? "هذا الجهاز" : "This computer") : s.charAt(0).toUpperCase() + s.slice(1))

/** A Latin identifier inside Arabic words (a department, a route, a model) is isolated, so right-to-left order cannot pull it around. */
export const iso = (x: string, isAr: boolean): string => (isAr ? `\u2068${x}\u2069` : x)

export const FRONT = {
  en: {
    kind: { answer: "answered it", delegate: "handed it to a department", split: "split it into steps", unsure: "was not sure" } as Record<string, string>,
    part: { answer: "the answer", split: "the split card", dept: "department", route: "route", brief: "brief" } as Record<string, string>,
    reason: {
      placed: "the gate had already placed it", gate_placed: "the gate had already placed it", formula: "it is already a formula", empty: "nothing to read", too_long: "the message is too long",
      timeout: "it took too long", offline: "no connection", no_token: "not signed in", setting: "turned off in Settings", off: "turned off", private: "this department's chats are private",
      unauthorised: "that department is not open to you", no_route: "that department has no such route", secret: "the text looked like a secret", stopped: "the send was stopped",
      several: "it looks like several jobs", capped: "the monthly limit is reached", billing: "the monthly limit is reached", ledger: "the monthly limit is reached", daily: "today's limit is reached",
      bad_reply: "no usable answer", bad_json: "no usable answer", bad_request: "no usable answer", error: "no usable answer", status: "no usable answer", model_error: "no usable answer",
      busy: "this computer was busy", too_slow: "this computer is too slow", not_installed: "the model is not installed", unavailable: "the model is not available",
    } as Record<string, string>,
    brief: "brief",
    comma: ", ",
    ms: (n: number) => `${n}ms`,
  },
  ar: {
    kind: { answer: "أجابت", delegate: "أحالتها إلى قسم", split: "قسّمتها إلى خطوات", unsure: "لم تكن متأكدة" } as Record<string, string>,
    part: { answer: "الجواب", split: "بطاقة التقسيم", dept: "القسم", route: "المسار", brief: "الصياغة" } as Record<string, string>,
    reason: {
      placed: "البوابة حدّدت القسم من قبل", gate_placed: "البوابة حدّدت القسم من قبل", formula: "هي صيغة جاهزة", empty: "لا شيء للقراءة", too_long: "الرسالة طويلة جدا",
      timeout: "استغرق وقتا طويلا", offline: "لا يوجد اتصال", no_token: "لم يتم تسجيل الدخول", setting: "مُوقَفة من الإعدادات", off: "مُوقَفة", private: "محادثات هذا القسم خاصة",
      unauthorised: "هذا القسم غير متاح لك", no_route: "ليس لهذا القسم مسار بهذا الاسم", secret: "بدا النص كأنه سرّ", stopped: "أُوقف الإرسال",
      several: "تبدو عدة مهام", capped: "بلغت الحد الشهري", billing: "بلغت الحد الشهري", ledger: "بلغت الحد الشهري", daily: "بلغت حد اليوم",
      bad_reply: "لا جواب صالح", bad_json: "لا جواب صالح", bad_request: "لا جواب صالح", error: "لا جواب صالح", status: "لا جواب صالح", model_error: "لا جواب صالح",
      busy: "هذا الجهاز مشغول", too_slow: "هذا الجهاز بطيء جدا", not_installed: "النموذج غير مثبّت", unavailable: "النموذج غير متاح",
    } as Record<string, string>,
    brief: "الصياغة",
    comma: "، ",
    ms: (n: number) => `${digits(String(n), true)} م.ث`,
  },
} as const

/** The reasons of one note, in plain words. `a, brief: b` is the decision's reason and then the brief's. */
export function reasonText(raw: string, isAr: boolean): string {
  const w = FRONT[isAr ? "ar" : "en"]
  const one = (r: string) => w.reason[r.trim()] ?? iso(r.trim(), isAr)
  const [first = "", ...rest] = raw.split(", brief: ")
  const parts = [one(first), ...rest.map((r) => `${w.brief}: ${one(r)}`)]
  return parts.join(w.comma)
}

/** The parts of `applied` (`dept video`, `route plan`, `answer`, `split`, `brief`) in plain words; the brief carries its wait, once. */
export function appliedText(raw: string, briefMs: number | null, isAr: boolean): string {
  const w = FRONT[isAr ? "ar" : "en"]
  return raw
    .split(" · ")
    .map((p) => {
      const [head = "", ...tail] = p.trim().split(" ")
      if (head === "brief") return briefMs !== null ? `${w.part.brief} ${w.ms(Math.round(briefMs))}` : w.part.brief
      if ((head === "dept" || head === "route") && tail.length) return `${w.part[head]} ${iso(tail.join(" "), isAr)}`
      return w.part[p.trim()] ?? iso(p.trim(), isAr)
    })
    .join(w.comma)
}

export const seconds = (ms: number, isAr: boolean) => digits(`${(ms / 1000).toFixed(1)}`, isAr) + (isAr ? "ث" : "s")
