// What Settings says of the learned voice (machine#242). Pure, so node tests it.
// Nothing here says Kun listens only to the owner: it does not yet.

import type { VoiceIdStatus } from "./types.ts"

export const WORDS = {
  title: { en: "Learn my voice", ar: "تعلّم صوتي" },
  about: { en: "Kun learns your voice as you talk. It stays on this computer.", ar: "يتعلّم كن صوتك أثناء حديثك. يبقى على هذا الجهاز." },
  forget: { en: "Forget my voice", ar: "انسَ صوتي" },
}

/** One line of what is learned so far. */
export function learnedLine(s: VoiceIdStatus, isAr: boolean): string {
  const pick = (w: { en: string; ar: string }) => (isAr ? w.ar : w.en)
  if (s.learned) return pick({ en: "Your voice is learned.", ar: "تعلّمتُ صوتك." })
  if (!s.on) return pick({ en: "Off. Nothing is being learned.", ar: "متوقف. لا يتعلّم شيئًا." })
  if (s.dictate > 0)
    return pick({
      en: "To know which voice is yours, hold Space and dictate a few sentences, twice.",
      ar: "ليعرف أي صوت هو صوتك، اضغط مطولًا على المسافة وأملِ بضع جمل، مرتين.",
    })
  if (s.pieces === 0) return pick({ en: "Nothing learned yet.", ar: "لم يتعلّم شيئًا بعد." })
  const n = Math.min(s.pieces, s.needed)
  return isAr ? `جارٍ التعلّم: ${n} من ${s.needed} عيّنات.` : `Learning: ${n} of ${s.needed} samples.`
}

/** Whether there is anything to forget. */
export function hasSomething(s: VoiceIdStatus): boolean {
  return s.learned || s.pieces > 0
}
