// docs/stations/support-detail-more — the dialogs of the support MCP page and the five-parts page (see support-chart-more.ts).
import { d, type StepDetail } from "./support-detail-d.ts"

export const MCP_DETAIL: Record<string, StepDetail> = {
  "A bot or a person asks the support MCP": d(
    ["One server means one set of rules for privacy, instead of a copy in every bot.", "خادم واحد يعني مجموعة قواعد واحدة للخصوصية بدل نسخة في كل روبوت."],
    ["If the server is down the asker gets a plain error and falls back to its own knowledge. Nothing is invented.", "إن تعطل الخادم نال السائل خطأ واضحاً ورجع إلى معرفته. ولا يُخترع شيء."],
    { issues: ["kun#343", "kun#341"] },
  ),
  "A Kun app session": d(
    ["A person in the app already has the cases on screen. Claude with the MCP can answer from the same knowledge the bots use.", "من في التطبيق تظهر أمامه الحالات. ومع MCP يجيب Claude من المعرفة نفسها التي تستعملها الروبوتات."],
    ["A member's session gets the private tools too, but the cases it reads are scrubbed.", "جلسة العضو تأخذ الأدوات الخاصة أيضاً، لكن الحالات التي تقرؤها منقّاة."],
    { issues: ["kun#343", "machine#88"] },
  ),
  "The hogwarts chatbot (ask_kun)": d(
    ["The chatbot knows only its own guides. A tool that asks Kun lets it use the whole knowledge base.", "المساعد لا يعرف إلا أدلته. وأداة تسأل كُن تتيح له قاعدة المعرفة كلها."],
    ["Planned, not built: hogwarts#600 tracks it. Until then the chatbot answers from its guides and hands over what it cannot settle.", "مخطط وغير مبني: يتابعه hogwarts#600. وإلى ذلك الحين يجيب المساعد من أدلته ويسلّم ما لا يحسمه."],
    { issues: ["hogwarts#600"] },
  ),
  "The WhatsApp draft and auto lane": d(
    ["Drafting is where the knowledge matters most. The lane asks the MCP instead of carrying its own copy.", "الصياغة هي حيث تهم المعرفة أكثر. ويسأل المسار الـMCP بدل أن يحمل نسخته."],
    ["If the lookup fails, no draft is written and the case waits for a person.", "إن فشل البحث لم تُكتب مسودة وانتظرت الحالة شخصاً."],
    { page: "support-line-draft", issues: ["kun#343"] },
  ),
  "Is the tool public or private?": d(
    ["A guide may go to any bot. A case belongs to a school, so it needs a member or that school's own token.", "الدليل قد يصل لأي روبوت. والحالة ملك مدرسة، فتحتاج عضواً أو رمز تلك المدرسة نفسه."],
    ["A call without the right token gets the public tools only, and the private ones answer that they are not allowed.", "الطلب بلا الرمز الصحيح يأخذ الأدوات العامة فقط، وتجيب الخاصة بأنها غير مسموحة."],
    { issues: ["kun#343"] },
    ["It decides whether the tool serves any bot or only members and school-bound tokens.", "تقرر هل تخدم الأداة أي روبوت أم الأعضاء ورموز المدارس فقط."],
  ),
  "search_kb, find_route, search_code, get_video": d(
    ["These four hold nothing private: guides, routes, product code and clips. Any bot can have them safely.", "هذه الأربع لا تحمل شيئاً خاصاً: أدلة ومسارات وشيفرة منتج ومقاطع. وتأخذها أي روبوت بأمان."],
    ["An empty result is a normal answer, and the asker is told there was nothing to find.", "النتيجة الفارغة جواب عادي، ويُقال للسائل إنه لم يوجد شيء."],
    { issues: ["kun#343"] },
  ),
  "list_cases, get_case, open_case": d(
    ["Members and school bots need the real cases to help, so these tools exist, behind a token.", "يحتاج الأعضاء وروبوتات المدارس إلى الحالات الحقيقية ليساعدوا، فوُجدت هذه الأدوات خلف رمز."],
    ["A token for school A asking for school B gets a refusal, never the case.", "رمز المدرسة أ حين يسأل عن المدرسة ب يُرفض ولا يرى الحالة."],
    { issues: ["kun#343"] },
  ),
  "search_kb finds an answer": d(
    ["The knowledge base is the line's memory. This is how any reply reaches it.", "قاعدة المعرفة ذاكرة الخط. وبهذا يصل إليها أي رد."],
    ["Only live entries are returned. A retired or draft entry never answers a question.", "تُعاد المداخل الحية فقط. والمسحوب أو المسودة لا يجيب عن سؤال."],
    { page: "support-line-knowledge", issues: ["kun#343"] },
  ),
  "find_route finds the page": d(
    ["A good answer says where to click. Routes change, so the answer asks instead of remembering.", "الجواب الجيد يقول أين تضغط. والمسارات تتغير، فيسأل الجواب ولا يتذكر."],
    ["An unknown task returns nothing, and the reply stays general instead of naming a wrong page.", "المهمة المجهولة لا تعيد شيئاً، ويبقى الرد عاماً بدل أن يسمّي صفحة خطأ."],
    { issues: ["kun#343"] },
  ),
  "search_code looks in the product": d(
    ["It stops an answer from promising a feature the product does not have.", "تمنع الجواب من أن يعد بميزة لا يملكها المنتج."],
    ["The remote one reads the product's public paths. The private source search is the local MCP on the Mac.", "البعيد يقرأ المسارات العامة للمنتج. وبحث المصدر الخاص هو MCP المحلي على الحاسوب."],
    { issues: ["kun#343", "kun#284"] },
  ),
  "get_video gives a clip": d(
    ["Showing is often clearer than telling, especially to a person who does not read well.", "العرض غالباً أوضح من القول، خصوصاً لمن لا يقرأ جيداً."],
    ["A guide with no clip returns none, and the gap shows in the Videos tab.", "الدليل بلا مقطع لا يعيد شيئاً، وتظهر الفجوة في تبويب الفيديو."],
    { code: ["support/videos.tsx VideosView"] },
  ),
  "A school's token sees only its school": d(
    ["A school bot should never read another school's cases. The token is bound to its school, and the server stores only its hash.", "يجب ألا يقرأ روبوت مدرسة حالات مدرسة أخرى. والرمز مرتبط بمدرسته، ولا يخزّن الخادم إلا بصمته."],
    ["A wrong or unknown token is refused. The school is never guessed from the question.", "الرمز الخاطئ أو المجهول يُرفض. ولا تُخمَّن المدرسة من السؤال."],
    { issues: ["kun#343"] },
  ),
  "Cases are scrubbed before they leave": d(
    ["The knowledge is public to a bot but the case is private to a school. Scrubbing keeps names, numbers and PINs on the server.", "المعرفة عامة للروبوت لكن الحالة خاصة بمدرسة. والتنقية تُبقي الأسماء والأرقام وPIN على الخادم."],
    ["A text the scrub cannot clean is withheld, not shortened.", "النص الذي لا تنظفه التنقية يُحجب ولا يُختصر."],
    { issues: ["kun#343"] },
  ),
  "The local MCP keeps the private cases": d(
    ["Source code and the full cases are too private for a remote server. A local server over stdio reaches them without a network.", "الشيفرة والحالات الكاملة أخص من أن تُترك لخادم بعيد. وخادم محلي عبر stdio يصل إليها دون شبكة."],
    ["It runs only on the Mac that holds the files. On another computer its tools are not there.", "يعمل فقط على الحاسوب الذي فيه الملفات. وفي حاسوب آخر لا توجد أدواته."],
    { issues: ["kun#284"] },
  ),
}

