// docs/stations/fallbacks — where a run goes when it cannot go where it was sent, and the way out of every stop (databayt/machine#233).
// Marked `planned` or `gap` until built; change a path in the app: change it here.
import type { Page } from "../config.ts"
import { B, C, R, S, T } from "./helpers.ts"

/** The run's paths, from "about to start" to an answer or a stop. */
const CHART = [
  S("start", "A run is about to start", "على وشك أن يبدأ تشغيل"),
  S("ask", "Is it private work (client data)?", "هل هو عمل خاص (بيانات عملاء)؟", "chat/class.rs run_class", undefined, [
    B("private", "خاص", [
      S("ask", "Is your own Claude the chosen route?", "هل Claude الخاص بك هو المسار المختار؟", "chat/class.rs private_allowed", undefined, [
        B("yes", "نعم", [
          S("ask", "Is your own Claude ready?", "هل Claude الخاص بك جاهز؟", "driver/unavailable.rs classify_unavailable", undefined, [
            B("ready", "جاهز", [S("end", "It runs on your own Claude", "يعمل على Claude الخاص بك")]),
            B("not ready", "غير جاهز", [
              S("step", "It waits for Claude and never moves to a free model", "ينتظر Claude ولا ينتقل إلى نموذج مجاني", "chat/notice.rs private_waits", "works"),
              S("step", "A usage limit resumes by itself when it lifts", "حد الاستخدام يستأنف وحده حين يرتفع", "chat/limit-store.ts schedule", "works"),
              S("fail", "Sign-in and plan problems end on a line, with no button", "مشاكل الدخول والاشتراك تنتهي بسطر بلا زر", "chat/notice.rs private_waits", "gap"),
            ]),
          ]),
        ]),
        B("no", "لا", [
          S("step", "Refused before anything leaves the computer", "يُرفض قبل أن يغادر شيء الحاسوب", "chat/notice.rs private_refusal", "works"),
          S("fail", "It ends on one line; the way out is by hand in Settings", "ينتهي بسطر واحد، والمخرج يدوي من الإعدادات", "chat/notice.rs private_refusal", "gap"),
        ]),
      ]),
    ]),
    B("not private", "غير خاص", [
      S("ask", "Is Claude ready?", "هل Claude جاهز؟", "driver/unavailable.rs classify_unavailable", undefined, [
        B("ready", "جاهز", [S("end", "It runs on Claude", "يعمل على Claude")]),
        B("not ready", "غير جاهز", [
          S("ask", "What does Fallback say in Settings?", "ماذا يقول إعداد البديل في الإعدادات؟", "chat/notice.rs fallback_stop", undefined, [
            B("Auto", "تلقائي", [
              S("step", "One attempt each: free routes, other agents, a free opencode model, signed-in chat sites", "محاولة لكل خيار: المسارات المجانية ثم الوكلاء الآخرون ثم نموذج opencode المجاني ثم مواقع الدردشة", "chat/fallback.rs climb", "works"),
              S("end", "A Note line says where it ran", "سطر ملاحظة يقول أين عمل", "chat/notice.rs fallback_notice", "works"),
            ]),
            B("Ask", "اسأل", [
              S("step", "It stops and names the free route that is ready", "يتوقف ويسمّي المسار المجاني الجاهز", "chat/notice.rs fallback_stop", "works"),
              S("fail", "The route is named but cannot be run from the line", "المسار مسمّى ولا يمكن تشغيله من السطر", "chat/notice.rs fallback_stop", "gap"),
            ]),
            B("Off", "مغلق", [S("fail", "The plain error", "الخطأ العادي", "chat/notice.rs fallback_stop", "works")]),
          ]),
        ]),
      ]),
    ]),
  ]),
]

const stop = (id: string, title: [string, string], lead: [string, string], see: [string, string][], today: [string, string][], want: [string, string][]) => ({
  id,
  title: T(...title),
  lead: T(...lead),
  blocks: [
    { head: T("What you see", "ما تراه"), items: see.map((x) => T(...x)) },
    { head: T("The way out today", "المخرج اليوم"), items: today.map((x) => T(...x)) },
    { head: T("The way out we want", "المخرج الذي نريده"), items: want.map((x) => T(...x)) },
  ],
})

