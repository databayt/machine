// docs/stations/department/support-knowledge: the Support folder's knowledge part: its page and ready requests.
// Written from kun/departments/support/pack.json and its formulas.
import type { Page } from "../../config.ts"
import { C, ready, S, T } from "../helpers.ts"

const ID = "order-department-support"

export const SUPPORT_KNOWLEDGE: Page[] = [
  {
    id: `${ID}-knowledge`,
    parent: ID,
    title: T("Knowledge", "المعرفة"),
    lead: T(
      "What the line knows: the answers, the help guides, the videos, and the questions it still cannot answer.",
      "ما يعرفه الخط: الإجابات وأدلة المساعدة والفيديو والأسئلة التي لا يستطيع الإجابة عنها بعد.",
    ),
    blocks: [
      {
        head: T("Ready requests", "طلبات جاهزة"),
        cards: [
          C(`${ID}-knowledge-kb`, "BookOpen", "Save a solved case as an answer.", "احفظ حالة محلولة كجواب."),
          C(`${ID}-knowledge-gap`, "Search", "The questions the knowledge base cannot answer.", "الأسئلة التي لا تجيب عنها قاعدة المعرفة."),
          C(`${ID}-knowledge-video`, "Video", "Which support clip is missing, and a brief for it.", "أي مقطع دعم ناقص، ووصف له."),
        ],
      },
      { head: T("How it works", "كيف يعمل"), cards: [C("support-line-knowledge", "BookOpen", "Knowledge: how a solved case becomes an answer.", "المعرفة: كيف تصير الحالة المحلولة جواباً.")] },
      { head: T("Where it works", "أين يعمل"), items: [T("Repo: hogwarts.", "المستودع: hogwarts.")] },
    ],
  },
  ready(ID + "-knowledge", "kb", T("Record the answer", "سجّل الإجابة"), T("For turning a solved case into a knowledge-base entry, so the next one is answered at once.", "لتحويل حالة محلولة إلى مدخل في قاعدة المعرفة، فيُجاب عن التالية فوراً."), {
    flow: [
      S("start", "You name the solved case", "تسمّي الحالة المحلولة"),
      S("step", "It reads what was solved from the ledger", "يقرأ ما حُلّ من الدفتر"),
      S("step", "It writes the question the way people ask it", "يكتب السؤال كما يسأله الناس"),
      S("step", "It adds the short answer and the steps, with no personal data", "يضيف الجواب القصير والخطوات، دون بيانات شخصية"),
      S("end", "The entry joins the knowledge base, with its case number", "ينضم المدخل إلى قاعدة المعرفة، مع رقم حالته"),
    ],
    say: [T("“Record the answer”", "«سجّل الإجابة»"), T("“Add to the knowledge base”", "«أضف إلى قاعدة المعرفة»")],
    needs: [T("The school.", "المدرسة."), T("The case number.", "رقم الحالة.")],
    rules: [
      T("The knowledge base is public to the repo, so the entry stands alone.", "قاعدة المعرفة علنية داخل المستودع، فيجب أن يكتفي المدخل بنفسه."),
      T("No names, numbers, PINs, school names or message text. It says the user and the school.", "لا أسماء ولا أرقام ولا PIN ولا أسماء مدارس ولا نص رسائل. يقول المستخدم والمدرسة."),
      T("It promises no date or result the product does not give.", "لا يعد بموعد أو نتيجة لا يقدمها المنتج."),
    ],
  }),
  ready(ID + "-knowledge", "gap", T("Knowledge gaps", "فجوات المعرفة"), T("For finding the questions the knowledge base cannot answer yet, ranked by how often they came back. It only reads.", "لإيجاد الأسئلة التي لا تجيب عنها قاعدة المعرفة بعد، مرتبة بعدد عودتها. يقرأ فقط."), {
    flow: [
      S("start", "You pick the school", "تختار المدرسة"),
      S("step", "It lists the cases whose search found no live entry, or only a draft or a stale one", "يسرد الحالات التي لم يجد بحثها مدخلاً حياً، أو وجد مسودة أو قديماً فقط"),
      S("step", "It ranks the gaps by how many cases they came back in", "يرتب الفجوات بعدد الحالات التي عادت فيها"),
      S("end", "You get a numbered table and the first gaps to close", "يصلك جدول مرقّم وأول الفجوات التي تُسدّ"),
    ],
    say: [T("“Knowledge gaps”", "«فجوات المعرفة»"), T("“Which questions have no answer?”", "«أي أسئلة بلا جواب؟»")],
    needs: [T("The school. One school per run.", "المدرسة. مدرسة واحدة في كل مرة.")],
    rules: [
      T("It records no entry itself. Each gap leaves by recording an answer, writing a guide or filming a clip.", "لا يسجّل مدخلاً بنفسه. وكل فجوة تُسدّ بتسجيل جواب أو كتابة دليل أو تصوير مقطع."),
      T("A case is named by its case number only: no names, numbers or message text.", "تُسمّى الحالة برقمها فقط: لا أسماء ولا أرقام ولا نص رسائل."),
    ],
  }),
  ready(ID + "-knowledge", "video", T("Support video gap", "فجوة فيديو الدعم"), T("For finding which support clip is missing or stale, and briefing the most useful one. It records and publishes nothing.", "لإيجاد أي مقطع دعم ناقص أو قديم، ووصف أنفعها. لا يسجّل ولا ينشر شيئاً."), {
    flow: [
      S("start", "You pick the school", "تختار المدرسة"),
      S("step", "It compares the help guides and the gaps with the clips on the CDN", "يقارن أدلة المساعدة والفجوات بالمقاطع على CDN"),
      S("step", "It marks each guide: clip present, missing or stale", "يعلّم كل دليل: المقطع موجود أو ناقص أو قديم"),
      S("end", "You get the table and a brief of six lines for the most useful missing clip", "يصلك الجدول ووصف من ستة أسطر لأنفع مقطع ناقص"),
    ],
    say: [T("“Which support video is missing?”", "«أي فيديو دعم ناقص؟»")],
    needs: [T("The school. One school per run.", "المدرسة. مدرسة واحدة في كل مرة.")],
    rules: [
      T("A brief only. A clip is made through the video department and checked by media-qa.", "وصف فقط. ويُنتَج المقطع عبر قسم الفيديو ويفحصه media-qa."),
      T("No student or parent data in a brief.", "لا بيانات طلاب ولا أولياء أمور في الوصف."),
    ],
  }),
]
