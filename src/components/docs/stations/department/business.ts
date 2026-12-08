// docs/stations/department/business — the Business folder: its two parts and their ready requests.
// Written from kun/departments/business/pack.json and its formulas.
import type { Page } from "../../config.ts"
import { C, ready, S, T } from "../helpers.ts"

const ID = "order-department-business"

export const BUSINESS: Page[] = [
  {
    id: ID,
    parent: "order-department",
    title: T("Business", "الأعمال"),
    lead: T("Business is the CEO desk: it sets the week, decides with the canon, prices and proposes.", "الأعمال هي مكتب الرئيس التنفيذي: تحدد أسبوع العمل وتقرر بالاعتماد على المرجع وتسعّر وتقترح."),
    blocks: [
      {
        head: T("Inside Business", "داخل الأعمال"),
        cards: [
          C(`${ID}-vision`, "Eye", "What next, and new desk jobs.", "ماذا بعد، ومهام المكتب الجديدة."),
          C(`${ID}-coordination`, "Workflow", "Do a work order given to you.", "نفّذ أمر عمل أُسند إليك."),
        ],
      },
      {
        head: T("Always true here", "ما يسري هنا دائماً"),
        items: [
          T("Cash flow first: when two options tie, the one closer to revenue wins.", "التدفق النقدي أولاً: حين يتعادل خياران يفوز الأقرب إلى الإيراد."),
          T("Prices come only from the approved pricing. Never an invented tier or discount: a change is a decision.", "الأسعار من التسعير المعتمد فقط. لا شريحة ولا خصم من عندنا: والتغيير قرار."),
          T("A strategy or hiring call brings one book from the canon and one operating move, grounded in a principle.", "قرار الاستراتيجية أو التوظيف يأتي بكتاب واحد من المرجع وخطوة تشغيلية واحدة مبنية على مبدأ."),
          T("Nothing is sent in the company's name without the owner's explicit yes.", "لا يُرسل شيء باسم الشركة دون موافقة صريحة من المالك."),
        ],
      },
      {
        head: T("Where it works", "أين يعمل"),
        items: [T("Repo: kun.", "المستودع: kun."), T("Its data is private: only Claude, with your own sign-in.", "بياناته خاصة: Claude وحده، وبتسجيل دخولك أنت.")],
      },
    ],
  },
  {
    id: `${ID}-vision`,
    parent: ID,
    title: T("Vision", "الرؤية"),
    lead: T("Vision looks at the whole company and plans desk work. Business opens on this part.", "الرؤية تنظر إلى الشركة كلها وتخطّط عمل المكتب. وتفتح الأعمال على هذا الجزء."),
    blocks: [
      {
        head: T("Ready requests", "طلبات جاهزة"),
        cards: [
          C(`${ID}-vision-brief`, "Compass", "The one next action for the company.", "الخطوة التالية الواحدة للشركة."),
          C(`${ID}-vision-plan`, "Briefcase", "Plan a week, a decision or a price.", "خطّط أسبوعاً أو قراراً أو سعراً."),
        ],
      },
    ],
  },
  ready(`${ID}-vision`, "brief", T("What next?", "ماذا بعد؟"), T("For when you need the one next action at company level.", "حين تحتاج الخطوة التالية الواحدة على مستوى الشركة."), {
    flow: [
      S("start", "You ask what to do next", "تسأل ماذا تعمل بعد"),
      S("step", "It reads the state of the company", "يقرأ حالة الشركة"),
      S("step", "It picks the one action that moves cash flow", "يختار الخطوة الواحدة التي تحرّك التدفق النقدي"),
      S("end", "A five-line brief and the next action, with the reason", "موجز من خمسة أسطر والخطوة التالية، مع السبب"),
    ],
    say: [T("“What should I do next?”", "«ماذا أعمل بعد؟»"), T("“Brief me”", "«لخّص لي»")],
    needs: [T("Nothing. The repo is kun if you do not choose.", "لا شيء. والمستودع kun إن لم تختر.")],
    rules: [
      T("It only reads: it recommends and decides nothing.", "يقرأ فقط: يوصي ولا يقرر شيئاً."),
      T("One action, tied to the number of paying schools.", "خطوة واحدة، مرتبطة بعدد المدارس المشتركة."),
    ],
  }),
  ready(`${ID}-vision`, "plan", T("Plan a job", "خطّط لمهمة"), T("For new desk work. You get a plan first, and nothing changes until you agree.", "لعمل مكتبي جديد. تصلك خطة أولاً، ولا يتغير شيء حتى توافق."), {
    flow: [
      S("start", "You pick the kind: week, decision, price or premortem", "تختار النوع: أسبوع أو قرار أو سعر أو تصوّر الفشل"),
      S("step", "It reads what it needs and changes nothing", "يقرأ ما يحتاجه ولا يغيّر شيئاً"),
      S("step", "It asks you three questions at most", "يسألك ثلاثة أسئلة على الأكثر"),
      S("step", "It writes a short plan, with every action that needs your yes", "يكتب خطة قصيرة، فيها كل فعل يحتاج موافقتك"),
      S("end", "It asks whether to start, and waits", "يسأل هل يبدأ، وينتظر"),
    ],
    say: [T("“Plan the week”", "«خطة الأسبوع»"), T("“Price for a school”", "«سعّر مدرسة»")],
    needs: [T("The kind of job.", "نوع المهمة."), T("What it is about, if you like.", "موضوعها، إن أردت."), T("The repo, kun if you do not choose.", "المستودع، وهو kun إن لم تختر.")],
    rules: [
      T("Plan only: nothing is written to the journal or the customer list yet.", "خطة فقط: لا يُكتب شيء في السجل أو قائمة العملاء بعد."),
      T("It names the paying-school number the work moves. If it moves none, it says so.", "يسمّي رقم المدارس المشتركة الذي يحرّكه العمل. وإن لم يحرّك شيئاً يقول ذلك."),
      T("The plan is in the reply, not in a file.", "الخطة في الرد، لا في ملف."),
    ],
  }),
  {
    id: `${ID}-coordination`,
    parent: ID,
    title: T("Coordination", "التنسيق"),
    lead: T("Coordination takes the work orders that are given to you.", "التنسيق يتولى أوامر العمل التي تُسند إليك."),
    blocks: [{ head: T("Ready requests", "طلبات جاهزة"), cards: [C(`${ID}-coordination-pickup`, "Inbox", "Do a work order given to you.", "نفّذ أمر عمل أُسند إليك.")] }],
  },
  ready(`${ID}-coordination`, "pickup", T("My work order", "أمر عملي"), T("For a business work order on GitHub that is assigned to you.", "لأمر عمل في الأعمال على GitHub أُسند إليك."), {
    flow: [
      S("start", "You give the link of the order", "تعطي رابط الأمر"),
      S("step", "It reads the order and claims it", "يقرأ الأمر ويستلمه"),
      S("step", "It does the work and checks it", "ينجز العمل ويفحصه"),
      S("end", "It replies on the issue: what is done, where it stands, what is left", "يرد على القضية: ما تم وأين وصل وما بقي"),
    ],
    say: [T("“Start my business order”", "«ابدأ طلب الأعمال»"), T("“My desk task”", "«مهمة المكتب»")],
    needs: [T("The link of the issue.", "رابط القضية.")],
    rules: [
      T("It does only what the order says. If it is blocked, it says so on the issue.", "ينفّذ ما يقوله الأمر فقط. وإن تعذّر العمل يقول ذلك على القضية."),
      T("Nothing reaches a person without the owner's yes.", "لا يصل شيء إلى شخص دون موافقة المالك."),
    ],
  }),
]
