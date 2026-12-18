// docs/stations/token-pool/chat — every way a home chat turn can end up on the pool, and the side calls that never do.
// The usage page shows how often each path ran; change a path in the app: change it here (databayt/machine#255).
import type { Page } from "../../config.ts"
import { B, R, S, T } from "../helpers.ts"

const CHART = [
  S("start", "You send a message on the home chat", "ترسل رسالة في المحادثة الرئيسية"),
  S("ask", "Is it private work (client data)?", "هل هو عمل خاص (بيانات عملاء)؟", "chat/class.rs run_class", undefined, [
    B("private", "خاص", [S("end", "Your own Claude only; never the pool", "Claude الخاص بك فقط، ولا مجمّع أبداً", "chat/class.rs run_class", "works")]),
    B("not private", "غير خاص", [
      S("ask", "Which route does the turn take?", "أي مسار يسلكه الدور؟", "chat/pick.rs route_choice", undefined, [
        B("OmniRoute in Settings", "OmniRoute في الإعدادات", [
          S("end", "Every turn runs Claude Code on the pool: code for the main model, fast for haiku and subagents", "كل دور يشغّل Claude Code على المجمّع: code للرئيسي وfast لـ haiku والوكلاء الفرعيين", "model/env.rs route_env", "works"),
        ]),
        B("/free typed", "كتبتَ ‎/free", [
          S("end", "This turn only, on the Settings free route if ready, else the first ready one", "هذا الدور فقط، على المسار المجاني في الإعدادات إن كان جاهزاً وإلا أول مسار جاهز", "chat/pick.rs route_choice", "works"),
        ]),
        B("Claude (default)", "Claude (الافتراضي)", [
          S("ask", "Did Claude answer?", "هل أجاب Claude؟", "chat/run.rs should_fall_back", undefined, [
            B("yes", "نعم", [S("end", "No pool call at all", "لا طلب للمجمّع إطلاقاً")]),
            B("unavailable before the answer", "غير متاح قبل الإجابة", [
              S("step", "Fallback Auto climbs the ladder; the pool is first when the ledger and a live probe agree it is ready, last otherwise", "البديل التلقائي يصعد السلم، والمجمّع أولاً حين يتفق السجل والفحص الحي على جاهزيته وإلا فأخيراً", "model/fallback.rs ready_fallbacks", "works"),
              S("end", "A Note line names the route; a free provider can read what it gets", "سطر ملاحظة يسمّي المسار، والمزوّد المجاني يقرأ ما يصله", "chat/fallback.rs ladder_after", "works"),
            ]),
            B("hit its limit mid answer", "بلغ حده أثناء الإجابة", [
              S("end", "The same session goes on, free, until the limit resets (being built)", "تكمل الجلسة نفسها مجاناً حتى يتجدد الحد (قيد البناء)", "machine#255", "planned"),
            ]),
          ]),
        ]),
        B("Carry to a lane", "النقل إلى مسار", [
          S("end", "A new session on o or f, both pool lanes", "جلسة جديدة على o أو f وكلاهما من مسارات المجمّع", "chat/carry.rs lane_kind", "works"),
        ]),
      ]),
    ]),
  ]),
]

export const CHAT: Page = {
  id: "token-pool-chat",
  parent: "token-pool",
  title: T("Chat", "المحادثة والمجمّع"),
  lead: T(
    "The home chat runs on your own Claude. It reaches the pool only when you choose it, type /free, carry the chat to a free lane, or when Claude cannot answer.",
    "تعمل المحادثة الرئيسية على Claude الخاص بك. ولا تصل إلى المجمّع إلا حين تختاره أو تكتب ‎/free أو تنقل المحادثة إلى مسار مجاني أو حين يعجز Claude عن الإجابة.",
  ),
  blocks: [
    { head: T("Every path to the pool", "كل الطرق إلى المجمّع"), flow: CHART },
    {
      head: T("What a pool turn looks like", "كيف يبدو دور على المجمّع"),
      items: [
        T("The same Claude Code program runs, pointed at 127.0.0.1:20128 with the pool's own key.", "يعمل برنامج Claude Code نفسه موجّهاً إلى 127.0.0.1:20128 بمفتاح المجمّع."),
        T("Opus and sonnet names are mapped to code, haiku and subagents to fast, so an agent that asks for opus is not refused.", "أسماء opus وsonnet توجَّه إلى code، وhaiku والوكلاء الفرعيون إلى fast، فلا يُرفض وكيل يطلب opus."),
        T("Auto permission needs Claude to judge each step, so on a free route you are asked about edits instead.", "الإذن التلقائي يحتاج Claude ليحكم على كل خطوة، لذا تُسأل على المسار المجاني عن التعديلات بدلاً من ذلك."),
        T("Kun's own agent loop asks the code class and assumes a 128K window.", "حلقة وكيل Kun تطلب فئة code وتفترض نافذة 128 ألفاً."),
      ],
    },
    {
      head: T("What never touches the pool", "ما لا يلمس المجمّع أبداً"),
      track: [
        R("Private work, on any route", "العمل الخاص على أي مسار", "chat/class.rs run_class", "works"),
        R("The grey next message: one small Claude turn, skipped on a free route", "الرسالة الرمادية التالية: دور صغير من Claude، يُتخطى على المسار المجاني", "chat/suggest.rs allowed", "works"),
        R("Cleaning a dictation: skipped on a free route", "تنظيف الإملاء: يُتخطى على المسار المجاني", "chat/clean.rs clean_allowed", "works"),
        R("Refining your text for a private department on a free route: refused", "تنقيح نصك لقسم خاص على مسار مجاني: مرفوض", "chat/refine.rs refine_prompt", "works"),
      ],
    },
    {
      head: T("The order of the free routes", "ترتيب المسارات المجانية"),
      track: [
        R("OmniRoute, then NVIDIA, then OpenRouter", "OmniRoute ثم NVIDIA ثم OpenRouter", "model/config.rs FALLBACK_ORDER", "works"),
        R("The pool moves to last when the ledger or the probe says it cannot serve", "ينتقل المجمّع إلى الأخير حين يقول السجل أو الفحص إنه لا يستطيع الخدمة", "model/fallback.rs pool_usable", "works"),
        R("A session that fell back stays on its free route, until the app quits", "الجلسة التي انتقلت تبقى على مسارها المجاني حتى يُغلق التطبيق", "model/fallback.rs fallback_set", "works"),
      ],
    },
  ],
}
