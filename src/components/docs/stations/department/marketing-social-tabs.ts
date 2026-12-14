// docs/stations/department/marketing-social-tabs — Social's sprint, queue and jobs. The sprint is kun/departments/sprint.json
// (marketing.social); the jobs are kun/departments/marketing/settings.json with each job's time as this Mac schedules it.
import type { SubPages } from "../sub-pages.ts"
import { B, S, T } from "../helpers.ts"

export const SOCIAL_TABS: Pick<SubPages, "queue" | "jobs"> & { plan: SubPages["sprint"]["plan"] } = {
  plan: {
    number: 4,
    dates: T("12 to 26 December", "من 12 إلى 26 ديسمبر"),
    goal: T("Every brand on every platform, from a queue that never runs dry and learns every 10 posts.", "كل علامة على كل منصة، من طابور لا يجف ويتعلم كل 10 منشورات."),
    epics: [
      { title: T("Variants: one post, every platform", "النسخ: منشور واحد لكل المنصات"), stories: T("Per-platform rewrite rules.", "قواعد إعادة الصياغة لكل منصة.") },
      { title: T("A queue that never runs dry", "طابور لا يجف"), stories: T("Substitute refill and the clock.", "تعبئة البديل والساعة.") },
      { title: T("Control the queue from the app", "التحكم بالطابور من التطبيق"), stories: T("Queue controls.", "أزرار الطابور.") },
      { title: T("Brand × platform rollout", "الإطلاق لكل علامة ومنصة"), stories: T("Rollout steps.", "خطوات الإطلاق.") },
    ],
    done: [
      T("One master post is adapted into a variant per platform: tweak, share or skip.", "المنشور الأصل يتحول إلى نسخة لكل منصة: تعديل أو مشاركة أو تخطٍّ."),
      T("One queue per platform, refilled on every publish; every 10 posts, a digest and the next template version.", "طابور لكل منصة يُعبّأ مع كل نشر، وكل 10 منشورات ملخص ونسخة قالب تالية."),
      T("The app's queue has a platform selector, compact rows, media first then text, an editor, pause and a changeable date.", "طابور التطبيق فيه اختيار المنصة، وصفوف مدمجة، والوسائط ثم النص، ومحرر وإيقاف وتغيير التاريخ."),
      T("A send for several brands and platforms passes with its own variant for each.", "إرسال لعدة علامات ومنصات ينجح بنسخة خاصة لكل منها."),
      T("The social line in these docs is live, and its cards control networks, models and numbers.", "خط السوشيال في هذه الوثائق حيّ، وبطاقاته تتحكم بالشبكات والنماذج والأرقام."),
    ],
    metrics: [
      T("Days of stock for each brand and platform: 7 or more.", "أيام المخزون لكل علامة ومنصة: 7 فأكثر."),
      T("Variants made per post.", "النسخ المصنوعة لكل منشور."),
      T("Publish success rate.", "نسبة نجاح النشر."),
      T("Engagement per template version, never falling.", "التفاعل لكل نسخة قالب، دون تراجع."),
      T("Platforms live per brand: Facebook and Instagram first, then LinkedIn, TikTok and X.", "المنصات العاملة لكل علامة: Facebook وInstagram أولاً، ثم LinkedIn وTikTok وX."),
    ],
  },
  queue: {
    lead: T("The scheduled posts. Open it from the gear on the home page, under Social.", "المنشورات المجدولة. تُفتح من ترس الصفحة الرئيسية، تحت السوشيال."),
    flow: [
      S("start", "A draft waits for approval", "مسودة تنتظر الاعتماد"),
      S("ask", "Does a person approve it with a date?", "هل يعتمدها شخص بموعد؟", undefined, undefined, [
        B("no", "لا", [S("end", "It waits, or is deleted with a reason", "تنتظر، أو تُحذف مع السبب")]),
        B("yes", "نعم", [
          S("step", "It is scheduled, one variant for each platform", "تُجدول بنسخة لكل منصة"),
          S("ask", "Did it publish at its time?", "هل نُشرت في موعدها؟", undefined, undefined, [
            B("no", "لا", [S("end", "Failed: edit, return or delete it", "فشلت: عدّلها أو أرجعها أو احذفها")]),
            B("yes", "نعم", [S("end", "Published", "نُشرت")]),
          ]),
        ]),
      ]),
    ],
    blocks: [
      {
        head: T("What you can do", "ما يمكنك فعله"),
        items: [
          T("Config queue: the posts of the picked brand. Press and hold one to drag it; click its date to change it.", "ضبط الطابور: منشورات العلامة المختارة. اضغط مطولاً لسحب منشور، واضغط على تاريخه لتغييره."),
          T("Waiting: Edit, Schedule, Send, platforms, Review, Media, Rewrite, Copy, Delete.", "بانتظار الاعتماد: تعديل، وجدولة، وإرسال، والمنصات، ومراجعة، ووسائط، وصياغة، ونسخ، وحذف."),
          T("Scheduled: Edit, Pause, Time, Media, Return, Copy, Delete. A paused post goes out only after Resume.", "مجدول: تعديل، وإيقاف، والوقت، ووسائط، وإرجاع، ونسخ، وحذف. والمتوقف لا يخرج قبل الاستئناف."),
          T("Failed: Edit, Reason, Return, Rewrite, Copy, Delete. Published: Open and Copy.", "فشل: تعديل، والسبب، وإرجاع، وصياغة، ونسخ، وحذف. والمنشور: فتح ونسخ."),
        ],
      },
    ],
  },
  jobs: {
    lead: T("What Social runs on its own. Run or pause one from Jobs in the department's menu.", "ما تشغّله السوشيال وحدها. شغّل أو أوقف أياً منها من المهام في قائمة القسم."),
    flow: [
      S("start", "Sunday 06:00: waiting drafts are readied so the stock stays above three weeks", "الأحد 06:00: تُجهَّز المسودات المنتظرة ليبقى المخزون فوق ثلاثة أسابيع"),
      S("step", "Monday 07:00: the week's draft briefs are filed", "الاثنين 07:00: تُسجَّل أوصاف مسودات الأسبوع"),
      S("step", "Daily 09:00: a nudge for what waits for review (asks first)", "يومياً 09:00: تذكير بما ينتظر المراجعة (يسأل أولاً)"),
      S("step", "Every 15 minutes: what is due is published", "كل 15 دقيقة: يُنشر ما حان وقته"),
      S("end", "Friday 09:00: the week's social digest (asks first)", "الجمعة 09:00: ملخص الأسبوع (يسأل أولاً)"),
    ],
    blocks: [
      {
        head: T("Also here", "وهنا أيضاً"),
        items: [
          T("Post numbers: reads how the published posts did.", "أرقام المنشورات: تقرأ أداء المنشورات."),
          T("Weekly social plan and daily social digest: both ask first.", "خطة التواصل الأسبوعية والملخص اليومي: كلاهما يسأل أولاً."),
          T("Mkan's TikTok: sweep, numbers, inbox and browser; post and both uploads ask first.", "تيك توك مكان: المسح والأرقام والرسائل والمتصفح؛ والنشر والرفعان تسأل أولاً."),
          T("The sprint job: every 15 minutes it checks whether to take the next sprint task.", "مهمة السبرنت: كل 15 دقيقة تفحص هل تأخذ المهمة التالية."),
        ],
      },
    ],
  },
}
