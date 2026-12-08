// docs/stations/department/rnd — the R&D folder: its two parts and their ready requests.
// Written from kun/departments/rnd/pack.json and its formulas.
import type { Page } from "../../config.ts"
import { C, ready, S, T } from "../helpers.ts"

const ID = "order-department-rnd"

export const RND: Page[] = [
  {
    id: ID,
    parent: "order-department",
    title: T("R&D", "البحث والتطوير"),
    lead: T("R&D mines patterns, benchmarks the engine, follows upstream releases and converts textbooks.", "البحث والتطوير يستخرج الأنماط ويقيس المحرك ويتابع الإصدارات الأصلية ويحوّل الكتب المدرسية."),
    blocks: [
      {
        head: T("Inside R&D", "داخل البحث والتطوير"),
        cards: [
          C(`${ID}-research`, "Microscope", "Plan a new research job.", "خطّط لمهمة بحث جديدة."),
          C(`${ID}-benchmark`, "Gauge", "What is new upstream.", "ما الجديد في المصدر."),
          C(`${ID}-pickup`, "Inbox", "Do a work order given to you.", "نفّذ أمر عمل أُسند إليك."),
        ],
      },
      {
        head: T("Always true here", "ما يسري هنا دائماً"),
        items: [
          T("Every claim carries its source or its evidence. No unsourced numbers.", "لكل ادعاء مصدره أو دليله. ولا أرقام بلا مصدر."),
          T("A textbook's converted pages are never touched outside the textbook workflow.", "لا تُمسّ صفحات الكتاب المحوَّلة خارج مسار الكتب المدرسية."),
          T("Research ends as a reply or a comment on an issue, never as a new report file in a repo.", "ينتهي البحث بردّ أو تعليق على قضية، لا بملف تقرير جديد في مستودع."),
          T("Anything adopted into the engine goes through a decision, not a silent edit.", "ما يُعتمد في المحرك يمرّ بقرار، لا بتعديل صامت."),
        ],
      },
      {
        head: T("Where it works", "أين يعمل"),
        items: [
          T("Repos: kun, catalog and codebase.", "المستودعات: kun وcatalog وcodebase."),
          T("Its data is its own: when Claude is unavailable, another agent may take over.", "بياناته ملكه: وحين لا يتوفر Claude قد يتولاه وكيل آخر."),
        ],
      },
    ],
  },
  {
    id: `${ID}-research`,
    parent: ID,
    title: T("Research", "البحث"),
    lead: T("Research looks into competitors, markets, patterns and textbooks. R&D opens on this part.", "البحث يدرس المنافسين والأسواق والأنماط والكتب المدرسية. ويفتح البحث والتطوير على هذا الجزء."),
    blocks: [{ head: T("Ready requests", "طلبات جاهزة"), cards: [C(`${ID}-research-plan`, "Wrench", "Plan a new research job.", "خطّط لمهمة بحث جديدة.")] }],
  },
  ready(`${ID}-research`, "plan", T("Plan a job", "خطّط لمهمة"), T("For new research. You get a plan first, and nothing is crawled or written until you agree.", "لبحث جديد. تصلك خطة أولاً، ولا يُجمع ولا يُكتب شيء حتى توافق."), {
    flow: [
      S("start", "You pick the kind: teardown, market, patterns or textbook", "تختار النوع: تفكيك أو سوق أو أنماط أو كتاب مدرسي"),
      S("step", "It reads our memory first, so it skips what we know", "يقرأ ذاكرتنا أولاً، فيتجاوز ما نعرفه"),
      S("step", "It asks you three questions at most", "يسألك ثلاثة أسئلة على الأكثر"),
      S("step", "It writes a short plan, with every action that needs your yes", "يكتب خطة قصيرة، فيها كل فعل يحتاج موافقتك"),
      S("end", "It asks whether to start, and waits", "يسأل هل يبدأ، وينتظر"),
    ],
    say: [T("“Competitor teardown”", "«تفكيك منافس»"), T("“Market research”", "«بحث السوق»")],
    needs: [T("The kind of research.", "نوع البحث."), T("What it is about, if you like.", "موضوعه، إن أردت."), T("The repo, kun if you do not choose.", "المستودع، وهو kun إن لم تختر.")],
    rules: [
      T("Plan only: no crawl, no write, no conversion run.", "خطة فقط: لا جمع ولا كتابة ولا تحويل."),
      T("Free sources first. A paid source needs your yes.", "المصادر المجانية أولاً. والمصدر المدفوع يحتاج موافقتك."),
      T("The plan is in the reply, not in a file.", "الخطة في الرد، لا في ملف."),
    ],
  }),
  {
    id: `${ID}-benchmark`,
    parent: ID,
    title: T("Benchmark", "القياس"),
    lead: T("Benchmark measures the engine against what upstream just released.", "القياس يقيس المحرك بما أصدره المصدر للتو."),
    blocks: [{ head: T("Ready requests", "طلبات جاهزة"), cards: [C(`${ID}-benchmark-sweep`, "Sparkles", "What to adopt from new releases.", "ما نعتمده من الإصدارات الجديدة.")] }],
  },
  ready(`${ID}-benchmark`, "sweep", T("What is new?", "ما الجديد؟"), T("For a sweep of the latest Anthropic and stack releases against the engine.", "لمسح أحدث إصدارات Anthropic والمكوّنات ومقارنتها بالمحرك."), {
    flow: [
      S("start", "You ask what is new", "تسأل ما الجديد"),
      S("step", "It reads the latest Anthropic and stack releases", "يقرأ أحدث إصدارات Anthropic والمكوّنات"),
      S("step", "It compares them with the engine", "يقارنها بالمحرك"),
      S("step", "It sorts each item: adopt now, propose or ignore", "يصنّف كل بند: اعتمد الآن أو اقترح أو تجاهل"),
      S("end", "A short list, each item with its source", "قائمة قصيرة، لكل بند مصدره"),
    ],
    say: [T("“What's new?”", "«ما الجديد؟»"), T("“Release sweep”", "«مسح الإصدارات»")],
    needs: [T("Nothing. The repo is kun if you do not choose.", "لا شيء. والمستودع kun إن لم تختر.")],
    rules: [
      T("It only reads: it proposes and adopts nothing.", "يقرأ فقط: يقترح ولا يعتمد شيئاً."),
      T("Every item names the release note it came from.", "كل بند يسمّي ملاحظات الإصدار التي أتى منها."),
    ],
  }),
  ready(ID, "pickup", T("My work order", "أمر عملي"), T("For a research work order on GitHub that is assigned to you.", "لأمر عمل في البحث على GitHub أُسند إليك."), {
    flow: [
      S("start", "You give the link of the order", "تعطي رابط الأمر"),
      S("step", "It reads the order and claims it", "يقرأ الأمر ويستلمه"),
      S("step", "It does the work and checks it", "ينجز العمل ويفحصه"),
      S("end", "It replies on the issue: what is done, where it stands, what is left", "يرد على القضية: ما تم وأين وصل وما بقي"),
    ],
    say: [T("“Start my research order”", "«ابدأ طلب البحث»"), T("“My rnd task”", "«مهمة البحث»")],
    needs: [T("The link of the issue.", "رابط القضية.")],
    rules: [
      T("It does only what the order says. If it is blocked, it says so on the issue.", "ينفّذ ما يقوله الأمر فقط. وإن تعذّر العمل يقول ذلك على القضية."),
      T("Nothing reaches a person without the owner's yes.", "لا يصل شيء إلى شخص دون موافقة المالك."),
    ],
  }),
]
