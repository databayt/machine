// docs/guide/registry — the Registry folder: the machines of the team and one machine's page. Written from machines/{content,card,detail,send,share,jobs,unavailable}.tsx.
import type { Page } from "../config.ts"
import { B, C, S, T } from "../stations/helpers.ts"

const REGISTRY_PAGE: Page = {
  id: "registry",
  title: T("Registry", "السجل"),
  lead: T("The registry lists the team's computers and the jobs they can run for each other.", "السجل يعرض حواسيب الفريق والمهام التي يستطيع بعضها تنفيذها لبعض."),
  blocks: [
    {
      head: T("Inside Registry", "داخل السجل"),
      cards: [
        C("machines", "Server", "Every computer and whether it is online.", "كل حاسوب وهل هو متصل."),
        C("registry-machine", "Cpu", "One computer's details, sharing and jobs.", "تفاصيل حاسوب واحد ومشاركته ومهامه."),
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
      head: T("From opening to a machine", "من الفتح إلى الجهاز"),
      flow: [
        S("start", "You open Registry", "تفتح السجل"),
        S("ask", "Is this computer registered?", "هل هذا الحاسوب مسجّل؟", undefined, undefined, [
          B("yes", "نعم", [S("step", "The list of machines appears", "تظهر قائمة الأجهزة")]),
          B("no", "لا", [
            S("step", "Press Sign in to GitHub and finish in the window that opens", "اضغط «سجّل الدخول إلى جيت هب» وأكمل في النافذة التي تُفتح"),
            S("step", "Press Register this machine", "اضغط «سجّل هذا الجهاز»"),
            S("ask", "Does it accept the registration?", "هل يقبل التسجيل؟", undefined, undefined, [
              B("yes", "نعم", [S("step", "The list of machines appears", "تظهر قائمة الأجهزة")]),
              B("no", "لا", [S("fail", "The page says why. Fix it and register again", "تقول الصفحة السبب. أصلحه وسجّل من جديد")]),
            ]),
          ]),
        ]),
        S("step", "Search by name, or pick a department", "ابحث بالاسم، أو اختر قسماً"),
        S("step", "Press a card to open that machine", "اضغط بطاقة لتفتح ذلك الجهاز"),
        S("end", "Under the list, Jobs shows what you sent", "تحت القائمة تعرض «المهام» ما أرسلته"),
      ],
    },
    {
      head: T("On the list", "على القائمة"),
      items: [
        T("A line above the list counts what is online, sharing now, free memory and GPUs.", "يعدّ سطر فوق القائمة المتصل والمشارك الآن والذاكرة المتاحة والمعالجات الرسومية."),
        T("On your own card, “This machine”, a switch turns sharing on or off.", "على بطاقتك «هذا الجهاز» يشغّل مفتاح المشاركة أو يوقفها."),
        T("Send a job under the list starts a new job.", "«أرسل مهمة» تحت القائمة يبدأ مهمة جديدة."),
      ],
    },
    {
      head: T("Good to know", "جيد أن تعرف"),
      items: [
        T("Your computer registers itself once GitHub is signed in. The steps in the chart are for when it has not.", "يسجّل حاسوبك نفسه بمجرد تسجيل الدخول إلى GitHub. وخطوات المخطط لحين لا يفعل ذلك."),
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
      head: T("Sending a job", "إرسال مهمة"),
      flow: [
        S("start", "Press Send a job here, or Send a job under Jobs", "اضغط «أرسل مهمة إلى هنا» أو «أرسل مهمة» تحت المهام"),
        S("step", "Pick the kind: Transcribe, Render or Encode, and choose files", "اختر النوع: تفريغ صوتي أو تصيير أو ترميز، ثم اختر الملفات"),
        S("step", "Pick Run on: one machine, or any machine that shares", "اختر «التنفيذ على»: جهازاً بعينه، أو أي جهاز يشارك"),
        S("step", "Press Send. The files upload, then the job queues", "اضغط «أرسل». تُرفع الملفات ثم تدخل المهمة الطابور"),
        S("end", "In Jobs: Download when done, Cancel while it can still stop", "في المهام: «نزّل» عند الانتهاء، و«إلغاء» ما دام ممكناً"),
      ],
    },
    {
      head: T("What you see", "ما تراه"),
      items: [
        T("Processor, memory, graphics, disk, Google Drive, internet and power.", "المعالج والذاكرة والرسوميات والقرص وجوجل درايف والإنترنت والطاقة."),
        T("How long it has been idle, when it was last seen, its current task and its readiness.", "منذ متى هو خامل، وآخر ظهور له، ومهمته الحالية وجاهزيته."),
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
