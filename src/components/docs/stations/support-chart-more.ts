// docs/stations/support-chart-more — the charts of the two pages beside the line: the support MCP and the five parts of the department.
// Cards that cite a view the other agent writes (channels.tsx, guides.tsx, videos.tsx, gaps.tsx, reports.tsx) are forward references.
import type { FlowStep, Phase, Status } from "../config.ts"
import { B, K, Q, T } from "./helpers.ts"

const mark = (step: FlowStep, status: Status): FlowStep => ({ ...step, status })

// ---- The support MCP ----
export const MCP_CHART: Phase[] = [
  {
    head: T("1. Who asks", "1. من يسأل"),
    steps: [
      K("A bot or a person asks the support MCP", "روبوت أو شخص يسأل MCP الدعم", ["One remote server at kun.databayt.org/api/mcp, the same for every asker.", "خادم بعيد واحد على kun.databayt.org/api/mcp، هو نفسه لكل سائل."], "kun#343", "none", "start"),
      K("A Kun app session", "جلسة في تطبيق كُن", ["Claude in the app uses it to answer a school's question from the knowledge base.", "يستعمله Claude في التطبيق ليجيب عن سؤال مدرسة من قاعدة المعرفة."], "kun#343"),
      mark(K("The hogwarts chatbot (ask_kun)", "مساعد hogwarts (ask_kun)", ["Planned: the chatbot gets a tool that asks Kun when its own guides are not enough.", "مخطط: يأخذ المساعد أداة تسأل كُن حين لا تكفيه أدلته."], "hogwarts#600"), "planned"),
      K("The WhatsApp draft and auto lane", "مسار مسودة واتساب والرد الآلي", ["The drafting model looks up the answer here, on masked text.", "يبحث نموذج الصياغة عن الجواب هنا، على نص مقنّع."], "kun#343"),
    ],
  },
  {
    head: T("2. What it offers", "2. ما يقدمه"),
    steps: [
      Q("Is the tool public or private?", "هل الأداة عامة أم خاصة؟", [
        B("public", "عامة", [K("search_kb, find_route, search_code, get_video", "search_kb وfind_route وsearch_code وget_video", ["For every bot: the knowledge base, the page for a task, the code, and the clip.", "لكل روبوت: قاعدة المعرفة وصفحة المهمة والشيفرة والمقطع."], "kun#343")]),
        B("private", "خاصة", [K("list_cases, get_case, open_case", "list_cases وget_case وopen_case", ["For members and for a school's own bot token. The cases come scrubbed.", "للأعضاء ولرمز روبوت المدرسة نفسه. وتأتي الحالات منقّاة."], "kun#343")]),
      ]),
      K("search_kb finds an answer", "search_kb يجد جواباً", ["The live entries of the knowledge base, ranked, with their guide slug.", "مداخل قاعدة المعرفة الحية، مرتبة، مع معرّف دليلها."], "kun#343"),
      K("find_route finds the page", "find_route يجد الصفحة", ["Where in the product a thing is done, so a reply can say where to click.", "أين يُنجز الشيء في المنتج، فيقول الرد أين يُضغط."], "kun#343"),
      K("search_code looks in the product", "search_code يبحث في المنتج", ["Lets an answer say whether a feature exists, so none is invented.", "يتيح للجواب أن يقول هل الميزة موجودة، فلا تُخترع."], "kun#343"),
      K("get_video gives a clip", "get_video يعطي مقطعاً", ["The CDN clip that shows a guide, when one exists.", "مقطع CDN الذي يعرض دليلاً، إن وُجد."], "support/videos.tsx VideosView"),
    ],
  },
  {
    head: T("3. Who may see what", "3. من يرى ماذا"),
    steps: [
      K("A school's token sees only its school", "رمز المدرسة يرى مدرستها فقط", ["Each bot token is bound to one school by its hash. A case of another school is never returned.", "يرتبط رمز كل روبوت بمدرسة واحدة بواسطة بصمته. ولا تُعاد حالة مدرسة أخرى."], "kun#343"),
      K("Cases are scrubbed before they leave", "الحالات تُنقّى قبل أن تخرج", ["Names, numbers and PINs never leave the server, even to a member.", "لا تخرج الأسماء والأرقام وPIN من الخادم، حتى لعضو."], "kun#343"),
      K("The local MCP keeps the private cases", "MCP المحلي يحفظ الحالات الخاصة", ["A second server on this Mac, over stdio, read-only: code search with ripgrep and the full cases.", "خادم ثانٍ على هذا الحاسوب عبر stdio، للقراءة فقط: بحث الشيفرة بـ ripgrep والحالات كاملة."], "kun#284", "none", "end"),
    ],
  },
]

