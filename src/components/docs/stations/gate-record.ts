// docs/gate-record — the record child of the gate station.
import type { Page } from "../config.ts"
import { B, S, T } from "./helpers.ts"

export const GATE_RECORD: Page[] = [
  {
    id: "order-gate-record",
    parent: "order-gate",
    title: T("Run and record", "التشغيل وسجله"),
    heading: T("The run and its record", "التشغيل وسجله"),
    lead: T(
      "Before the run starts, the gate's result is written as one ledger line. After the run, a finish marker and a background upload complete it.",
      "قبل أن يبدأ التشغيل تُكتب نتيجة البوابة سطراً واحداً في السجل. وبعد التشغيل يكمله علامة الانتهاء ورفع في الخلفية.",
    ),
    blocks: [
      {
        head: T("From the line to the hub", "من السطر إلى المركز"),
        flow: [
          S("start", "The gate has built the prompt", "بنت البوابة الطلب", "gate/prepare.ts runPrepare"),
          S("step", "Record: the time and a fingerprint are stamped and one line is added to the ledger", "التسجيل: يُختم الوقت وبصمة ويُلحق سطر واحد بالسجل", "gate/store.rs complete"),
          S("step", "The data class of the run is read from kun's files", "تُقرأ فئة بيانات التشغيل من ملفات كُن", "chat/class.rs run_class"),
          S("ask", "Is the work private?", "هل العمل خاص؟", "chat/class.rs private_allowed", undefined, [
            B("yes", "نعم", [S("end", "Only Claude with your own sign-in may run it. If Claude is unavailable it waits, and it never falls back", "لا يشغّله إلا Claude بتسجيل دخولك. وإن لم يتوفر Claude ينتظر ولا يرجع إلى غيره")]),
            B("no", "لا", [
              S("ask", "Is Claude unavailable?", "هل Claude غير متاح؟", "chat/run.rs should_fall_back", undefined, [
                B("no", "لا", [S("step", "The run goes on as chosen", "يمضي التشغيل كما اختير")]),
                B("yes", "نعم", [S("step", "Settings, Fallback decides", "تقرر الإعدادات، الرجوع", "chat/notice.rs fallback_stop")]),
              ]),
            ]),
          ]),
          S("step", "Finish: the result and the run time are added to the line", "الانتهاء: تُضاف النتيجة ووقت التشغيل إلى السطر", "gate/actions.ts gateFinish"),
          S("end", "A loop uploads unsynced lines to kun's hub, redacted", "ترفع حلقة الأسطر غير المرفوعة إلى مركز كُن بعد حجب الأسرار", "gate/sync.rs run"),
        ],
      },
      {
        head: T("Private work", "العمل الخاص"),
        items: [
          T("Business, sales, support and tech are private. Marketing and video are own. Image and rnd read as own.", "الأعمال والمبيعات والدعم والتقنية خاصة. والتسويق والفيديو ملك. والصور والبحث تُقرأ ملكاً."),
          T("Private work runs only on Claude with your own sign-in, never on a web seat.", "يجري العمل الخاص على Claude بتسجيل دخولك فقط، ولا يجري على مقعد ويب."),
          T("It never falls back: if Claude is unavailable it waits.", "ولا يرجع إلى غيره: إن لم يتوفر Claude ينتظر."),
          T("For other work, Settings, Fallback decides: Off, Ask, or Automatic, which tries the ladder once, never in a loop.", "للعمل الآخر تقرر الإعدادات، الرجوع: إيقاف أو سؤال أو تلقائي، وهو يجرّب السلّم مرة واحدة دون تكرار."),
          T("Settings, Model can pin opus or sonnet. Fable is never used.", "يمكن للإعدادات، النموذج تثبيت opus أو sonnet. ولا يُستخدم Fable أبداً."),
        ],
      },
      {
        head: T("The ledger line", "سطر السجل"),
        items: [
          T("One line per message: your words, the prompt, the department, route, skills, repo and result.", "سطر لكل رسالة: كلماتك والطلب والقسم والمسار والمهارات والمستودع والنتيجة."),
          T("The ledger file stays on this computer and keeps your original text.", "ملف السجل يبقى على هذا الحاسوب ويحفظ نصك الأصلي."),
          T("A prompt holds 1 to 20,000 bytes. The enhanced prompt is cut at 40,000.", "الطلب من بايت إلى 20,000 بايت. ويُقتطع الطلب المحسَّن عند 40,000."),
          T("The run's trace stays on this computer, up to 32 KB, and is never uploaded.", "يبقى أثر التشغيل على هذا الحاسوب، حتى 32 كيلوبايت، ولا يُرفع أبداً."),
          T("A prompt with no department is filed as unrouted.", "الطلب بلا قسم يُصنَّف unrouted."),
        ],
      },
      {
        head: T("Upload and redaction", "الرفع والحجب"),
        items: [
          T("Every minute a loop uploads new lines to kun's hub. Nothing uploads without a machine login.", "كل دقيقة ترفع حلقة الأسطر الجديدة إلى مركز كُن. ولا يُرفع شيء دون تسجيل دخول الجهاز."),
          T("Secrets become [redacted] first: keys, passwords and tokens. Emails and phone numbers are not touched.", "تتحول الأسرار إلى [redacted] أولاً: المفاتيح وكلمات المرور والرموز. أما البريد والهواتف فلا تُمسّ."),
          T("Only the uploaded copy is redacted. The local file keeps your words.", "النسخة المرفوعة وحدها تُحجب. ويحفظ الملف المحلي كلماتك."),
          T("The hub's answer is final, and a rejected prompt is never retried.", "جواب المركز نهائي، ولا يُعاد الطلب المرفوض أبداً."),
        ],
      },
    ],
  },
]
