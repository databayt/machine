// docs/stations/department/sales-outreach-tabs — Outreach's sprint, queue and jobs. The sprint is kun/departments/sprint.json
// (sales.outreach); the jobs are kun/departments/sales/settings.json with each job's time as this Mac schedules it.
import type { SubPages } from "../sub-pages.ts"
import { B, S, T } from "../helpers.ts"
import { QUEUE_CHOICES } from "./sales-outreach-queue.ts"

export const OUTREACH_TABS: Pick<SubPages, "queue" | "jobs"> & { plan: SubPages["sprint"]["plan"] } = {
  plan: {
    number: 4,
    dates: T("12 to 26 December", "من 12 إلى 26 ديسمبر"),
    goal: T("A school-reaching loop that runs by itself, refills itself and learns every 10 sends.", "حلقة تواصل مع المدارس تعمل وحدها وتعيد ملء نفسها وتتعلم كل 10 رسائل."),
    epics: [
      { title: T("Hogwarts: from the first message to a closed deal", "هوغورتس: من أول رسالة إلى صفقة مغلقة"), stories: T("The line can send; waves become the clock; chat funnel v1.", "الخط يرسل؛ والموجات تصير ساعة؛ وقمع المحادثة v1.") },
      { title: T("Lead supply: substitute and refresh by scraping", "إمداد العملاء: بديل وتحديث بالكشط"), stories: T("Scrape substitutes and refreshes.", "كشط البدلاء والتحديثات.") },
      { title: T("CRM: workflows and control from the home chat", "CRM: سير العمل والتحكم من المحادثة"), stories: T("Twenty workspaces; drive sales from the chat and these cards.", "مساحات Twenty؛ وإدارة المبيعات من المحادثة وهذه البطاقات.") },
      { title: T("Mkan, Kun and Databayt on the same loop", "مكان وكُن وداتابايت على الحلقة نفسها"), stories: T("Their funnels v1.", "أقماعها v1.") },
    ],
    done: [
      T("The loop runs daily with no waves: each contacted school is replaced, and every 10 sends the funnel moves a version.", "الحلقة تعمل يومياً بلا موجات: كل مدرسة تُراسَل تُستبدل، وكل 10 رسائل ينتقل القمع نسخة."),
      T("A versioned chat funnel v1 per brand, Arabic and English, from opener to payment.", "قمع محادثة v1 لكل علامة، بالعربية والإنجليزية، من الافتتاحية إلى الدفع."),
      T("Scraping finds new schools and refreshes CRM records weekly.", "الكشط يجد مدارس جديدة ويحدّث سجلات CRM أسبوعياً."),
      T("Twenty's workflows are set, the Kun workspace is live, and Mkan is wired into the app.", "سير عمل Twenty مضبوط، ومساحة كُن حية، ومكان موصول بالتطبيق."),
      T("From the home chat: follow up, move a stage, pause the line, what is stalled. Each updates Twenty.", "من محادثة الرئيسية: متابعة، ونقل مرحلة، وإيقاف الخط، وما المتعطل. وكلٌّ يحدّث Twenty."),
      T("The outreach line in these docs is live, and its cards control networks, models and numbers.", "خط التواصل في هذه الوثائق حيّ، وبطاقاته تتحكم بالشبكات والنماذج والأرقام."),
    ],
    metrics: [
      T("The stock floor is never empty: 20 or more ready schools per brand.", "المخزون لا ينزل عن الحد: 20 مدرسة جاهزة أو أكثر لكل علامة."),
      T("Reply rate to the opener, never falling from one funnel version to the next.", "نسبة الرد على الافتتاحية، دون تراجع من نسخة قمع إلى التالية."),
      T("Contacts refreshed per week.", "جهات الاتصال المحدّثة أسبوعياً."),
      T("Median days from reply to qualified.", "متوسط الأيام من الرد إلى التأهيل."),
      T("Deals closed and SAR collected per sprint.", "الصفقات المغلقة والريالات المحصّلة لكل سبرنت."),
      T("No send outside the caps or quiet hours.", "لا رسالة خارج السقف أو ساعات الهدوء."),
    ],
  },
  queue: {
    lead: T("Who is messaged next, for each brand and each of its lanes. The app's Queue tab has the same brands and lanes.", "من يُراسَل تالياً، لكل علامة ولكل مسار من مساراتها. وتبويب الطابور في التطبيق فيه العلامات والمسارات نفسها."),
    picker: QUEUE_CHOICES,
    blocks: [
      {
        head: T("What you see in the app", "ما تراه في التطبيق"),
        items: [
          T("One school per slide with the message it will get, up to 12 slides.", "مدرسة في كل شريحة مع رسالتها، حتى 12 شريحة."),
          T("Config queue lists them all; a school opens its dialog.", "ضبط الطابور يعرضها كلها؛ والمدرسة تفتح نافذتها."),
          T("Approving sends nothing by itself.", "الاعتماد لا يرسل شيئاً بنفسه."),
          T("The sprint replaces numbered waves with a clock. The app still groups sends in waves today.", "السبرنت يستبدل الموجات المرقّمة بساعة. والتطبيق ما زال يجمّع الإرسال في موجات اليوم."),
        ],
      },
    ],
  },
  jobs: {
    lead: T("What Outreach runs on its own. Run or pause one from Jobs in the department's menu.", "ما تشغّله التواصل وحدها. شغّل أو أوقف أياً منها من المهام في قائمة القسم."),
    flow: [
      S("start", "Daily 07:00: the follow-up list", "يومياً 07:00: قائمة المتابعة"),
      S("step", "07:00 to 21:50, every 10 minutes: sync", "من 07:00 إلى 21:50، كل 10 دقائق: المزامنة"),
      S("step", "Monday 09:30: sponsors and funding, ten programmes drawn for your yes", "الإثنين 09:30: الرعاة والتمويل، تُسحب عشرة برامج لموافقتك"),
      S("step", "Tuesday 09:30: Databayt's business drafts. Nothing is sent", "الثلاثاء 09:30: مسودات شركات داتابيت. لا يُرسل شيء"),
      S("step", "Wednesday 09:30: Mkan's host drafts. Nothing is sent", "الأربعاء 09:30: مسودات مضيفي مكان. لا يُرسل شيء"),
      S("step", "Thursday 09:00: the next wave is proposed (asks first)", "الخميس 09:00: تُقترح الموجة التالية (يسأل أولاً)"),
      S("end", "Every 15 minutes: the sprint job checks whether to take the next task", "كل 15 دقيقة: مهمة السبرنت تفحص هل تأخذ المهمة التالية"),
    ],
    blocks: [
      {
        head: T("Also here", "وهنا أيضاً"),
        items: [
          T("CRM activity and CRM digest.", "نشاط العملاء وملخص العملاء."),
          T("Watch CRM snapshot: it asks first.", "مراقبة لقطة العملاء: تسأل أولاً."),
          T("Mkan's tenants and brokers already had their own daily jobs, under Leads.", "لمستأجري مكان ووسطائه مهامهم اليومية من قبل، ضمن العملاء المحتملين."),
        ],
      },
    ],
  },
}
