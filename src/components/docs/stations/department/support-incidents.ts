// docs/stations/department/support-incidents: the Support folder's incidents and success parts: their pages and ready requests.
// Written from kun/departments/support/pack.json and its formulas.
import type { Page } from "../../config.ts"
import { B, C, ready, S, T } from "../helpers.ts"

const ID = "order-department-support"

export const SUPPORT_INCIDENTS: Page[] = [
  {
    id: `${ID}-incidents`,
    parent: ID,
    title: T("Incidents", "الحوادث"),
    lead: T("Incidents handles what breaks in production and keeps deploys and domains healthy.", "الحوادث تعالج ما ينكسر في الإنتاج وتحافظ على سلامة النشر والنطاقات."),
    blocks: [
      {
        head: T("Ready requests", "طلبات جاهزة"),
        cards: [
          C(`${ID}-incidents-open`, "Siren", "Production is broken: start a response.", "الإنتاج معطل: ابدأ الاستجابة."),
          C(`${ID}-incidents-sweep`, "Activity", "Deploys, uptime and spend in one table.", "النشر والتوفر والتكلفة في جدول."),
          C(`${ID}-incidents-domain`, "Globe", "Domain expiry, DNS and mail health.", "انتهاء النطاقات وسلامة DNS والبريد."),
        ],
      },
      { head: T("How it works", "كيف يعمل"), cards: [C("support-line-subs", "ListTree", "The parts of Support and their tabs.", "أجزاء الدعم وتبويباتها.")] },
    ],
  },
  ready(ID + "-incidents", "open", T("Open an incident", "افتح حادثة"), T("For when production is broken. A rollback or a change to the live product waits for your yes.", "لحالة تعطل الإنتاج. والتراجع أو أي تغيير في المنتج الحي ينتظر موافقتك."), {
    flow: [
      S("start", "You say what is broken, and in which repo", "تقول ما المعطل، وفي أي مستودع"),
      S("step", "It starts at a severity and confirms it", "يبدأ بدرجة خطورة ويؤكدها"),
      S("step", "It diagnoses with the traces and the logs", "يشخّص بالتتبعات والسجلات"),
      S("ask", "Does the fix need a rollback or a change to the live product?", "هل يحتاج الإصلاح تراجعاً أو تغييراً في المنتج الحي؟", undefined, undefined, [
        B("no", "لا", [S("step", "It carries on with the fix", "يمضي في الإصلاح")]),
        B("yes", "نعم", [S("step", "It asks you and waits for your yes", "يسألك وينتظر موافقتك")]),
      ]),
      S("step", "It checks that the service has recovered", "يتحقق أن الخدمة تعافت"),
      S("end", "You get the postmortem draft, posted only after your yes", "يصلك مسودة التقرير اللاحق، ولا تُنشر إلا بعد موافقتك"),
    ],
    say: [T("“Open an incident”", "«افتح حادثة»"), T("“Users cannot log in”", "«المستخدمون لا يستطيعون الدخول»")],
    needs: [T("What is broken, and the repo.", "ما المعطل، والمستودع.")],
    rules: [
      T("A school that is down is P0.", "المدرسة المتوقفة هي P0."),
      T("No names or personal data in the incident issue.", "لا أسماء ولا بيانات شخصية في قضية الحادثة."),
      T("It says plainly what it does not know yet, and promises no recovery time it cannot back.", "يقول بوضوح ما لا يعرفه بعد، ولا يعد بزمن تعافٍ لا يستطيع ضمانه."),
    ],
  }),
  ready(ID + "-incidents", "sweep", T("Deploy sweep", "فحص النشر"), T("For one look at every product's deploys, uptime and spend. It only reads.", "لنظرة واحدة على نشر كل منتج وتوفره وتكلفته. يقرأ فقط."), {
    flow: [
      S("start", "You ask for a sweep", "تطلب فحصاً"),
      S("step", "It checks the deploys, uptime and spend of every product", "يفحص النشر والتوفر والتكلفة لكل منتج"),
      S("step", "It marks each product green or red", "يعلّم كل منتج بالأخضر أو الأحمر"),
      S("step", "It puts the red first, each with the one thing to check next", "يضع الأحمر أولاً، وبجانب كل منها أمر واحد يُفحص بعده"),
      S("end", "You get one table. A red item becomes your question.", "يصلك جدول واحد. وأي أحمر يصبح سؤالاً لك."),
    ],
    say: [T("“Deploy sweep”", "«فحص النشر»"), T("“Are the deploys green?”", "«هل النشر سليم؟»")],
    needs: [T("Nothing.", "لا شيء.")],
    rules: [
      T("It deploys, restarts and changes nothing.", "لا ينشر ولا يعيد التشغيل ولا يغيّر شيئاً."),
      T("It never opens an incident alone. It asks you first.", "لا يفتح حادثة من تلقاء نفسه. يسألك أولاً."),
    ],
  }),
  ready(ID + "-incidents", "domain", T("Domain health", "صحة النطاقات"), T("For checking the company domains once. It only reads.", "لفحص نطاقات الشركة مرة واحدة. يقرأ فقط."), {
    flow: [
      S("start", "You ask for a domain check", "تطلب فحص النطاقات"),
      S("step", "It checks expiry, auto-renew, DNS and the mail records", "يفحص الانتهاء والتجديد التلقائي وDNS وسجلات البريد"),
      S("step", "It marks each domain green or red", "يعلّم كل نطاق بالأخضر أو الأحمر"),
      S("end", "You get the table and what to renew or fix first, as a question", "يصلك الجدول وما يُجدَّد أو يُصلح أولاً، على هيئة سؤال"),
    ],
    say: [T("“Domain health”", "«صحة النطاقات»"), T("“Which domains need renewing?”", "«أي نطاق يحتاج تجديداً؟»")],
    needs: [T("Nothing.", "لا شيء.")],
    rules: [
      T("It renews, buys and changes nothing.", "لا يجدّد ولا يشتري ولا يغيّر شيئاً."),
      T("It never prints a key or a password.", "لا يطبع مفتاحاً ولا كلمة مرور أبداً."),
    ],
  }),

  {
    id: `${ID}-success`,
    parent: ID,
    title: T("Success", "نجاح العملاء"),
    lead: T("Success takes a school that said yes from setup to live use.", "نجاح العملاء يأخذ مدرسة قالت نعم من الإعداد حتى الاستخدام الفعلي."),
    blocks: [
      { head: T("Ready requests", "طلبات جاهزة"), cards: [C(`${ID}-success-onboard`, "HeartPulse", "Take a school from yes to live.", "خذ مدرسة من الموافقة إلى التشغيل.")] },
      { head: T("Where it works", "أين يعمل"), items: [T("Repo: hogwarts.", "المستودع: hogwarts.")] },
    ],
  },
  ready(ID + "-success", "onboard", T("Onboard a school", "أدخل مدرسة جديدة"), T("For a school that said yes and needs to go live and start using the product.", "لمدرسة قالت نعم وتحتاج أن تبدأ التشغيل واستخدام المنتج."), {
    flow: [
      S("start", "You give the school's name or its CRM record", "تعطي اسم المدرسة أو سجلها في الـ CRM"),
      S("step", "It reads the school's setup and what past schools needed", "يقرأ إعداد المدرسة وما احتاجته مدارس سابقة"),
      S("step", "It lists each go-live step with an owner and a date", "يسرد كل خطوة تشغيل بمسؤولها وتاريخها"),
      S("step", "It records what the school asks in its first week in the knowledge base", "يسجّل في قاعدة المعرفة ما سألته المدرسة في أسبوعها الأول"),
      S("end", "A go-live checklist, each step done or waiting on a person", "قائمة تشغيل: كل خطوة منجزة أو تنتظر شخصاً"),
    ],
    say: [T("“Onboard a school”", "«أدخل مدرسة جديدة»"), T("“This school said yes”", "«هذه المدرسة قالت نعم»")],
    needs: [T("The school's name or CRM record id.", "اسم المدرسة أو رقم سجلها في الـ CRM."), T("The repo, hogwarts if you do not choose.", "المستودع، وهو hogwarts إن لم تختر.")],
    rules: [
      T("It replies only in the school's own channel, in its language.", "يرد في قناة المدرسة نفسها فقط، وبلغتها."),
      T("It touches production only in the agreed window, after school hours.", "يمسّ الإنتاج في الموعد المتفق عليه فقط، بعد انتهاء الدوام."),
      T("Nothing is sent to the school without a person's yes. No personal data outside the CRM.", "لا يُرسل شيء إلى المدرسة دون موافقة شخص. ولا بيانات شخصية خارج الـ CRM."),
    ],
  }),
]
