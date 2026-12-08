// docs/guide/registry — the Registry folder: the machines of the team and one machine's page. Written from machines/{content,card,detail,send,share,jobs,unavailable}.tsx.
import type { Page } from "../config.ts"
import { B, S, T } from "../stations/helpers.ts"

const REGISTRY_PAGE: Page = {
  id: "registry",
  title: T("Registry", "السجل"),
  lead: T("The registry lists the team's computers and the jobs they can run for each other.", "السجل يعرض حواسيب الفريق والمهام التي يستطيع بعضها تنفيذها لبعض."),
  blocks: [
    {
      head: T("The pages", "الصفحات"),
      items: [
        T("Machines: every computer, and whether it is online.", "الأجهزة: كل حاسوب، وهل هو متصل."),
        T("One machine: its details, sharing, and the jobs you send.", "جهاز واحد: تفاصيله والمشاركة والمهام التي ترسلها."),
      ],
    },
  ],
}

const MACHINES_PAGE: Page = {
  id: "machines",
  parent: "registry",
  title: T("Machines", "الأجهزة"),
  lead: T("Every registered computer of the team on one list, with who it is, whether it is online and what it has free.", "كل حاسوب مسجّل للفريق في قائمة واحدة: لمن هو، وهل هو متصل، وما المتاح فيه."),
  blocks: [
    {
      head: T("What you do", "ما تفعله"),
      items: [
        T("Search by name, or pick a department. A line above the list counts what is online, sharing now, free memory and GPUs.", "ابحث بالاسم، أو اختر قسماً. ويعدّ سطر فوق القائمة المتصل والمشارك الآن والذاكرة المتاحة والمعالجات الرسومية."),
        T("Press a card to open that machine. On your own card, “This machine”, a switch turns sharing on or off.", "اضغط بطاقة لتفتح ذلك الجهاز. وعلى بطاقتك «هذا الجهاز» يشغّل مفتاح المشاركة أو يوقفها."),
        T("Below the list, Jobs shows what you sent, and Send a job starts a new one.", "تحت القائمة تعرض «المهام» ما أرسلته، ويبدأ «أرسل مهمة» مهمة جديدة."),
      ],
    },
    {
      head: T("If this computer is not registered", "إذا لم يكن هذا الجهاز مسجّلاً"),
      flow: [
        S("start", "The page says “This machine isn't registered”", "تقول الصفحة «هذا الجهاز غير مسجّل»"),
        S("input", "Press Sign in to GitHub and finish in the window that opens", "اضغط «سجّل الدخول إلى جيت هب» وأكمل في النافذة التي تُفتح"),
        S("input", "Press Register this machine", "اضغط «سجّل هذا الجهاز»"),
        S("ask", "Does it accept the registration?", "هل يقبل التسجيل؟", undefined, undefined, [
          B("yes", "نعم", [S("end", "The list of machines appears", "تظهر قائمة الأجهزة")]),
          B("no", "لا", [S("fail", "The page says why. Fix it and register again", "تقول الصفحة السبب. أصلحه وسجّل من جديد")]),
        ]),
      ],
    },
    {
      head: T("Good to know", "جيد أن تعرف"),
      items: [
        T("Your computer registers itself once GitHub is signed in. The steps beside this are for when it has not.", "يسجّل حاسوبك نفسه بمجرد تسجيل الدخول إلى GitHub. والخطوات المجاورة لحين لا يفعل ذلك."),
        T("The registry works only inside the app. On the web it asks you to open the app.", "السجل يعمل داخل التطبيق فقط. وعلى الويب يطلب منك فتح التطبيق."),
        T("Profiles that allow the engine also see a short line of the last seven days' use under each card.", "الملفات التي تسمح بالمحرك ترى أيضاً سطراً قصيراً عن استخدام آخر سبعة أيام تحت كل بطاقة."),
      ],
    },
  ],
}

const MACHINE_PAGE: Page = {
  id: "registry-machine",
  parent: "registry",
  title: T("One machine", "جهاز واحد"),
  lead: T("One computer's page: what it has, what it is doing, and a way to send it a job.", "صفحة حاسوب واحد: ما فيه، وما يفعله، وطريقة لإرسال مهمة إليه."),
  blocks: [
    {
      head: T("What you see", "ما تراه"),
      items: [
        T("Processor, memory, graphics, disk, Google Drive, internet and power.", "المعالج والذاكرة والرسوميات والقرص وجوجل درايف والإنترنت والطاقة."),
        T("How long it has been idle, when it was last seen, its current task and its readiness.", "منذ متى هو خامل، وآخر ظهور له، ومهمته الحالية وجاهزيته."),
      ],
    },
    {
      head: T("Sending a job", "إرسال مهمة"),
      flow: [
        S("start", "Press Send a job here, or Send a job under My jobs", "اضغط «أرسل مهمة إلى هنا» أو «أرسل مهمة» تحت المهام"),
        S("input", "Pick the kind: Transcribe, Render or Encode, and choose files", "اختر النوع: تفريغ صوتي أو تصيير أو ترميز، ثم اختر الملفات"),
        S("input", "Pick Run on: one machine, or any machine that shares", "اختر «التنفيذ على»: جهازاً بعينه، أو أي جهاز يشارك"),
        S("input", "Press Send. The files upload, then the job queues", "اضغط «أرسل». تُرفع الملفات ثم تدخل المهمة الطابور"),
        S("end", "In My jobs: Download when done, Cancel while it can still stop", "في المهام: «نزّل» عند الانتهاء، و«إلغاء» ما دام ممكناً"),
      ],
    },
    {
      head: T("Sharing your own computer", "مشاركة حاسوبك"),
      items: [
        T("On your own page, “Share when idle” lets the team's jobs run here while you are away.", "على صفحتك أنت، «شارك عند الخمول» يتيح تشغيل مهام الفريق هنا وأنت بعيد."),
        T("It runs fixed jobs only, never your Claude, and it stops the moment you come back.", "ينفّذ مهام محددة فقط، ولا يستخدم كلود الخاص بك، ويتوقف فور عودتك."),
        T("Tick the kinds it accepts, and set the idle wait in minutes. It runs on power only.", "اختر أنواع المهام التي يقبلها، واضبط مدة الخمول بالدقائق. ويعمل على الكهرباء فقط."),
      ],
    },
  ],
}

export const REGISTRY: Page[] = [REGISTRY_PAGE, MACHINES_PAGE, MACHINE_PAGE]
