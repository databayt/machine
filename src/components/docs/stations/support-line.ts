// docs/stations/support-line — the Support line: how one question from a school travels from a door to the ledger, station by station, plus
// the support MCP and the four parts of the department. Each station page opens with its long chart (support-chart.ts); every card of it opens
// a dialog (support-detail*.ts). Written from kun/content/docs/support.mdx and support-loop.mdx, kun/scripts/support and this repo's support/.
// A code reference is "<path under src/components> <name>" or an issue like kun#341 (kun's scripts and hogwarts are not in this repo).
import type { Page } from "../config.ts"
import { DIAGNOSE_CHART, DOORS_CHART, DRAFT_CHART, INBOX_CHART, KNOWLEDGE_CHART, LEDGER_CHART, SEND_CHART, TRIAGE_CHART } from "./support-chart.ts"
import { MCP_CHART, SUBS_CHART } from "./support-chart-more.ts"
import {
  DIAGNOSE_DETAIL, DOORS_DETAIL, DRAFT_DETAIL, INBOX_DETAIL, KNOWLEDGE_DETAIL, LEDGER_DETAIL, MCP_DETAIL, SEND_DETAIL, SUBS_DETAIL, TRIAGE_DETAIL,
} from "./support-detail.ts"
import { C, R, T } from "./helpers.ts"

const L = "support-line"