const STOPS = [
  stop(
    "private-off-claude",
    ["Private work, not on Claude", "عمل خاص، لا على Claude"],
    ["Tech, Business, Sales and Support are private, and so is any chat that cites client data. Their chats run only on your own Claude.", "التقنية والأعمال والمبيعات والدعم أقسام خاصة، وكذلك أي محادثة تذكر بيانات عملاء. ولا تعمل إلا على Claude الخاص بك."],
    [
      ["“This is private work (client data), so it runs only on Claude with your own sign-in.” Nothing was started.", "«هذا عمل خاص (بيانات العملاء)، لذلك يعمل فقط على Claude بتسجيل دخولك الشخصي.» ولم يبدأ شيء."],
      ["It appears when the route in Settings is a free one, or a chat site or another agent is picked.", "يظهر حين يكون المسار في الإعدادات مجانياً، أو حين يُختار موقع دردشة أو وكيل آخر."],
    ],
    [
      ["Choose Claude in Settings → Model, or use one of the department's research actions.", "اختر Claude من الإعدادات ← النموذج، أو استخدم أحد إجراءات البحث في القسم."],
      ["Retry sends the same message to the same route, so it gives the same line.", "إعادة المحاولة ترسل الرسالة نفسها إلى المسار نفسه، فيعود السطر نفسه."],
    ],
    [
      ["The line carries buttons: Run this chat on Claude, Open a research action, Open Settings.", "يحمل السطر أزراراً: شغّل هذه المحادثة على Claude، افتح إجراء بحث، افتح الإعدادات."],
      ["The box warns before you send, not after. Retry offers a path, never the same refusal.", "ينبّهك المربع قبل الإرسال لا بعده. وتعرض إعادة المحاولة مخرجاً، لا الرفض نفسه."],
    ],
  ),
  stop(
    "private-claude-down",
    ["Private work, Claude cannot start", "عمل خاص، تعذّر تشغيل Claude"],
    ["Your own Claude is signed out, at its usage limit, without a plan, or restricted. Private work waits; it never moves to a free model.", "Claude الخاص بك خارج الحساب أو بلغ حد استخدامه أو بلا اشتراك أو مقيّد. والعمل الخاص ينتظر ولا ينتقل إلى نموذج مجاني."],
    [
      ["“Claude isn't available (reason). This is private work, so it waits for Claude instead of moving to a free model.”", "«Claude غير متاح (السبب). هذا عمل خاص، لذلك ينتظر Claude ولا ينتقل إلى نموذج مجاني.»"],
    ],
    [
      ["A usage limit: the chat sends “continue” by itself when the limit lifts, even after a restart.", "حد الاستخدام: ترسل المحادثة «تابع» وحدها حين يرتفع الحد، حتى بعد إعادة التشغيل."],
      ["Signed out or no plan: fix it outside the chat, then Retry.", "خارج الحساب أو بلا اشتراك: أصلحه خارج المحادثة ثم أعد المحاولة."],
    ],
    [
      ["A Sign in button for a signed-out Claude, and the time of the reset on a limit.", "زر تسجيل الدخول لـ Claude الخارج من الحساب، ووقت إعادة التعيين عند بلوغ الحد."],
      ["Waiting chats are listed, so none is forgotten.", "تُسرد المحادثات المنتظرة فلا تُنسى واحدة منها."],
    ],
  ),
  stop(
    "claude-down",
    ["Claude cannot start, work is not private", "تعذّر تشغيل Claude، والعمل غير خاص"],
    ["Fallback in Settings decides: Auto, Ask or Off. The ladder is the same one heal and install climb.", "يحسم إعداد البديل في الإعدادات: تلقائي أو اسأل أو مغلق. والسلّم هو نفسه الذي يصعده الإصلاح والتثبيت."],
    [
      ["Auto: a Note line, “Claude isn't available (reason). This run uses a free route. A free provider can read what it sends.”", "تلقائي: سطر ملاحظة، «Claude غير متاح (السبب). يستخدم هذا التشغيل مساراً مجانياً. والمزوّد المجاني يستطيع قراءة ما يُرسل إليه.»"],
      ["Ask: it stops and names the route that is ready. Off: the plain error.", "اسأل: يتوقف ويسمّي المسار الجاهز. مغلق: الخطأ العادي."],
    ],
    [
      ["Auto tries each rung once: free routes, other signed-in agents, opencode's free model, then chat sites.", "التلقائي يجرّب كل درجة مرة: المسارات المجانية ثم الوكلاء المسجلون ثم نموذج opencode المجاني ثم مواقع الدردشة."],
      ["A chat that fell back stays on that route while it is ready. With Ask, you switch by hand in Settings.", "المحادثة التي انتقلت تبقى على ذلك المسار ما دام جاهزاً. ومع «اسأل» تبدّل يدوياً من الإعدادات."],
    ],
    [
      ["With Ask, the named route is a button that runs this message there once.", "مع «اسأل» يصبح المسار المسمّى زراً يشغّل هذه الرسالة هناك مرة واحدة."],
    ],
  ),
  stop(
    "no-route",
    ["Nothing is ready", "لا شيء جاهز"],
    ["Claude cannot start and no free route, agent or chat site is installed and signed in.", "تعذّر تشغيل Claude ولا يوجد مسار مجاني أو وكيل أو موقع دردشة مثبّت ومسجّل."],
    [
      ["“Claude isn't available (reason) and no free route is ready. Open Settings → Model to set one up.”", "«Claude غير متاح (السبب) ولا يوجد مسار مجاني جاهز. افتح الإعدادات ← النموذج لإعداده.»"],
    ],
    [
      ["Set a route up in Settings → Model, then Retry. Or wait for Claude.", "أعدّ مساراً من الإعدادات ← النموذج ثم أعد المحاولة. أو انتظر Claude."],
    ],
    [
      ["The line offers Set up a free route, which opens that exact panel, and Wait for Claude.", "يعرض السطر: أعدّ مساراً مجانياً، ويفتح اللوحة نفسها، وانتظر Claude."],
    ],
  ),
  stop(
    "agent-fails",
    ["An agent you picked fails", "وكيل اخترته يفشل"],
    ["Codex, opencode, Antigravity, Hermes and the free lane are held: one that ends before answering falls to the next rung when Fallback is Auto.", "كودكس وopencode وAntigravity وHermes والمسار المجاني تُراقَب: ومن ينتهي قبل أن يجيب ينتقل إلى الدرجة التالية حين يكون البديل تلقائياً."],
    [
      ["A Note line says which rung took over and why the last one was left.", "يقول سطر ملاحظة أي درجة تولّت ولماذا تُركت السابقة."],
    ],
    [
      ["A chat site or Kun's own agent is your own pick: a failure ends the turn and never moves the work.", "موقع الدردشة ووكيل كُن الخاص من اختيارك: الفشل ينهي الدور ولا ينقل العمل."],
      ["Private work never moves.", "العمل الخاص لا ينتقل أبداً."],
    ],
    [
      ["After a failure that ends the turn, the line offers Try on Claude.", "بعد فشل ينهي الدور يعرض السطر: جرّب على Claude."],
    ],
  ),
  stop(
    "readers-fail",
    ["The gate or a reader fails", "تفشل البوابة أو قارئ"],
    ["Reading is help, never a gate. Whatever fails, your own words go on as typed.", "القراءة عون لا بوابة. ومهما فشل، تمضي كلماتك كما كتبتها."],
    [
      ["Nothing is shown: the trace under the reply names what was used and why not.", "لا يظهر شيء: ويذكر أثر الرد تحت الرسالة ما استُخدم ولماذا لم يُستخدم غيره."],
    ],
    [
      ["The first reader is Haiku, the 2B on this computer, or both, as Settings says. A step that fails passes the message on.", "القارئ الأول هو Haiku أو النموذج الصغير على هذا الجهاز أو كلاهما، بحسب الإعدادات. والخطوة التي تفشل تمرّر الرسالة."],
      ["A lane reading that fails gives no lane, and does not switch Haiku off for the decision.", "قراءة مسار تفشل لا تعطي مساراً، ولا توقف Haiku عن القرار."],
    ],
    [
      ["Nothing to add: this stop already has a path.", "لا شيء يُضاف: لهذه المحطة مخرجها القائم."],
    ],
  ),
  stop(
    "lane-unsure",
    ["The lane is unsure", "المسار غير واضح"],
    ["Neither the words nor Haiku name a lane, or the gate matched a formula the words cannot place.", "لا الكلمات ولا Haiku تسمّي مساراً، أو طابقت البوابة صيغة لا تستطيع الكلمات وضعها."],
    [
      ["No chip is shown under the box, and the run is arranged as before lanes.", "لا تظهر شارة تحت المربع، ويُرتَّب التشغيل كما كان قبل المسارات."],
    ],
    [
      ["Nothing: the chip appears only when a lane was read, so an unsure message cannot be given one.", "لا شيء: تظهر الشارة فقط حين يُقرأ مسار، فلا تستطيع إعطاء رسالة غير واضحة مساراً."],
    ],
    [
      ["The chip is always there. Unsure reads “Lane” and opens the same list.", "الشارة موجودة دائماً. وحين يكون غير واضح تقول «المسار» وتفتح القائمة نفسها."],
    ],
  ),
]

