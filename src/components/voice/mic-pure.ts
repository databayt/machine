// voice — the microphone's faults, named. A getUserMedia rejection (or a silent stream) becomes one sentence that
// says what to do. No React, no IPC (node --test src/components/voice/mic-pure.test.ts).

export type MicOs = "mac" | "windows" | "other"
export type MicFault = "denied" | "missing" | "busy" | "no_sound" | "other"

/** Wait before the one retry of a busy device (the dictation mic may still be closing). */
export const MIC_RETRY_MS = 300
/** No audio batch within this long of the mic starting (unmuted) means a suspended context or a dead stream. */
export const NO_SOUND_MS = 1500

/** The cause behind a DOMException name from getUserMedia. */
export function micFaultOf(errorName: string | undefined): MicFault {
  switch (errorName) {
    case "NotAllowedError":
    case "SecurityError":
      return "denied"
    case "NotFoundError":
    case "OverconstrainedError":
      return "missing"
    case "NotReadableError":
    case "AbortError":
      return "busy"
    default:
      return "other"
  }
}

/** Is this rejection worth one more try? (The device is held by someone who may let go.) */
export function isMicRetryable(errorName: string | undefined): boolean {
  return micFaultOf(errorName) === "busy"
}

/** The `name` of whatever was thrown, when it has one. */
export function errorNameOf(err: unknown): string | undefined {
  if (typeof err === "object" && err !== null && "name" in err && typeof err.name === "string") return err.name
  return undefined
}

export function micOsOf(userAgent: string): MicOs {
  if (/Mac OS X|Macintosh|Mac_PowerPC/i.test(userAgent)) return "mac"
  if (/Windows/i.test(userAgent)) return "windows"
  return "other"
}

const DENIED: Record<MicOs, { en: string; ar: string }> = {
  mac: {
    en: "Kun is not allowed to use the microphone. Allow it in System Settings, Privacy & Security, Microphone.",
    ar: "كن غير مسموح له باستخدام الميكروفون. اسمح به من إعدادات النظام، الخصوصية والأمان، الميكروفون.",
  },
  windows: {
    en: "Kun is not allowed to use the microphone. Allow it in Settings, Privacy & security, Microphone.",
    ar: "كن غير مسموح له باستخدام الميكروفون. اسمح به من الإعدادات، الخصوصية والأمان، الميكروفون.",
  },
  other: {
    en: "Kun is not allowed to use the microphone. Allow it in the system's privacy settings.",
    ar: "كن غير مسموح له باستخدام الميكروفون. اسمح به من إعدادات الخصوصية في النظام.",
  },
}

const FIXED: Record<"missing" | "busy" | "no_sound", { en: string; ar: string }> = {
  missing: {
    en: "No microphone was found. Plug one in or check the sound settings.",
    ar: "لم يُعثر على ميكروفون. وصّل واحداً أو تحقق من إعدادات الصوت.",
  },
  busy: {
    en: "Another app is using the microphone. Close it and try again.",
    ar: "تطبيق آخر يستخدم الميكروفون. أغلقه وحاول مرة أخرى.",
  },
  no_sound: {
    en: "The microphone gives no sound. Check that it is not muted and that it is the selected input.",
    ar: "الميكروفون لا يعطي صوتاً. تأكد أنه غير مكتوم وأنه المدخل المحدد.",
  },
}

/** The sentence for a fault. `errorName` only shows for `other`. */
export function micFaultText(fault: MicFault, os: MicOs, lang: "ar" | "en", errorName?: string): string {
  if (fault === "denied") return DENIED[os][lang]
  if (fault !== "other") return FIXED[fault][lang]
  const name = errorName ? ` (${errorName})` : ""
  return lang === "ar" ? `تعذّر فتح الميكروفون${name}.` : `The microphone could not be opened${name}.`
}