export const SUPPORT_LINE: Page[] = [
  {
    id: L,
    title: T("Support line", "خط الدعم"),
    lead: T(
      "A school asks for help through one of three doors. The line turns the question into a case, finds the answer or the cause, drafts a reply, holds it for your yes, and writes down what it learned.",
      "تطلب المدرسة المساعدة من أحد ثلاثة أبواب. يحوّل الخط السؤال إلى حالة، ويجد الجواب أو السبب، ويصيغ رداً، ويحجزه لموافقتك، ويدوّن ما تعلّمه.",
    ),
    blocks: [
      {
        head: T("The eight stations, and what sits beside them", "المحطات الثماني، وما يجاورها"),
        cards: [
          C(`${L}-doors`, "MessagesSquare", "Where a question comes in.", "من هنا يدخل السؤال."),
          C(`${L}-inbox`, "Inbox", "A Mac pulls it every 5 minutes.", "حاسوب يسحبه كل 5 دقائق."),
          C(`${L}-triage`, "Split", "A guide, a change, or both.", "دليل أو تعديل أو كلاهما."),
          C(`${L}-diagnose`, "Stethoscope", "Find the cause on production.", "اعرف السبب على الإنتاج."),
          C(`${L}-draft`, "PenLine", "Write the reply, masked.", "اكتب الرد، مقنَّعاً."),
          C(`${L}-send`, "Send", "A person taps Send.", "شخص يضغط إرسال."),
          C(`${L}-knowledge`, "BookOpen", "A solved case becomes an answer.", "الحالة المحلولة تصير جواباً."),
          C(`${L}-ledger`, "ScrollText", "Write it down and measure it.", "دوّنه وقِسه."),
          C(`${L}-mcp`, "Plug", "One server that every bot asks.", "خادم واحد يسأله كل روبوت."),
          C(`${L}-subs`, "ListTree", "The four parts of Support in the app.", "الأجزاء الأربعة للدعم في التطبيق."),
        ],
      },
      {
        head: T("Always true here", "ما يسري هنا دائماً"),
        items: [
          T("Nothing reaches a person without a yes. A draft only waits.", "لا يصل شيء إلى شخص دون موافقة. والمسودة تنتظر فقط."),
          T("Only the reply group of the school may receive a message. The parents' group is read-only.", "مجموعة الردود في المدرسة وحدها قد تتلقى رسالة. ومجموعة أولياء الأمور للقراءة فقط."),
          T("Names, numbers and PINs are masked before any model sees the text, and never enter the repo.", "تُقنَّع الأسماء والأرقام وPIN قبل أن يرى أي نموذج النص، ولا تدخل المستودع."),
          T("Production is read-only. A write needs your yes and a backup first.", "الإنتاج للقراءة فقط. والكتابة تحتاج موافقتك ونسخة احتياطية قبلها."),
        ],
      },
      {
        head: T("The issues behind it", "القضايا خلفه"),
        items: [
          T("kun#341 is the epic. kun#342 is the department pack and kun#343 the support MCP.", "kun#341 هي الملحمة. وkun#342 حزمة القسم وkun#343 الـMCP."),
          T("machine#137 is this app's part, and hogwarts#600 is the chatbot's.", "machine#137 جزء هذا التطبيق، وhogwarts#600 جزء المساعد."),
          T("Earlier: kun#277 the support line, kun#284 the local MCP, kun#294 to #297 and machine#88 for Support in the app.", "سابقاً: kun#277 خط الدعم، وkun#284 الـMCP المحلي، وkun#294 إلى #297 وmachine#88 للدعم في التطبيق."),
        ],
      },
    ],
  },
  {
    id: `${L}-doors`,
    parent: L,
    title: T("Doors", "الأبواب"),
    lead: T("Three doors and a help center, and one reader on the Mac for WhatsApp. Click a card to see why it is done this way and when it fails.", "ثلاثة أبواب ومركز مساعدة، وقارئ واحد على الحاسوب لواتساب. اضغط بطاقة لترى لماذا تُنجز هكذا ومتى تفشل."),
    blocks: [
      { head: T("From a question to an item", "من السؤال إلى العنصر"), phases: DOORS_CHART, details: DOORS_DETAIL },
      {
        head: T("Not working yet", "ما لا يعمل بعد"),
        track: [R("WhatsApp is not read until Full Disk Access is granted (broken since 12-01)", "لا تُقرأ رسائل واتساب حتى يُمنح الوصول الكامل للقرص (معطل منذ 12-01)", "support/reader_status.rs status_of", "gap")],
      },
    ],
  },
  {
    id: `${L}-inbox`,
    parent: L,
    title: T("Inbox", "صندوق الوارد"),
    lead: T("A job on the Mac pulls every new item, masks it, reads the voice and the pictures, and opens a case.", "مهمة على الحاسوب تسحب كل عنصر جديد، وتقنّعه، وتقرأ الصوت والصور، وتفتح حالة."),
    blocks: [
      { head: T("From the inbox to a case", "من الصندوق إلى الحالة"), phases: INBOX_CHART, details: INBOX_DETAIL },
      {
        head: T("Good to know", "من المفيد أن تعرف"),
        items: [
          T("The job is support:ingest, and it runs every 5 minutes.", "المهمة هي support:ingest، وتعمل كل 5 دقائق."),
          T("A dry run writes to a private outbox instead of GitHub, until the trial switch is on.", "التشغيل التجريبي يكتب في صندوق خاص بدل GitHub، حتى يُفعَّل مفتاح التجربة."),
        ],
      },
    ],
  },
  {
    id: `${L}-triage`,
    parent: L,
    title: T("Triage", "الفرز"),
    lead: T("Keywords and the knowledge base look first. Only what they cannot settle goes to a small model, which says guide, change or both.", "تنظر الكلمات وقاعدة المعرفة أولاً. وما لا تحسمه يذهب إلى نموذج صغير يقول دليل أو تعديل أو كلاهما."),
    blocks: [{ head: T("From a case to a verdict", "من الحالة إلى الحكم"), phases: TRIAGE_CHART, details: TRIAGE_DETAIL }],
  },
  {
    id: `${L}-diagnose`,
    parent: L,
    title: T("Diagnose", "التشخيص"),
    lead: T("A change case is checked on production, read-only, with a playbook. A fix passes a dry run and your yes before anything is written.", "تُفحص حالة التعديل على الإنتاج للقراءة فقط بدليل عمل. ويمر الإصلاح بتشغيل تجريبي وموافقتك قبل أن يُكتب شيء."),
    blocks: [{ head: T("From a cause to a gated fix", "من السبب إلى إصلاح له بوابة"), phases: DIAGNOSE_CHART, details: DIAGNOSE_DETAIL }],
  },
  {
    id: `${L}-draft`,
    parent: L,
    title: T("Draft", "المسودة"),
    lead: T("An open model writes a short, calm reply from a live entry, on masked text. The draft waits for you.", "يكتب نموذج مفتوح رداً قصيراً وهادئاً من مدخل حي، على نص مقنّع. وتنتظر المسودة موافقتك."),
    blocks: [{ head: T("From an answer to a held draft", "من الجواب إلى مسودة محجوزة"), phases: DRAFT_CHART, details: DRAFT_DETAIL }],
  },
  {
    id: `${L}-send`,
    parent: L,
    title: T("Send gate", "بوابة الإرسال"),
    lead: T("The one step that cannot be undone. A person taps Send, and the Mac pastes into WhatsApp Desktop only when it is safe.", "الخطوة الوحيدة التي لا رجعة فيها. يضغط شخص إرسال، فيلصق الحاسوب في WhatsApp Desktop حين يكون آمناً فقط."),
    blocks: [
      { head: T("From a draft to a sent reply", "من المسودة إلى رد مُرسَل"), phases: SEND_CHART, details: SEND_DETAIL },
      {
        head: T("Not working yet", "ما لا يعمل بعد"),
        track: [R("Answer without a person: built, off until the bench passes and the owner turns it on", "الرد دون شخص: مبني ومتوقف حتى ينجح المقياس ويشغّله المالك", "kun#341", "planned")],
      },
    ],
  },
  {
    id: `${L}-knowledge`,
    parent: L,
    title: T("Knowledge", "المعرفة"),
    lead: T("Every solved case becomes an answer, a guide, and sometimes a clip. What is still missing shows up as a gap.", "كل حالة محلولة تصير جواباً ودليلاً، وأحياناً مقطعاً. وما ينقص بعد يظهر فجوة."),
    blocks: [{ head: T("From a solved case to an answer", "من حالة محلولة إلى جواب"), phases: KNOWLEDGE_CHART, details: KNOWLEDGE_DETAIL }],
  },
  {
    id: `${L}-ledger`,
    parent: L,
    title: T("Ledger", "السجل"),
    lead: T("Every send and every close is written down, then measured. The scorecard decides when support may run itself.", "كل إرسال وكل إغلاق يُدوَّن ثم يُقاس. وتقرر بطاقة الأداء متى يعمل الدعم وحده."),
    blocks: [{ head: T("From a send to a score", "من الإرسال إلى الدرجة"), phases: LEDGER_CHART, details: LEDGER_DETAIL }],
  },
  {
    id: `${L}-mcp`,
    parent: L,
    title: T("Support MCP", "MCP الدعم"),
    lead: T("One remote server that every bot asks for the knowledge, with private cases behind a token. A second one on the Mac keeps the code and the full cases.", "خادم بعيد واحد يسأله كل روبوت عن المعرفة، والحالات الخاصة خلف رمز. وخادم ثانٍ على الحاسوب يحتفظ بالشيفرة والحالات كاملة."),
    blocks: [
      { head: T("Who asks, what it offers, who sees what", "من يسأل وماذا يقدم ومن يرى ماذا"), phases: MCP_CHART, details: MCP_DETAIL },
      {
        head: T("Not working yet", "ما لا يعمل بعد"),
        track: [R("The hogwarts chatbot cannot ask Kun yet (the ask_kun tool)", "مساعد hogwarts لا يستطيع سؤال كُن بعد (أداة ask_kun)", "hogwarts#600", "planned")],
      },
    ],
  },
  {
    id: `${L}-subs`,
    parent: L,
    title: T("Parts of Support", "أجزاء الدعم"),
    lead: T("Support in the app has four parts. Each one has its tabs, and each tab is a card here with its reason.", "للدعم في التطبيق أربعة أجزاء. لكل منها تبويباته، وكل تبويب بطاقة هنا مع سببه."),
    blocks: [
      { head: T("The four parts and their tabs", "الأجزاء الأربعة وتبويباتها"), phases: SUBS_CHART, details: SUBS_DETAIL },
      {
        head: T("Quick questions", "أسئلة سريعة"),
        items: [
          T("Read the school groups: new cases in a numbered table.", "اقرأ مجموعات المدرسة: الحالات الجديدة في جدول مرقّم."),
          T("Draft replies: short replies held at the send gate.", "صغ الردود: ردود قصيرة محجوزة عند بوابة الإرسال."),
          T("Run the support loop: one full pass for one school.", "شغّل حلقة الدعم: دورة كاملة لمدرسة واحدة."),
        ],
      },
      {
        head: T("The + menu", "قائمة +"),
        items: [
          T("Attach: a WhatsApp chat, an image, a document or a link.", "أرفق: محادثة واتساب أو صورة أو مستند أو رابط."),
          T("Actions: read the groups, draft the replies.", "إجراءات: اقرأ المجموعات، وصغ الردود."),
          T("Sources: Desk, Knowledge, Incidents and Success open that part with its tabs.", "المصادر: المكتب والمعرفة والحوادث والنجاح تفتح ذلك الجزء بتبويباته."),
        ],
      },
    ],
  },
]
