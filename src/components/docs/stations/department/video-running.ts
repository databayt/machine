// docs/stations/department/video-running - Production as a running sub-department: Sprint, Queue, Jobs and Prompts, like Social and Outreach.
// Written from kun/departments/video (pack.json, settings.json) and kun/content/docs/video (queue, jobs, sprint, gates). The sprint page is
// written by hand: Video has no sprint filed yet, so it lists the open work and has no "first run" to tell.
import type { Page } from "../../config.ts"
import { B, C, part, S, T } from "../helpers.ts"
import { subCards } from "../sub-pages.ts"
import { sprintRunId, STANDARD_PROMPT } from "../sprint-run.ts"
import { ID } from "./video-phrases.ts"

const P = `${ID}-production`

/** The Production folder and its four pages. `ready` are the ready requests, which open from Prompts. */
export const productionPages = (ready: Page[]): Page[] => [
  {
    id: P,
    parent: ID,
    title: T("Production", "الإنتاج"),
    lead: T(
      "Production runs a film from request to publish, one gate at a time: it opens the request, then runs QA, approval, the CDN and the publish package. Video opens on this part.",
      "الإنتاج يدير الفيلم من الطلب إلى النشر، بوابةً بوابة: يفتح الطلب ثم يشغّل فحص الجودة والاعتماد والرفع وحزمة النشر. ويفتح الفيديو على هذا الجزء.",
    ),
    blocks: [
      { head: T("Its pages", "صفحاته"), cards: subCards(P) },
      ...part({
        owns: [
          T("The film plan and its locked stage specs.", "خطة الفيلم ومواصفات مراحله المقفلة."),
          T("The stages request, qa, approval, cdn and publish.", "المراحل: الطلب وفحص الجودة والاعتماد والرفع والنشر."),
          T("The version and publish gates, and the film's issue with its orders.", "بوابتا النسخة والنشر، وقضية الفيلم مع أوامرها."),
          T("The versions of a film: one for each market and language.", "نسخ الفيلم: نسخة لكل سوق ولغة."),
        ],
        not: [
          T("Research, brief, script and storyboard are Script's.", "البحث والملخص والسكربت والقصة المصورة للسكربت."),
          T("The visual, edit and render stages are Editing's; the audio stage is Voiceover's; the assets stage is Capture's.", "مراحل المرئيات والمونتاج والإخراج للمونتاج، والصوت للتعليق الصوتي، والأصول للتصوير."),
          T("The post on a brand page after the publish gate is Social's.", "المنشور على صفحة العلامة بعد بوابة النشر للسوشيال."),
        ],
        numbers: [
          T("The result: films approved and published.", "النتيجة: الأفلام المعتمدة والمنشورة."),
          T("The lead: films stalled at a gate. `produce stalled` counts them.", "المؤشر السابق: الأفلام المتوقفة عند بوابة. وأمر produce stalled يعدّها."),
        ],
        runs: [
          T("Daily 08:00: the films waiting on a signature, oldest first.", "يومياً 08:00: الأفلام التي تنتظر توقيعاً، الأقدم أولاً."),
          T("Daily 08:10: shipped films answer on the CDN.", "يومياً 08:10: الأفلام المنشورة تستجيب على الشبكة."),
          T("Sunday 08:20: the tools, browsers and disk are ready.", "الأحد 08:20: الأدوات والمتصفحات والقرص جاهزة."),
          T("Sunday 08:30: a dry run lists the local files safe to delete.", "الأحد 08:30: تجربة بلا رفع تسرد الملفات المحلية الآمنة للحذف."),
          T("Mkan's TikTok jobs run as jobs of this part.", "مهام تيك توك لمكان تعمل مهامَّ لهذا الجزء."),
        ],
        menu: [
          T("Films and Stages: the ledger, one film or one stage at a time.", "الأفلام والمراحل: السجل، فيلماً أو مرحلة في كل مرة."),
          T("Queue: the gates and stages that wait, oldest first.", "الطابور: البوابات والمراحل المنتظِرة، الأقدم أولاً."),
          T("Network: the map of the line, from the company to the tool.", "الشبكة: خريطة الخط، من الشركة إلى الأداة."),
          T("New, Format and Style: start a film and set its shape and its look.", "جديد والصيغة والأسلوب: ابدأ فيلماً وحدد شكله ومظهره."),
          T("Tools: are the video tools ready on this computer.", "الأدوات: هل أدوات الفيديو جاهزة على هذا الجهاز."),
          T("Jobs: the jobs of this part, with a button to run each now.", "المهام: مهام هذا الجزء، مع زر لتشغيل كل منها الآن."),
        ],
      }),
    ],
  },
  {
    id: sprintRunId(P),
    parent: P,
    title: T("Sprint", "السبرنت"),
    lead: T(
      "Sprint 4 runs to 26 December: the first film out. One film on the CDN and in a sales message, the Mkan reels on the film line, and this app driving both.",
      "السبرنت الرابع يمتد إلى 26 ديسمبر: أول فيلم يخرج. فيلم واحد على شبكة التوزيع وفي رسالة مبيعات، وريلز مكان على خط الأفلام، وهذا التطبيق يقود الاثنين.",
    ),
    blocks: [
      {
        head: T("The four epics", "الملاحم الأربع"),
        flow: [
          S("start", "A Hogwarts film on the CDN and in the funnel message", "فيلم لهوجورتس على شبكة التوزيع وفي رسالة القمع", "kun#418"),
          S("step", "The Mkan reels move onto the film line, and posting never stops", "ريلز مكان تنتقل إلى خط الأفلام، والنشر لا يتوقف", "mkan#138"),
          S("step", "This app drives the department: the menu, the voice, the Kun intro film", "هذا التطبيق يقود القسم: القائمة والصوت وفيلم مقدمة كُن", "kun#443"),
          S("end", "One source per fact, and a Mac that is ready to render", "مصدر واحد لكل معلومة، وجهاز جاهز للإخراج"),
        ],
      },
      {
        head: T("How it runs", "كيف يعمل"),
        items: [
          T("The sprint has 14 stories and 26 tasks. Ten tasks are a person's: a signature, a delete, a deploy or a purchase decision.", "في السبرنت 14 قصة و26 مهمة. عشر منها لشخص: توقيع أو حذف أو نشر للإنتاج أو قرار شراء."),
          T("It is written in kun (`departments/sprint.json`) and its issues are not filed. Filing puts every task in the engine's automatic queue, and Video is driven by a person.", "هو مكتوب في كُن (departments/sprint.json) وقضاياه غير مقيّدة. تقييدها يضع كل مهمة في طابور المحرك الآلي، والفيديو يقوده شخص."),
          T("Until the owner files it, the work is tracked on the open issues: kun#418, kun#443, kun#449, mkan#136, mkan#138 and mkan#142.", "وحتى يقيّدها المالك، يُتابَع العمل على القضايا المفتوحة: kun#418 وkun#443 وkun#449 وmkan#136 وmkan#138 وmkan#142."),
        ],
      },
    ],
  },
  {
    id: `${P}-queue`,
    parent: P,
    title: T("Queue", "الطابور"),
    lead: T(
      "The queue is what waits on a person: a film stopped at a gate, or one waiting for its next stage. Video > Queue in the settings menu lists them, oldest first.",
      "الطابور هو ما ينتظر شخصاً: فيلم توقف عند بوابة، أو ينتظر مرحلته التالية. وتسردها الفيديو > الطابور في قائمة الإعدادات، الأقدم أولاً.",
    ),
    blocks: [
      {
        head: T("The way through the queue", "الطريق في الطابور"),
        flow: [
          S("start", "A film reaches a gate: script, look, version or publish", "فيلم يصل إلى بوابة: السكربت أو الشكل أو النسخة أو النشر"),
          S("step", "The line stops and waits. It never signs for itself", "يتوقف الخط وينتظر. ولا يوقّع عن نفسه أبداً"),
          S("ask", "Does a person sign?", "هل يوقّع شخص؟", undefined, undefined, [
            B("no", "لا", [S("end", "It waits; after 48 hours `produce stalled` names it", "ينتظر؛ وبعد 48 ساعة يسمّيه أمر produce stalled")]),
            B("yes", "نعم", [
              S("step", "The person runs `produce approve <ID> --gate <gate> --version V001 --by <login>`; the Queue tab has the exact line to copy", "يشغّل الشخص produce approve <ID> --gate <gate> --version V001 --by <login>؛ وفي تبويب الطابور السطر بعينه للنسخ"),
              S("end", "The signature is recorded with the login, and the line goes on", "يُسجَّل التوقيع باسم الدخول، ويمضي الخط"),
            ]),
          ]),
        ],
      },
      {
        head: T("The four gates", "البوابات الأربع"),
        items: [
          T("Script: before any visual, audio, edit or render stage runs.", "السكربت: قبل أن تعمل أي مرحلة للمرئيات أو الصوت أو المونتاج أو الإخراج."),
          T("Look: after the visual stage, judged on cheap stills.", "الشكل: بعد مرحلة المرئيات، ويُحكم عليه من صور ثابتة رخيصة."),
          T("Version: one exact revision, only after its QA passed.", "النسخة: مراجعة واحدة بعينها، ولا تكون إلا بعد نجاح فحصها."),
          T("Publish: names the place, and only after the version is on the CDN.", "النشر: يسمّي المكان، ولا يكون إلا بعد أن تصير النسخة على الشبكة."),
          T("A daily series, such as the mkan listing reels, is one row. Its script, look and publish are signed once for the whole series with `produce series sign`, and the row opens no film.", "السلسلة اليومية، مثل ريلز عقارات مكان، صف واحد. يُوقَّع السكربت والشكل والنشر مرة واحدة للسلسلة كلها بالأمر produce series sign، ولا يفتح الصف فيلماً."),
        ],
      },
      {
        head: T("Read it", "اقرأه"),
        items: [
          T("In the app: Video > Queue lists what waits, oldest first.", "في التطبيق: الفيديو > الطابور يسرد ما ينتظر، الأقدم أولاً."),
          T("In the terminal: `produce stalled` and `produce list` only read.", "في الطرفية: produce stalled وproduce list للقراءة فقط."),
        ],
      },
    ],
  },
  {
    id: `${P}-jobs`,
    parent: P,
    title: T("Jobs", "المهام"),
    lead: T(
      "What Video runs on its own, and what Mkan's TikTok does every day. Run or pause one from Jobs in the department's menu.",
      "ما يشغّله الفيديو وحده، وما ينفّذه تيك توك لمكان كل يوم. شغّل أو أوقف أياً منها من المهام في قائمة القسم.",
    ),
    blocks: [
      {
        head: T("The week", "الأسبوع"),
        flow: [
          S("start", "Daily 08:00, video-gates: the films waiting on a signature, oldest first", "يومياً 08:00، video-gates: الأفلام التي تنتظر توقيعاً، الأقدم أولاً"),
          S("step", "Daily 08:10, video-cdn: shipped films answer on the CDN", "يومياً 08:10، video-cdn: الأفلام المنشورة تستجيب على الشبكة"),
          S("step", "Sunday 08:20, video-ready: the tools, browsers and disk are ready", "الأحد 08:20، video-ready: الأدوات والمتصفحات والقرص جاهزة"),
          S("end", "Sunday 08:30, video-prune: a dry run that lists the local files safe to delete", "الأحد 08:30، video-prune: تجربة بلا رفع تسرد الملفات المحلية الآمنة للحذف"),
        ],
      },
      {
        head: T("What prune may delete", "ما قد يحذفه التنظيف"),
        items: [
          T("It deletes nothing on the clock. A person runs it with `--apply --yes` after reading the list.", "لا يحذف شيئاً في موعده. يشغّله شخص بـ --apply --yes بعد قراءة القائمة."),
          T("A file goes only when its CDN copy answers with the same size.", "لا يُحذف ملف إلا إذا استجابت نسخته على الشبكة بالحجم نفسه."),
          T("A reel source with no CDN copy is kept, and so is a copy that does not answer.", "مصدر ريل بلا نسخة على الشبكة يبقى، وكذلك ما لا تستجيب نسخته."),
          T("Deleting needs the network. From Jobs the app asks first.", "الحذف يحتاج الشبكة. ومن المهام يسأل التطبيق أولاً."),
        ],
      },
      {
        head: T("Mkan's TikTok", "تيك توك لمكان"),
        items: [
          T("Sweep, numbers and inbox read only and never ask.", "المسح والأرقام والرسائل تقرأ فقط ولا تسأل."),
          T("The post, the day upload and the evening upload ask first: they reach the public page.", "النشر والرفع النهاري والمسائي تسأل أولاً: فهي تصل إلى الصفحة العامة."),
          T("The TikTok browser is its own headless Chrome, signed in once.", "متصفح تيك توك كروم خاص بلا واجهة، يُسجَّل دخوله مرة واحدة."),
          T("These jobs post outside the line today: they are not films in the ledger.", "هذه المهام تنشر خارج الخط اليوم: فليست أفلاماً في السجل."),
        ],
      },
    ],
  },
  {
    id: `${P}-prompts`,
    parent: P,
    title: T("Prompts", "الأوامر"),
    lead: T("Say one of these, or let the sprint write its own.", "قل أحد هذه، أو دع السبرنت يكتب أمره."),
    blocks: [
      {
        head: T("Ready requests", "طلبات جاهزة"),
        cards: [
          C(`${P}-plan`, "Film", "Plan a new film: questions, then a plan.", "خطّط لفيلم جديد: أسئلة ثم خطة."),
          C(`${P}-continue`, "Play", "Where the film stands, then the next stage.", "أين وصل الفيلم، ثم المرحلة التالية."),
          C(`${P}-run`, "Play", "Run the locked plan to the next gate.", "شغّل الخطة المقفلة حتى البوابة التالية."),
          C(`${P}-fanout`, "Workflow", "One stage for every version at once.", "مرحلة واحدة لكل النسخ معاً."),
        ],
      },
      STANDARD_PROMPT,
      {
        head: T("Also a request", "وطلبات أخرى"),
        items: [
          T("What is stalled: films waiting at a gate for more than 48 hours.", "ما المتوقف: الأفلام التي تنتظر عند بوابة أكثر من 48 ساعة."),
          T("A film for a deal: a salesperson's words become a film request. See CRM under Video.", "فيلم لصفقة: كلام البائع يصير طلب فيلم. انظر CRM تحت الفيديو."),
          T("A stage's spec: talk through one stage, then lock it. See Stage under Video.", "مواصفات مرحلة: ناقش مرحلة ثم اقفلها. انظر المرحلة تحت الفيديو."),
          T("Orders: a piece a person must make becomes an issue for a teammate. See Orders under Video.", "الأوامر: قطعة يجب أن يصنعها شخص تصبح قضية لزميل. انظر الأوامر تحت الفيديو."),
        ],
      },
    ],
  },
  ...ready.map((p) => ({ ...p, parent: `${P}-prompts` })),
]
