// A vocabulary the learner could plausibly have written after a few weeks of use (gate-vocab.json shape).
// Test data only. Every phrase is something a person actually says that the packs' own keywords miss.
import type { Vocab } from "./types.ts"

const p = (phrase: string, dept: string, weight: number, count: number) => ({ phrase, dept, weight, count })

export const VOCAB: Vocab = {
  version: 1,
  dictionary: { promt: "prompt", pipline: "pipeline", logn: "login", hogwart: "hogwarts", شرحه: "شرح" },
  phrases: [
    // tech
    p("prompt pipeline", "tech", 3, 12),
    p("bug", "tech", 2, 40),
    p("deploy", "tech", 2, 30),
    p("typecheck", "tech", 2, 9),
    p("login", "support", 1, 5),
    p("خطأ", "tech", 2, 11),
    p("كود", "tech", 2, 14),
    // sales
    p("schools", "sales", 1, 8),
    // video
    p("reel", "video", 3, 21),
    p("ريلز", "video", 3, 9),
    p("film", "video", 2, 17),
    p("rough cut", "video", 3, 6),
    // marketing
    p("post", "marketing", 2, 25),
    p("منشور", "marketing", 3, 19),
    p("campaign", "marketing", 3, 7),
    p("instagram", "marketing", 2, 6),
    p("حملة", "marketing", 3, 5),
    // image
    p("poster", "image", 2, 5),
    p("banner", "image", 2, 4),
    p("thumbnail", "image", 2, 4),
    p("screenshots", "image", 2, 6),
    p("صورة", "image", 2, 8),
    // support
    p("log in", "support", 2, 14),
    p("can't log in", "support", 3, 9),
    p("blank screen", "support", 2, 4),
    p("لا يستطيع الدخول", "support", 3, 7),
    p("outage", "support", 2, 3),
    p("bounce", "support", 2, 3),
    // business
    p("hire", "business", 3, 4),
    p("runway", "business", 3, 5),
    p("استراتيجية", "business", 3, 4),
    // rnd
    p("benchmark", "rnd", 3, 6),
    p("upstream", "rnd", 2, 4),
    p("competitors", "rnd", 3, 5),
    p("منافسين", "rnd", 3, 4),
  ],
  misroutes: [{ phrase: "pricing page", from: "sales", to: "marketing" }],
  intents: [],
  hotwords: [],
}
