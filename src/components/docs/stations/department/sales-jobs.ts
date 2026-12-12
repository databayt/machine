// docs/stations/department/sales-jobs: the Sales folder's Jobs part with its ready request.
import type { Page } from "../../config.ts"
import { C, part, ready, S, T } from "../helpers.ts"
import { ID } from "./sales-id.ts"

export const SALES_JOBS: Page[] = [
  {
    id: `${ID}-jobs`,
    parent: ID,
    title: T("Jobs", "الفرص"),
    lead: T("Jobs finds the opportunities someone posted that pay the owner or Databayt: jobs, gigs, tenders and grants.", "الفرص تجد ما نشره الآخرون ويدفع للمالك أو لـ Databayt: وظائف ومهام ومناقصات ومنح."),
    blocks: [
      {
        head: T("Ready requests", "طلبات جاهزة"),
        cards: [
          C(`${ID}-jobs-find`, "Search", "Today's best matches on the board.", "أفضل مطابقات اليوم على اللوحة."),
          C(`${ID}-jobs-apply`, "Briefcase", "Find open opportunities and prepare the applications.", "ابحث عن فرص مفتوحة وجهّز طلبات التقديم."),
          C(`${ID}-jobs-followup`, "Mail", "Did anyone reply, and which to chase.", "هل ردّ أحد، ومن نتابع."),
        ],
      },
      ...part({
        owns: [
          T("The opportunities board.", "لوحة الفرص."),
          T("Application and bid packets, and the apply queue.", "حزم التقديم والعطاءات، وطابور التقديم."),
        ],
        not: [
          T("Outbound leads we go and find, schools and businesses: Leads.", "العملاء الذين نذهب لإيجادهم، مدارس وأعمال: العملاء المحتملون."),
          T("Quoting a client's request to build something: Deals.", "تسعير طلب عميل لبناء شيء: الصفقات."),
          T("Funding strategy and the runway: Business.", "استراتيجية التمويل ومدة البقاء: الأعمال."),
        ],
        numbers: [
          T("The result: replies received.", "النتيجة: الردود المستلمة."),
          T("The lead: applications sent.", "المؤشر السابق: الطلبات المرسلة."),
        ],
        runs: [
          T("Daily: the jobs loop finds, queues, sends after the yes, and reads replies.", "يومياً: حلقة الفرص تجد وتصفّ وترسل بعد الموافقة وتقرأ الردود."),
          T("Friday: the weekly report and its thread in the jobs channel.", "الجمعة: التقرير الأسبوعي وخيطه في قناة الفرص."),
        ],
        menu: [T("Jobs shows in every repo. The Opportunities job runs from Kun.", "لسان الفرص يظهر في كل مستودع. ومهمة الفرص تعمل من كن.")],
      }),
    ],
  },
  ready(ID + "-jobs", "find", T("Today's matches", "فرص اليوم"), T("For one ranked list to start the day's applications from. It only reads.", "لقائمة مرتبة واحدة تبدأ منها طلبات اليوم. يقرأ فقط."), {
    flow: [
      S("start", "You ask for today's matches", "تطلب فرص اليوم"),
      S("step", "It reads the mode first: jobs or contracts", "يقرأ الوضع أولاً: وظائف أو عقود"),
      S("step", "It ranks the open cards: Rwanda, then remote income, then contracts abroad, nearest deadline first", "يرتّب البطاقات المفتوحة: رواندا، ثم الدخل عن بعد، ثم العقود في الخارج، الأقرب موعداً أولاً"),
      S("end", "You get up to ten, each with its fit, deadline, channel and what the application needs", "تصلك عشر على الأكثر، لكلٍّ ملاءمتها وموعدها وقناتها وما يحتاجه الطلب"),
    ],
    say: [T("“Today's matches”", "«فرص اليوم»"), T("“Job matches today”", "«مطابقات اليوم»")],
    needs: [T("The track, if not jobs.", "المسار، إن لم يكن الوظائف.")],
    rules: [
      T("Posted opportunities only. A lead we would have to go find is not on this list.", "الفرص المنشورة فقط. والعميل الذي يجب أن نذهب إليه ليس في هذه القائمة."),
      T("Platforms that refuse the founder's country are left out.", "تُستبعد المنصات التي ترفض بلد المؤسس."),
      T("It sends nothing and moves no card.", "لا يرسل شيئاً ولا ينقل أي بطاقة."),
    ],
  }),
  ready(ID + "-jobs", "apply", T("Apply to opportunities", "قدّم على الفرص"), T("For new jobs, gigs, tenders or grants that wait to be applied to. Nothing is sent without your yes.", "لوظائف أو مهام أو مناقصات أو منح جديدة تنتظر التقديم. ولا يُرسل شيء دون موافقتك."), {
    flow: [
      S("start", "You pick the track: jobs, gigs, tenders or grants", "تختار المسار: وظائف أو مهام أو مناقصات أو منح"),
      S("step", "It finds the open ones and ranks them by fit and deadline", "يجد المفتوح منها ويرتّبها بالملاءمة والموعد"),
      S("step", "It prepares an application for each, from the real profile and documents", "يجهّز طلباً لكل واحدة، من الملف الشخصي والوثائق الحقيقية"),
      S("end", "A ranked list with the applications, waiting for your yes", "قائمة مرتبة مع الطلبات، تنتظر موافقتك"),
    ],
    say: [T("“Apply for jobs”", "«قدّم على وظائف»"), T("“Any new gigs?”", "«هل من فرص جديدة؟»")],
    needs: [T("The track. Jobs if you do not choose.", "المسار. والوظائف إن لم تختر.")],
    rules: [
      T("Only opportunities someone posted. It never cold-contacts a client from here.", "الفرص التي نشرها آخرون فقط. ولا يراسل عميلاً مبتدئاً من هنا."),
      T("Each application comes from the real profile. Nothing is invented.", "كل طلب من الملف الحقيقي. ولا يُختلق شيء."),
      T("Nothing is sent without the owner's yes. Follow-ups are logged.", "لا يُرسل شيء دون موافقة المالك. وتُسجَّل المتابعات."),
    ],
  }),
  ready(ID + "-jobs", "followup", T("Did anyone reply?", "هل ردّ أحد؟"), T("For the applications that went out, so no answer sits unread. It only reads.", "للطلبات التي خرجت، كي لا يبقى رد دون قراءة. يقرأ فقط."), {
    flow: [
      S("start", "You ask whether anyone replied", "تسأل هل ردّ أحد"),
      S("step", "It reads the inbox as a dry run", "يقرأ البريد قراءة تجريبية"),
      S("step", "It lists real replies first: interview, offer, a human question", "يسرد الردود الحقيقية أولاً: مقابلة، عرض، سؤال من إنسان"),
      S("step", "It lists the silent cards and what is planned for each", "يسرد البطاقات الصامتة وما خُطط لكلٍّ منها"),
      S("end", "You get one line: what needs you today", "يصلك سطر واحد: ما يحتاجك اليوم"),
    ],
    say: [T("“Did anyone reply?”", "«هل ردّ أحد؟»"), T("“Applications waiting for a reply”", "«طلبات بلا رد»")],
    needs: [T("How many days silent counts as stale, if not the default.", "كم يوماً من الصمت يُعدّ قديماً، إن لم يكن الافتراضي.")],
    rules: [
      T("The loop nudges on day 7 and day 14 and archives on day 21. A card with a human answer is never nudged.", "الحلقة تذكّر في اليوم 7 واليوم 14 وتؤرشف في اليوم 21. والبطاقة التي فيها رد إنسان لا تُذكَّر."),
      T("An unclear reply is never guessed.", "الرد غير الواضح لا يُخمَّن."),
      T("It sends no nudge itself. Anything beyond the loop's waits for your yes.", "لا يرسل تذكيراً بنفسه. وما يتجاوز الحلقة ينتظر موافقتك."),
    ],
  }),
]
