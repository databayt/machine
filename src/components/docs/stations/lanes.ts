// docs/stations/lanes — how a chat request is sorted by what you want, and what each lane then runs with (databayt/machine#229).
// Marked `planned` until built; change a step in the app: change it here.
import type { Page } from "../config.ts"
import { C, R, T } from "./helpers.ts"
import { LANES, LAYERS } from "./lanes-table.ts"

/** A day in the company, hour by hour: what gets asked, and the lane it lands on. */
const DAY = [
  T("Morning: “What broke overnight?” Ask. A report with a screenshot: Fix. “Why did it fail?” Explain. “What comes first?” Plan.", "الصباح: «ما الذي تعطل؟» سؤال. وبلاغ بلقطة شاشة إصلاح. و«لماذا فشل؟» شرح. و«بمَ نبدأ؟» تخطيط."),
  T("Sales: “Who has not replied?” Ask. “Find schools in Kampala” Research. “Quote this school” Plan. “Write the follow-up” Write.", "المبيعات: «من لم يرد؟» سؤال. و«ابحث عن مدارس» بحث. و«سعّر هذه المدرسة» تخطيط. و«اكتب المتابعة» كتابة."),
  T("Product: “What if parents paid on WhatsApp?” Brainstorm. “Add the attendance page” Build. “Does the Arabic look right?” Check.", "المنتج: «ماذا لو دفعوا من واتساب؟» عصف ذهني. و«أضف صفحة الحضور» بناء. و«هل العربية سليمة؟» مراجعة."),
  T("Marketing: “Ideas for the school year” Brainstorm. “Draft the post” Write. “Make the launch picture” Make.", "التسويق: «أفكار لبداية العام» عصف ذهني. و«اكتب المنشور» كتابة. و«اصنع صورة الإطلاق» إنتاج."),
  T("Evening: “Ship it” Operate. “Did it go live?” Ask. “Thanks” small talk.", "المساء: «انشرها» تشغيل. و«هل ظهرت على الموقع؟» سؤال. و«شكراً» حديث عابر."),
  T("A “yes” or “go on” is not a new request: it stays on the chat's lane.", "«نعم» أو «تابع» ليست طلباً جديداً: تبقى في مسار المحادثة."),
]

export const LANES_PAGES: Page[] = [
  {
    id: "order-gate-lanes",
    parent: "order-gate",
    title: T("Lanes", "المسارات"),
    lead: T(
      "One box takes very different requests. The chat works out what you want from your choices and your words, then arranges the model, tools and steps for it. The last column says what is built and what is still planned.",
      "مربع واحد يستقبل طلبات شديدة الاختلاف. تعرف المحادثة ما تريد من اختياراتك وكلماتك، ثم ترتّب له النموذج والأدوات والخطوات. ويبيّن آخر عمود ما بُني وما زال مخططاً.",
    ),
    blocks: [
      { head: T("The network", "الشبكة"), network: "lanes" },
      { head: T("The whole road", "الطريق كله"), cards: [C("order-doors-chat", "Workflow", "The chat network: every layer a message passes, with its models and effort", "شبكة المحادثة: كل طبقة تمر بها الرسالة، مع نماذجها وجهدها")] },
      { head: T("Six layers", "ست طبقات"), items: LAYERS.map((l) => T(`${l.label.en}. ${l.reads.en}`, `${l.label.ar}. ${l.reads.ar}`)) },
      { head: T("A day in the company", "يوم في الشركة"), items: DAY },
      {
        head: T("The lanes", "المسارات"),
        picker: LANES.map((l) => ({
          id: l.id,
          title: l.label,
          lead: l.says,
          blocks: [{ head: T("What it runs with", "بم يعمل"), items: [l.runs, l.flow] }],
        })),
      },
      {
        head: T("Rules", "القواعد"),
        items: [
          T("A lane fills only what is open. Your pick, the pinned model, a locked profile and the gate's formula come first.", "المسار يملأ ما بقي مفتوحاً فقط. واختيارك والنموذج المثبّت والملف المقفل وصيغة البوابة تأتي أولاً."),
          T("A lane never gives permission. Private work stays on your own Claude on every lane.", "المسار لا يمنح إذناً. والعمل الخاص يبقى على Claude الخاص بك في كل مسار."),
          T("The lane is set on the first message and shown where you can change it. A later message may offer another; it never switches by itself.", "يُحدَّد المسار من الرسالة الأولى ويظهر حيث تستطيع تغييره. وقد تقترح رسالة لاحقة غيره، لكنه لا يتبدل وحده."),
        ],
      },
      {
        head: T("Where it stands", "أين وصلنا"),
        track: [
          R("Kinds of request are read from words, only to add what a result must show", "تُقرأ أنواع الطلب من الكلمات، لإضافة ما يجب أن تُظهره النتيجة فقط", "intent/categories.rs sane_categories", "works"),
          R("A small reader places a first message the gate left open", "قارئ صغير يوجّه الرسالة الأولى التي تركتها البوابة مفتوحة", "front/stage.rs apply", "works"),
          R("One table of lanes, read from your words on this computer", "جدول واحد للمسارات، يُقرأ من كلماتك على هذا الجهاز", "gate/lanes.rs classify", "works"),
          R("A model names the lane when the words do not settle it", "نموذج يسمّي المسار حين لا تحسم الكلمات", "gate/prepare.rs named_lane", "works"),
          R("The app sorts a request into a lane, shows it and runs it that way", "يضع التطبيق الطلب في مسار ويعرضه ويشغّله على أساسه", "gate/prepare.rs run", "works"),
          R("Each lane's model and effort can be set, in Settings and on the network", "يمكن ضبط نموذج كل مسار وجهده من الإعدادات ومن الشبكة", "model/lane-models.tsx LaneModels", "works"),
          R("Free and Long are stops of shift+tab, and the line beside the selects names them", "المجاني والطويل من محطات shift+tab، ويسمّيهما السطر بجانب القائمتين", "chat/mode-line.tsx ModeLine", "works"),
        ],
      },
    ],
  },
]
