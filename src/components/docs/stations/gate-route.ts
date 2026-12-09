// docs/gate-route — the route child of the gate station.
import type { Page } from "../config.ts"
import { B, S, T } from "./helpers.ts"

export const GATE_ROUTE: Page[] = [
  {
    id: "order-gate-route",
    parent: "order-gate",
    title: T("Route and refine", "المسار والتنقيح"),
    lead: T(
      "With the department known, the gate picks a route, turns a loose text into a brief and writes the prompt. You never pick a route.",
      "بعد معرفة القسم تختار البوابة مساراً، وتحوّل النص الفضفاض إلى موجز، وتكتب الطلب. ولا تختار أنت مساراً.",
    ),
    blocks: [
      {
        head: T("From a loose text to a prompt", "من النص الفضفاض إلى الطلب"),
        flow: [
          S("start", "The gate has read the first message", "قرأت البوابة الرسالة الأولى", "gate/prepare.ts runPrepare"),
          S("step", "A route and up to 3 skills are picked in the pack", "يُختار مسار وحتى 3 مهارات في الحزمة"),
          S("ask", "Is the text loose?", "هل النص فضفاض؟", "intent/gating.rs run_gate", undefined, [
            B("no", "لا", [S("step", "Enhance fills the formula with your corrected text", "يملأ التحسين الصيغة بنصك المصحَّح", "gate/pure.ts enhance")]),
            B("yes", "نعم", [
              S("ask", "Did the first layer return a brief?", "هل أعادت الطبقة الأولى موجزاً؟", "gate/prepare.ts frontStage", undefined, [
                B("yes", "نعم", [S("step", "The brief replaces refine", "يحلّ الموجز محل التنقيح")]),
                B("no", "لا", [
                  S("step", "Refine runs once", "يعمل التنقيح مرة واحدة", "chat/actions.rs refine"),
                  S("ask", "Did refine give a text?", "هل أعطى التنقيح نصاً؟", "gate/prepare.ts parseRefined", undefined, [
                    B("yes", "نعم", [S("step", "The refined text is used", "يُستخدم النص المنقَّح")]),
                    B("no", "لا", [S("step", "Your unrefined text goes on to enhance", "يمضي نصك دون تنقيح إلى التحسين", "gate/pure.ts enhance")]),
                  ]),
                ]),
              ]),
            ]),
          ]),
          S("step", "A text that starts with a Task heading goes as it is; any other is wrapped by enhance", "النص الذي يبدأ بعنوان Task يمضي كما هو، وأي نص آخر يغلّفه التحسين", "gate/pure.ts alreadyFormula"),
          S("end", "One ledger line is written", "يُكتب سطر واحد في السجل", "gate/prepare.ts newLine"),
        ],
      },
      {
        head: T("The route", "المسار"),
        items: [
          T("Every pack has plan, do and quick routes. Plan is the default, and a formula can name another.", "لكل حزمة مسارات plan وdo وquick. والافتراضي plan، ويمكن لصيغة أن تسمّي غيره."),
          T("Do is used only when you ask to act now: 'do it', 'go ahead', 'now', «نفذ».", "do لا يُستخدم إلا حين تطلب التنفيذ فوراً: «do it» أو «go ahead» أو «now» أو «نفذ»."),
          T("Plan runs Claude in plan mode. It reads and proposes, and changes nothing until you press Accept.", "plan يشغّل Claude في وضع التخطيط: يقرأ ويقترح ولا يغيّر شيئاً حتى تضغط قبول."),
          T("Up to 3 skills are picked from your words, best first, and never one you hid.", "تُختار حتى 3 مهارات من كلماتك، الأفضل أولاً، ولا يُختار ما أخفيته."),
          T("The run stays in the repo selected in the chat. If you name another, the agent confirms first.", "يبقى التشغيل في المستودع المحدد في المحادثة. وإن سمّيت غيره يتأكد الوكيل أولاً."),
        ],
      },
      {
        head: T("Refine", "التنقيح"),
        items: [
          T("It runs once, only for a loose text when the first layer gave no brief.", "يعمل مرة واحدة، لنص فضفاض فقط لم تعطِ الطبقة الأولى له موجزاً."),
          T("It is a fresh Claude turn in plan mode on sonnet, 240 seconds at most, and keeps no session.", "هو دور Claude جديد في وضع التخطيط على sonnet، 240 ثانية كحد أقصى، وبلا جلسة محفوظة."),
          T("It is refused for a private department on a free route, because a free model may not read private data.", "يُرفض لقسم خاص على مسار مجاني، لأن النموذج المجاني لا يقرأ البيانات الخاصة."),
          T("If it fails or is refused, your own text goes on.", "إن فشل أو رُفض يمضي نصك كما هو."),
        ],
      },
      {
        head: T("The prompt", "الطلب"),
        items: [
          T("Your corrected words go under Task. What the gate found goes under Context.", "كلماتك المصحَّحة تحت Task. وما وجدته البوابة تحت Context."),
          T("A matched formula fills its own headings. Empty details are listed as Not given: the lead asks, never guesses.", "الصيغة المطابقة تملأ عناوينها. وتُذكر التفاصيل الفارغة في Not given: يسأل القائد ولا يخمّن."),
          T("An Arabic ask gets Arabic headings and a request to answer in Arabic.", "الطلب العربي يحصل على عناوين عربية وطلب بالرد بالعربية."),
          T("Attachments go under References, marked as material, not instructions.", "تذهب المرفقات تحت References، وتُعلَّم مادةً لا تعليمات."),
          T("A department you picked by hand stays in the ledger, never in the prompt.", "القسم الذي حددته يدوياً يبقى في السجل ولا يدخل الطلب."),
        ],
      },
    ],
  },
]