// ---- The five subs ----
export const SUBS_CHART: Phase[] = [
  {
    head: T("1. Desk", "1. المكتب"),
    steps: [
      K("Waiting", "الانتظار", ["The cases that only a person can decide, tightest deadline first.", "الحالات التي لا يقرر فيها إلا شخص، الأقرب موعداً أولاً."], "support/cases.tsx Waiting", "none", "start"),
      K("Open", "المفتوحة", ["Every case not yet closed, with its stage and its deadline.", "كل حالة لم تُغلق، مع مرحلتها وموعدها."], "support/cases.tsx CaseCards"),
      K("Trial", "التجربة", ["The Al-Ibda trial: marks, closes and the gate to autopilot.", "تجربة الإبداع: التقييمات والإغلاقات وبوابة الطيار الآلي."], "support/trial.tsx Trial"),
      K("Jobs", "المهام", ["The support jobs and their health: ingest, deadlines, promote, digest, ledger, bench.", "مهام الدعم وصحتها: الاستقبال والمواعيد والترقية والخلاصة والسجل والمقياس."], "support/lanes.tsx Jobs"),
    ],
  },
  {
    head: T("2. Channels", "2. القنوات"),
    steps: [
      K("WhatsApp", "واتساب", ["The groups Kun reads, whether reading is on, and when it last read.", "المجموعات التي يقرؤها كُن، وهل القراءة تعمل، ومتى قرأ آخر مرة."], "support/reader_status.rs groups_of"),
      K("Chatbot", "المساعد", ["The questions that came through the chatbot door.", "الأسئلة التي جاءت من باب المساعد."], "support/channels.tsx ChannelsView"),
      K("Report and help", "البلاغ والمساعدة", ["The report dialog and the help center, side by side.", "نافذة البلاغ ومركز المساعدة جنباً إلى جنب."], "support/channels.tsx ChannelsView"),
      K("Health", "الصحة", ["Each door as live, off or failing, with its last message and the reason.", "كل باب حياً أو متوقفاً أو فاشلاً، مع آخر رسالة والسبب."], "support/reader_status.rs status_of"),
    ],
  },
  {
    head: T("3. Knowledge", "3. المعرفة"),
    steps: [
      K("Answers", "الإجابات", ["The knowledge entries, live, draft and retired, with a way to retire one.", "مداخل المعرفة، الحية والمسودة والمسحوبة، مع طريقة لسحب مدخل."], "kun#343"),
      K("Guides", "الأدلة", ["The help guides by slug, in Arabic and English.", "أدلة المساعدة بمعرّفاتها، بالعربية والإنجليزية."], "support/guides.tsx GuidesView"),
      K("Videos", "الفيديو", ["Which guide has a clip, and which clip is missing or stale.", "أي دليل له مقطع، وأي مقطع ناقص أو قديم."], "support/videos.tsx VideosView"),
      K("Gaps", "الفجوات", ["The questions with no answer, ranked by how often they came back.", "الأسئلة بلا جواب، مرتبة بعدد مرات عودتها."], "support/gaps.tsx GapsView"),
    ],
  },
  {
    head: T("4. Reports", "4. البلاغات"),
    steps: [
      K("Open reports", "البلاغات المفتوحة", ["The user reports across the databayt repos. You take or reject each one.", "بلاغات المستخدمين عبر مستودعات databayt. تقبل كلاً منها أو ترفضها."], "support/reports.tsx ReportsView"),
      K("Accepted", "المقبولة", ["The reports you said yes to. Only these are worked.", "البلاغات التي وافقت عليها. وهذه وحدها يُعمل عليها."], "support/reports.tsx ReportsView"),
      K("Fixing", "قيد الإصلاح", ["Accepted reports being fixed now, with their commits.", "البلاغات المقبولة التي تُصلح الآن، مع إيداعاتها."], "support/reports.tsx ReportsView"),
    ],
  },
  {
    head: T("5. Incidents", "5. الحوادث"),
    steps: [
      K("Deploy sweep", "فحص النشر", ["Deploys, uptime and spend of every product in one table. Read-only.", "نشر كل منتج وتوفره وتكلفته في جدول واحد. للقراءة فقط."], "kun#341"),
      K("Domains", "النطاقات", ["Expiry, auto-renew, DNS and mail records, each green or red.", "الانتهاء والتجديد التلقائي وDNS وسجلات البريد، كل منها أخضر أو أحمر."], "kun#341"),
      K("Incident", "الحادثة", ["Start a response when production is broken. A rollback waits for your yes.", "ابدأ الاستجابة حين ينكسر الإنتاج. والتراجع ينتظر موافقتك."], "kun#341", "none", "end"),
    ],
  },
]
