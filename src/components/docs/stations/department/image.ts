// docs/stations/department/image — the Image folder: its two parts and their ready requests.
// Written from kun/departments/image/pack.json and its formulas.
import type { Page } from "../../config.ts"
import { B, C, ready, S, T } from "../helpers.ts"

const ID = "order-department-image"

export const IMAGE: Page[] = [
  {
    id: ID,
    parent: "order-department",
    title: T("Image", "الصور"),
    lead: T("Image shoots screenshots, makes stills and builds carousels, with a quality check before anything goes out.", "الصور تلتقط لقطات الشاشة وتصنع الصور الثابتة وتبني الكاروسيل، مع فحص جودة قبل أن يخرج أي شيء."),
    blocks: [
      {
        head: T("Inside Image", "داخل الصور"),
        cards: [
          C(`${ID}-graphics`, "Palette", "Plan a new set of pictures.", "خطّط لمجموعة صور جديدة."),
          C(`${ID}-screenshots`, "Camera", "Check a finished set of images.", "افحص مجموعة صور منتهية."),
          C(`${ID}-pickup`, "Inbox", "Do a work order given to you.", "نفّذ أمر عمل أُسند إليك."),
        ],
      },
      {
        head: T("Always true here", "ما يسري هنا دائماً"),
        items: [
          T("Nothing is published before the quality check passes and a human approval is recorded.", "لا يُنشر شيء قبل اجتياز فحص الجودة وتسجيل اعتماد بشري."),
          T("No real faces, names or data of students or parents in any frame.", "لا وجوه ولا أسماء ولا بيانات حقيقية للطلاب أو أولياء الأمور في أي إطار."),
          T("One file per image: overwrite the old one, never keep variants.", "ملف واحد لكل صورة: يُستبدل القديم ولا تُحفظ نسخ بديلة."),
          T("Licensed fonts and assets are never committed or redistributed.", "الخطوط والأصول المرخّصة لا تُودَع ولا يُعاد توزيعها أبداً."),
        ],
      },
      {
        head: T("Where it works", "أين يعمل"),
        items: [
          T("Repos: kun and hogwarts.", "المستودعات: kun وhogwarts."),
          T("Its data is its own: when Claude is unavailable, another agent may take over.", "بياناته ملكه: وحين لا يتوفر Claude قد يتولاه وكيل آخر."),
        ],
      },
    ],
  },
  {
    id: `${ID}-graphics`,
    parent: ID,
    title: T("Graphic design", "التصميم الجرافيكي"),
    lead: T("Graphic design plans new pictures before any is made. Image opens on this part.", "التصميم الجرافيكي يخطّط للصور الجديدة قبل صنع أي منها. وتفتح الصور على هذا الجزء."),
    blocks: [{ head: T("Ready requests", "طلبات جاهزة"), cards: [C(`${ID}-graphics-plan`, "Wrench", "Plan a new set of pictures.", "خطّط لمجموعة صور جديدة.")] }],
  },
  ready(`${ID}-graphics`, "plan", T("Plan a job", "خطّط لمهمة"), T("For a new set of pictures. You get a plan first, and nothing is made until you agree.", "لمجموعة صور جديدة. تصلك خطة أولاً، ولا يُصنع شيء حتى توافق."), {
    flow: [
      S("start", "You pick the kind of picture", "تختار نوع الصورة"),
      S("step", "It looks for real captures before generating anything", "يبحث عن لقطات حقيقية قبل توليد أي شيء"),
      S("step", "It asks you three questions at most", "يسألك ثلاثة أسئلة على الأكثر"),
      S("step", "It writes a short plan, with every action that needs your yes", "يكتب خطة قصيرة، فيها كل فعل يحتاج موافقتك"),
      S("end", "It asks whether to start, and waits", "يسأل هل يبدأ، وينتظر"),
    ],
    say: [T("“Hero image”", "«صورة رئيسية»"), T("“A new image pack”", "«حزمة صور»")],
    needs: [
      T("The kind: hero, share image, carousel, mockup, lifestyle, screenshots or brand kit.", "النوع: صورة رئيسية أو صورة مشاركة أو كاروسيل أو مجسّم أو صورة حياتية أو لقطات شاشة أو طقم الهوية."),
      T("The brand: Balqalam or Databayt.", "العلامة: Balqalam أو Databayt."),
      T("The shape (landscape, portrait, square or vertical) and where it is posted: website, Facebook, Instagram or LinkedIn.", "الشكل (أفقي أو عمودي أو مربع أو طولي) ومكان النشر: الموقع أو Facebook أو Instagram أو LinkedIn."),
    ],
    rules: [
      T("Real captures first. It generates only what a capture cannot show.", "اللقطات الحقيقية أولاً. ولا يولّد إلا ما لا تُظهره لقطة."),
      T("Plan only: no render, no spend, no write.", "خطة فقط: لا تصيير ولا إنفاق ولا كتابة."),
      T("The plan is in the reply, not in a file.", "الخطة في الرد، لا في ملف."),
    ],
  }),
  {
    id: `${ID}-screenshots`,
    parent: ID,
    title: T("Screenshots", "لقطات الشاشة"),
    lead: T("Screenshots checks a finished set of images before it goes out.", "لقطات الشاشة تفحص مجموعة صور منتهية قبل أن تخرج."),
    blocks: [{ head: T("Ready requests", "طلبات جاهزة"), cards: [C(`${ID}-screenshots-review`, "ScanEye", "Check a set of images.", "افحص مجموعة صور.")] }],
  },
  ready(`${ID}-screenshots`, "review", T("Review images", "راجع مجموعة صور"), T("For a finished set of images that needs a quality pass.", "لمجموعة صور منتهية تحتاج فحص جودة."), {
    flow: [
      S("start", "You give the folder or link of the images", "تعطي مجلد الصور أو رابطها"),
      S("step", "It checks Arabic lettering, direction, brand, personal data and safe edges", "يفحص الحروف العربية والاتجاه والعلامة والبيانات الشخصية والحواف الآمنة"),
      S("ask", "Does every file pass?", "هل تجتاز كل الملفات الفحص؟", undefined, undefined, [
        B("no", "لا", [S("fail", "Blocked, with a numbered fix list, one line per file", "محجوبة، مع قائمة إصلاح مرقّمة، سطر لكل ملف")]),
        B("yes", "نعم", [S("end", "Ready", "جاهزة")]),
      ]),
    ],
    say: [T("“Review the images”", "«راجع الصور»"), T("“Check the images”", "«فحص الصور»")],
    needs: [T("The folder or the link of the images.", "مجلد الصور أو رابطها."), T("The repo, hogwarts if you do not choose.", "المستودع، وهو hogwarts إن لم تختر.")],
    rules: [
      T("It only reads. It never edits the pixels; it reports.", "يقرأ فقط. لا يعدّل البكسلات أبداً، بل يبلّغ."),
      T("It ends with one verdict: ready or blocked.", "ينتهي بحكم واحد: جاهزة أو محجوبة."),
    ],
  }),
  ready(ID, "pickup", T("My work order", "أمر عملي"), T("For an image work order on GitHub that is assigned to you.", "لأمر عمل في الصور على GitHub أُسند إليك."), {
    flow: [
      S("start", "You give the link of the order", "تعطي رابط الأمر"),
      S("step", "It reads the order and claims it", "يقرأ الأمر ويستلمه"),
      S("step", "It does the work and checks it", "ينجز العمل ويفحصه"),
      S("end", "It replies on the issue: what is done, where it stands, what is left", "يرد على القضية: ما تم وأين وصل وما بقي"),
    ],
    say: [T("“Start my image order”", "«ابدأ طلب الصور»"), T("“My image task”", "«مهمة الصور»")],
    needs: [T("The link of the issue.", "رابط القضية.")],
    rules: [
      T("It does only what the order says. If it is blocked, it says so on the issue.", "ينفّذ ما يقوله الأمر فقط. وإن تعذّر العمل يقول ذلك على القضية."),
      T("Nothing reaches a person without the owner's yes.", "لا يصل شيء إلى شخص دون موافقة المالك."),
    ],
  }),
]
