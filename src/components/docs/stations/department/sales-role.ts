// docs/stations/department/sales-role: one professional role of Opportunities, the Seek loop run for Databayt.
import type { Page, Status, Text } from "../../config.ts"
import { B, S, T } from "../helpers.ts"
import { ID } from "./sales-id.ts"

/** The steps of the loop that already run for this role today; the rest are drawn as planned. */
type Beat = "find" | "card" | "write" | "send" | "follow"

export interface Role {
  id: string
  title: Text
  lead: Text
  /** The first box: what appears. */
  start: [string, string]
  /** Where it looks, as one box. */
  find: [string, string]
  /** The board its cards sit on. */
  board: [string, string]
  /** What it writes, as one box. */
  write: [string, string]
  /** How it goes out, once the owner says yes. */
  send: [string, string]
  /** The last box: what you hear. */
  end: [string, string]
  whom: Text[]
  where: Text[]
  writes: Text[]
  /** Its own rules, after the three every role keeps. */
  rules: Text[]
  works?: Beat[]
}

const RULES: Text[] = [
  T("Every number, date and credential comes from Databayt's facts or the call itself. Anything else holds the card.", "كل رقم وتاريخ وشهادة من حقائق Databayt أو من الدعوة نفسها. وأي شيء غيرها يوقف البطاقة."),
  T("Nothing goes out without the owner's yes, in Databayt's name only.", "لا يخرج شيء دون موافقة المالك، وباسم Databayt فقط."),
  T("A stop is permanent: whoever says no is never contacted again.", "التوقف دائم: من قال لا لا يُراسَل مرة أخرى."),
]

export const role = (r: Role): Page => {
  const at = (b: Beat): Status => (r.works?.includes(b) ? "works" : "planned")
  return {
    id: `${ID}-jobs-${r.id}`,
    parent: `${ID}-jobs`,
    title: r.title,
    lead: r.lead,
    blocks: [
      {
        head: T("From the call to the answer", "من الدعوة إلى الرد"),
        flow: [
          S("start", ...r.start),
          S("step", ...r.find, undefined, at("find")),
          S("ask", "Does it concern Databayt?", "هل يعني Databayt؟", undefined, undefined, [
            B("No", "لا", [S("end", "Dropped, with the reason on the card", "يُستبعد، والسبب على البطاقة")]),
            B("Yes", "نعم", [S("step", ...r.board, undefined, at("card"))]),
          ]),
          S("step", ...r.write, undefined, at("write")),
          S("ask", "Does the owner say yes?", "هل يوافق المالك؟", undefined, undefined, [
            B("No", "لا", [S("end", "Held with a reason; nothing goes out", "يُوقف مع السبب، ولا يخرج شيء")]),
            B("Yes", "نعم", [S("step", ...r.send, undefined, at("send"))]),
          ]),
          S("step", "A nudge on day 7 and day 14, then a quiet archive", "تذكير في اليوم 7 واليوم 14، ثم أرشفة هادئة", undefined, at("follow")),
          S("end", ...r.end),
        ],
      },
      { head: T("Who it reaches", "من يصل إليه"), items: r.whom },
      { head: T("Where it finds them", "أين يجدهم"), items: r.where },
      { head: T("What it writes", "ما يكتبه"), items: r.writes },
      { head: T("Its rules", "قواعده"), items: [...RULES, ...r.rules] },
    ],
  }
}
