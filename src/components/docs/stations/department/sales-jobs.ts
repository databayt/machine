// docs/stations/department/sales-jobs: the Sales folder's Opportunities part (sub `jobs`): Seek's loop run for Databayt,
// one professional role per kind of counterpart, and its ready requests.
import type { Page } from "../../config.ts"
import { C, part, ready, S, T } from "../helpers.ts"
import { ID } from "./sales-id.ts"
import { ROLES_MARKET } from "./sales-roles-market.ts"
import { ROLES_MONEY } from "./sales-roles-money.ts"
import { ROLES_REACH } from "./sales-roles-reach.ts"

const J = `${ID}-jobs`

export const SALES_JOBS: Page[] = [
  {
    id: J,
    parent: ID,
    title: T("Opportunities", "الفرص"),
    lead: T(
      "Opportunities is Sales reaching whom it may concern for Databayt: clients, partners, tenders, grants, investors and the odd chance. Eleven roles, one loop, nothing sent without the owner's yes.",
      "الفرص هي المبيعات تصل إلى من يهمه الأمر لصالح Databayt: العملاء والشركاء والمناقصات والمنح والمستثمرون والفرص غير المألوفة. أحد عشر دوراً، وحلقة واحدة، ولا يُرسل شيء دون موافقة المالك.",
    ),
    blocks: [
      {
        head: T("Its roles and ready requests", "أدواره وطلباته الجاهزة"),
        cards: [
          C(`${J}-clients`, "Briefcase", "Large clients: ministries, school groups, institutes.", "العملاء الكبار: الوزارات ومجموعات المدارس والمعاهد."),
          C(`${J}-tenders`, "ScrollText", "Tenders and calls for proposals, readied for a person to submit.", "المناقصات ودعوات العروض، جاهزة ليقدّمها إنسان."),
          C(`${J}-partners`, "Handshake", "Resellers, telecoms, payments, publishers.", "الموزعون والاتصالات والدفع والناشرون."),
          C(`${J}-contracts`, "Wrench", "Posted builds, retainers and consulting for the studio.", "بناء وعقود صيانة واستشارات منشورة للاستوديو."),
          C(`${J}-grants`, "NotebookPen", "Money that asks for no shares.", "مال لا يطلب حصصاً."),
          C(`${J}-programmes`, "Flag", "Accelerators, hubs and fellowships.", "المسرّعات والحاضنات والزمالات."),
          C(`${J}-investors`, "HandCoins", "The investor list, kept warm.", "قائمة المستثمرين، دافئة."),
          C(`${J}-perks`, "Coins", "Credits and plans that cut the bill.", "أرصدة وخطط تخفض الفاتورة."),
          C(`${J}-press`, "Megaphone", "Journalists, stages, awards, case studies.", "الصحفيون والمنصات والجوائز ودراسات الحالة."),
          C(`${J}-talent`, "UserSearch", "People who build, sell or advise with us.", "من يبني أو يبيع أو ينصح معنا."),
          C(`${J}-scout`, "Compass", "The odd chances no other role covers.", "الفرص غير المألوفة التي لا يغطيها دور آخر."),
          C(`${J}-find`, "Search", "Today's best matches across the roles.", "أفضل مطابقات اليوم عبر الأدوار."),
          C(`${J}-apply`, "Send", "Prepare the applications for one role.", "جهّز الطلبات لدور واحد."),
          C(`${J}-followup`, "Mail", "Did anyone reply, and which to chase.", "هل ردّ أحد، ومن نتابع."),
        ],
      },
      {
        head: T("The loop", "الحلقة"),
        items: [
          T("Find: each role sweeps its own sources and drops what does not concern Databayt.", "اعثر: كل دور يمسح مصادره ويستبعد ما لا يعني Databayt."),
          T("Tailor: it writes from Databayt's facts only: the products, the live schools, the repos, the company papers.", "فصّل: يكتب من حقائق Databayt فقط: المنتجات والمدارس العاملة والمستودعات وأوراق الشركة."),
          T("Send: after the owner's yes, by email, portal or form. A bid or a term sheet goes by a person.", "أرسل: بعد موافقة المالك، بالبريد أو البوابة أو النموذج. والعطاء أو ورقة الشروط يقدّمها إنسان."),
          T("Follow up: a nudge on day 7 and day 14, then a quiet archive.", "تابع: تذكير في اليوم 7 واليوم 14، ثم أرشفة هادئة."),
          T("Brief: you hear only what matters: a reply, a meeting, an award, an offer.", "أبلغ: يصلك ما يهم فقط: رد أو اجتماع أو ترسية أو عرض."),
        ],
      },
      ...part({
        owns: [
          T("The opportunities board, one lane per role.", "لوحة الفرص، بمسار لكل دور."),
          T("The funding board: grants and programmes.", "لوحة التمويل: المنح والبرامج."),
          T("Every packet: proposals, bids, applications, notes.", "كل حزمة: المقترحات والعطاءات والطلبات والرسائل."),
        ],
        not: [
          T("The daily school funnel, one school at a time: Leads and Outreach.", "قمع المدارس اليومي، مدرسة مدرسة: العملاء المحتملون والتواصل."),
          T("Quoting and closing a client's request: Deals.", "تسعير طلب العميل وإغلاقه: الصفقات."),
          T("Whether and when to raise, and the runway: Business.", "هل ومتى نجمع تمويلاً، ومدة البقاء: الأعمال."),
          T("Your own job search runs as your own Seek instance, outside Sales.", "بحثك الشخصي عن وظيفة يعمل نسختك الخاصة من Seek، خارج المبيعات."),
        ],
        numbers: [
          T("The result: replies received.", "النتيجة: الردود المستلمة."),
          T("The lead: applications and notes sent.", "المؤشر السابق: الطلبات والرسائل المرسلة."),
        ],
        runs: [
          T("Daily: the loop finds, queues, sends after the yes, and reads replies.", "يومياً: الحلقة تجد وتصفّ وترسل بعد الموافقة وتقرأ الردود."),
          T("Friday: the weekly report, by role.", "الجمعة: التقرير الأسبوعي، حسب الدور."),
        ],
        menu: [T("Opportunities shows in every repo. The loop runs from Kun.", "لسان الفرص يظهر في كل مستودع. والحلقة تعمل من كن.")],
      }),
    ],
  },
  ...ROLES_MARKET,
  ...ROLES_MONEY,
  ...ROLES_REACH,
  ready(J, "find", T("Today's matches", "فرص اليوم"), T("For one ranked list to start the day from, across the roles. It only reads.", "لقائمة مرتبة واحدة تبدأ منها اليوم، عبر الأدوار. يقرأ فقط."), {
    flow: [
      S("start", "You ask for today's matches", "تطلب فرص اليوم"),
      S("step", "It reads the open cards of every role", "يقرأ البطاقات المفتوحة لكل دور"),
      S("step", "It ranks them: money soonest and nearest deadline first", "يرتّبها: الأقرب مالاً والأقرب موعداً أولاً"),
      S("end", "You get up to ten, each with its role, fit, deadline and what it needs", "تصلك عشر على الأكثر، لكلٍّ دوره وملاءمته وموعده وما يحتاجه"),
    ],
    say: [T("“Today's matches”", "«فرص اليوم»"), T("“Any grants open?”", "«هل من منح مفتوحة؟»")],
    needs: [T("One role, if not all of them.", "دور واحد، إن لم تكن كلها.")],
    rules: [
      T("Only chances that concern Databayt.", "الفرص التي تعني Databayt فقط."),
      T("It sends nothing and moves no card.", "لا يرسل شيئاً ولا ينقل أي بطاقة."),
    ],
  }),
  ready(J, "apply", T("Apply for one role", "قدّم لدور واحد"), T("For new chances of one role that wait to be written. Nothing is sent without your yes.", "لفرص دور واحد تنتظر الكتابة. ولا يُرسل شيء دون موافقتك."), {
    flow: [
      S("start", "You pick the role: clients, tenders, grants, investors…", "تختار الدور: العملاء، المناقصات، المنح، المستثمرون…"),
      S("step", "It takes that role's open cards, best fit first", "يأخذ بطاقات ذلك الدور المفتوحة، الأنسب أولاً"),
      S("step", "It writes each packet from Databayt's facts", "يكتب كل حزمة من حقائق Databayt"),
      S("end", "A ranked list with the packets, waiting for your yes", "قائمة مرتبة مع الحزم، تنتظر موافقتك"),
    ],
    say: [T("“Apply to the open grants”", "«قدّم على المنح المفتوحة»"), T("“Any new tenders?”", "«هل من مناقصات جديدة؟»")],
    needs: [T("The role. Contracts if you do not choose.", "الدور. والعقود إن لم تختر.")],
    rules: [
      T("Each packet comes from the real facts. Nothing is invented.", "كل حزمة من الحقائق الحقيقية. ولا يُختلق شيء."),
      T("Nothing is sent without the owner's yes. A bid is submitted by a person.", "لا يُرسل شيء دون موافقة المالك. ويقدّم العطاء إنسان."),
    ],
  }),
  ready(J, "followup", T("Did anyone reply?", "هل ردّ أحد؟"), T("For what went out, so no answer sits unread. It only reads.", "لما خرج، كي لا يبقى رد دون قراءة. يقرأ فقط."), {
    flow: [
      S("start", "You ask whether anyone replied", "تسأل هل ردّ أحد"),
      S("step", "It reads the inbox as a dry run", "يقرأ البريد قراءة تجريبية"),
      S("step", "It lists real replies first: a meeting, an award, a human question", "يسرد الردود الحقيقية أولاً: اجتماع، ترسية، سؤال من إنسان"),
      S("step", "It lists the silent cards and what is planned for each", "يسرد البطاقات الصامتة وما خُطط لكلٍّ منها"),
      S("end", "You get one line: what needs you today", "يصلك سطر واحد: ما يحتاجك اليوم"),
    ],
    say: [T("“Did anyone reply?”", "«هل ردّ أحد؟»"), T("“What is waiting for a reply?”", "«ما الذي ينتظر رداً؟»")],
    needs: [T("How many days silent counts as stale, if not the default.", "كم يوماً من الصمت يُعدّ قديماً، إن لم يكن الافتراضي.")],
    rules: [
      T("A card with a human answer is never nudged. An unclear reply is never guessed.", "البطاقة التي فيها رد إنسان لا تُذكَّر. والرد غير الواضح لا يُخمَّن."),
      T("It sends no nudge itself. Anything beyond the loop's waits for your yes.", "لا يرسل تذكيراً بنفسه. وما يتجاوز الحلقة ينتظر موافقتك."),
    ],
  }),
]