export const FALLBACKS_PAGES: Page[] = [
  {
    id: "order-gate-fallbacks",
    parent: "order-gate",
    title: T("Fallbacks", "البدائل"),
    lead: T(
      "A run does not always go where it was sent. Every stop should say why and offer a way out. The last column says what is built.",
      "لا يذهب التشغيل دائماً إلى حيث أُرسل. وعلى كل محطة توقف أن تقول لماذا وتعرض مخرجاً. ويبيّن آخر عمود ما بُني.",
    ),
    blocks: [
      { head: T("The paths of a run", "مسارات التشغيل"), flow: CHART },
      { head: T("The stops", "محطات التوقف"), picker: STOPS },
      {
        head: T("Rules", "القواعد"),
        items: [
          T("A stop says what happened, why, and what to do next, in your language.", "المحطة تقول ما حدث ولماذا وما التالي، بلغتك."),
          T("A stop with a way out offers it as a button. It never ends on a line that Retry cannot change.", "المحطة التي لها مخرج تعرضه زراً. ولا تنتهي بسطر لا تغيّره إعادة المحاولة."),
          T("No way out moves private work off your own Claude. A button may move a chat to Claude, never away from it.", "لا مخرج ينقل العمل الخاص بعيداً عن Claude الخاص بك. وقد ينقل زر محادثة إلى Claude لا عنه."),
          T("A fallback runs once for a message and never loops. A Note line says where it went and that a free provider can read it.", "البديل يعمل مرة واحدة للرسالة ولا يتكرر. وسطر ملاحظة يقول أين ذهب وأن المزوّد المجاني يقرأه."),
          T("Your pick wins. A chat site or Kun's own agent you chose is never replaced by another.", "اختيارك هو الأول. وموقع الدردشة أو وكيل كُن الذي اخترته لا يستبدله غيره."),
          T("A failure in the gate, a reader or the lane never blocks a send.", "فشل البوابة أو قارئ أو المسار لا يمنع الإرسال."),
        ],
      },
      {
        head: T("The free routes", "المسارات المجانية"),
        cards: [C("token-pool", "Coins", "The token pool: what the free rungs give, and how the chat uses them", "مجمّع الرموز: ما تعطيه الدرجات المجانية وكيف تستخدمها المحادثة")],
      },
      {
        head: T("Where it stands", "أين وصلنا"),
        track: [
          R("Private work is refused before anything leaves the computer", "يُرفض العمل الخاص قبل أن يغادر شيء الحاسوب", "chat/notice.rs private_refusal", "works"),
          R("Private work waits for Claude and never moves to a free model", "ينتظر العمل الخاص Claude ولا ينتقل إلى نموذج مجاني", "chat/notice.rs private_waits", "works"),
          R("A usage limit resumes the chat by itself", "حد الاستخدام يستأنف المحادثة وحده", "chat/limit-store.ts schedule", "works"),
          R("The ladder tries each rung once and says where it ran", "السلّم يجرّب كل درجة مرة ويقول أين عمل", "chat/fallback.rs climb", "works"),
          R("Fallback Auto, Ask and Off are honoured", "يُحترم البديل: تلقائي واسأل ومغلق", "chat/notice.rs fallback_stop", "works"),
          R("No ready route says so and where to set one up", "غياب مسار جاهز يُقال ويُدلّ على مكان إعداده", "chat/notice.rs no_route_message", "works"),
          R("A failing gate sends your own words as typed", "فشل البوابة يرسل كلماتك كما كتبتها", "gate/prepare.rs run", "works"),
          R("Free is one stop of shift+tab, and a client record takes it away", "المجاني محطة واحدة من shift+tab، ويزيلها وجود سجل عميل", "chat/mode-line.tsx ModeLine", "works"),
          R("A refusal is words only, and Retry brings the same line back", "الرفض كلمات فقط، وإعادة المحاولة تعيد السطر نفسه", "chat/notice.rs private_refusal", "gap"),
          R("Ask names a free route but cannot run it", "«اسأل» يسمّي مساراً مجانياً ولا يستطيع تشغيله", "chat/notice.rs fallback_stop", "gap"),
          R("After a send, one line says the kind, model and agent, and the kind can be picked even when none was read", "بعد الإرسال يقول سطر واحد النوع والنموذج والوكيل، ويمكن اختيار النوع حتى إن لم يُقرأ", "chat/lane-chip.tsx LaneChip", "works"),
          R("Every stop offers its way out as a button", "كل محطة توقف تعرض مخرجها زراً", "machine#233", "planned"),
          R("The box warns before a send that cannot run on the chosen route", "ينبّه المربع قبل إرسال لا يمكن تشغيله على المسار المختار", "machine#233", "planned"),
        ],
      },
    ],
  },
]