export const SUBS_DETAIL: Record<string, StepDetail> = {
  "Waiting": d(
    ["The first tab, because it is the list that needs you.", "أول تبويب، لأنه القائمة التي تحتاجك."],
    ["A case in Waiting shows why it waits. A case with no deadline sorts last.", "تُظهر الحالة في الانتظار سبب انتظارها. والحالة بلا موعد تأتي أخيراً."],
    { code: ["support/view.ts waitingCases"] },
  ),
  "Open": d(
    ["It answers where a case is in the line, which Waiting cannot.", "يجيب أين الحالة في الخط، وهذا ما لا يجيب عنه الانتظار."],
    ["A case stuck at a stage shows its age, and its stage can be pinned from here.", "الحالة العالقة في مرحلة يظهر عمرها، ويمكن تثبيت مرحلتها من هنا."],
    { code: ["support/view.ts openCases"] },
  ),
  "Trial": d(
    ["The trial decides whether support may run itself, so its numbers have their own tab.", "التجربة تقرر هل يعمل الدعم وحده، فلأرقامها تبويبها."],
    ["With too few closed cases it says there is not enough to judge.", "مع حالات مغلقة قليلة تقول إن الأمر لا يكفي للحكم."],
    { code: ["support/trial.rs gate_checks"] },
  ),
  "Jobs": d(
    ["The line runs on jobs. A silent job looks the same as a quiet school, so its health is on screen.", "الخط يعمل بمهام. والمهمة الصامتة تشبه مدرسة هادئة، فصحتها على الشاشة."],
    ["A failed job shows its last error and can be run again from the tab.", "المهمة الفاشلة يظهر آخر خطأ لها ويمكن تشغيلها ثانية من التبويب."],
    { code: ["support/view.ts JOBS"] },
  ),
  "WhatsApp": d(
    ["The reader is the part that breaks quietly, so it has its own tab and its own banner.", "القارئ هو الجزء الذي ينكسر بصمت، فله تبويبه وشريطه."],
    ["When access is refused, the tab says so and shows the way to the Settings pane.", "حين يُرفض الإذن يقول التبويب ذلك ويُظهر الطريق إلى لوحة الإعدادات."],
    { code: ["support/reader_status.rs status_of"] },
  ),
  "Chatbot": d(
    ["What people ask the chatbot is the cheapest map of what the guides miss.", "ما يسأله الناس المساعد أرخص خريطة لما تفوّته الأدلة."],
    ["A door that is switched off shows as off, not as a failure.", "الباب المعطَّل يظهر متوقفاً لا فاشلاً."],
    { code: ["support/channels.tsx ChannelsView"], issues: ["machine#137"] },
  ),
  "Report and help": d(
    ["The report dialog and the help center are the in-app doors, so they share one tab.", "نافذة البلاغ ومركز المساعدة بابان داخل التطبيق، فيتشاركان تبويباً."],
    ["A door with nothing to show says so, instead of an empty page.", "الباب الذي لا شيء فيه يقول ذلك بدل صفحة فارغة."],
    { code: ["support/channels.tsx ChannelsView"], issues: ["machine#137"] },
  ),
  "Health": d(
    ["One table beats four banners: which door is live, which is off, which is failing.", "جدول واحد خير من أربعة أشرطة: أي باب حي وأي باب متوقف وأي باب فاشل."],
    ["A door that is switched off is off, not failing. A failing one shows the reason.", "الباب المعطَّل متوقف لا فاشل. والفاشل يظهر سببه."],
    { code: ["support/reader_status.rs groups_of"] },
  ),
  "Answers": d(
    ["The entries are the memory of the line. Seeing them shows what the bots will say.", "المداخل ذاكرة الخط. ورؤيتها تُظهر ما ستقوله الروبوتات."],
    ["A bad entry can be retired at once from here.", "يمكن سحب المدخل السيئ فوراً من هنا."],
    { code: ["support/view.ts canRetire"] },
  ),
  "Guides": d(
    ["Guides are what a person reads before they ever ask. They deserve a list.", "الأدلة ما يقرؤه الشخص قبل أن يسأل. وهي تستحق قائمة."],
    ["A guide that is missing from the list shows as a gap, not as an error.", "الدليل الغائب عن القائمة يظهر فجوة لا خطأ."],
    { code: ["support/actions.rs support_guides"], issues: ["machine#137"] },
  ),
  "Videos": d(
    ["A clip can be the whole answer. The tab shows which guides have one.", "قد يكون المقطع الجواب كله. والتبويب يُظهر أي الأدلة لها مقطع."],
    ["A stale clip is shown as stale, not hidden.", "المقطع القديم يظهر قديماً ولا يُخفى."],
    { code: ["support/videos.tsx VideosView"], issues: ["machine#137"] },
  ),
  "Gaps": d(
    ["It turns unanswered questions into a to-do list, ordered by how often they came back.", "تحوّل الأسئلة بلا جواب إلى قائمة مهام، مرتبة بعدد عودتها."],
    ["An empty list means every question had an answer, or that the ledger has no cases yet.", "القائمة الفارغة تعني أن لكل سؤال جواباً، أو أن السجل بلا حالات بعد."],
    { code: ["support/gaps.tsx GapsView"], issues: ["machine#137"] },
  ),
  "Open reports": d(
    ["A report is a person telling us something is broken. They are listed so none is forgotten.", "البلاغ شخص يقول لنا إن شيئاً معطل. وتُسرد كلها لئلا يُنسى أحدها."],
    ["Take or reject is a human gate. A rejection closes it as not planned, with a one-line reason.", "القبول أو الرفض بوابة بشرية. والرفض يغلقه بوصفه غير مخطَّط مع سبب في سطر."],
    { code: ["support/reports.tsx ReportsView"], issues: ["machine#137"], page: "order-department-support-reports" },
  ),
  "Accepted": d(
    ["Only an accepted report is worked. This list is what is allowed to be fixed.", "لا يُعمل إلا على بلاغ مقبول. وهذه القائمة ما يُسمح بإصلاحه."],
    ["A report that is not here is not worked, however urgent it looks.", "البلاغ الذي ليس هنا لا يُعمل عليه مهما بدا عاجلاً."],
    { code: ["support/reports.tsx ReportsView"], issues: ["machine#137"] },
  ),
  "Fixing": d(
    ["It shows what is in motion, so you know what is waiting for your yes and what is not.", "تُظهر ما هو قيد العمل، فتعرف ما ينتظر موافقتك وما لا ينتظر."],
    ["A fix that stalls stays here with its commit link, until it is closed with evidence.", "الإصلاح المتعثر يبقى هنا مع رابط إيداعه، حتى يُغلق بدليل."],
    { code: ["support/reports.tsx ReportsView"], issues: ["machine#137"] },
  ),
  "Deploy sweep": d(
    ["One look at every product's deploys, uptime and spend beats opening each.", "نظرة واحدة على نشر كل منتج وتوفره وتكلفته أفضل من فتح كلٍّ منها."],
    ["A red item becomes your question. The sweep itself deploys and changes nothing.", "العنصر الأحمر يصير سؤالاً لك. والفحص نفسه لا ينشر ولا يغيّر شيئاً."],
    { issues: ["kun#341"], page: "order-department-support-incidents-sweep" },
  ),
  "Domains": d(
    ["A lapsed domain takes a school's mail and site with it. A weekly look prevents that.", "النطاق المنتهي يأخذ بريد المدرسة وموقعها معه. ونظرة أسبوعية تمنع ذلك."],
    ["It never renews or buys. It tells you what to renew first, as a question.", "لا يجدّد ولا يشتري. يقول لك ما تجدّده أولاً، بصيغة سؤال."],
    { issues: ["kun#341"], page: "order-department-support-incidents-domain" },
  ),
  "Incident": d(
    ["When production breaks, a school that is down is P0. The response starts with a severity and a diagnosis.", "حين ينكسر الإنتاج تكون المدرسة المتوقفة P0. وتبدأ الاستجابة بدرجة خطورة وتشخيص."],
    ["A rollback or a change to the live product waits for your yes. The postmortem is posted only after it.", "التراجع أو أي تغيير في المنتج الحي ينتظر موافقتك. ولا يُنشر التقرير اللاحق إلا بعدها."],
    { issues: ["kun#341"], page: "order-department-support-incidents-open" },
  ),
}
