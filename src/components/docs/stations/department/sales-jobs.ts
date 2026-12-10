// docs/stations/department/sales-jobs: the Sales folder's Jobs part with its ready request.
import type { Page } from "../../config.ts"
import { C, ready, S, T } from "../helpers.ts"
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
        cards: [C(`${ID}-jobs-apply`, "Briefcase", "Find open opportunities and prepare the applications.", "ابحث عن فرص مفتوحة وجهّز طلبات التقديم.")],
      },
    ],
  },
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
]
