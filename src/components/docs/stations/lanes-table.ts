// docs/stations/lanes-table — the lanes a chat request can take, as the guide shows them: what you say, what runs it, with what, in which
// steps. The models follow kun's table (kun#475, departments/_shared/intents.json; net-pure.test.ts).
import type { Text } from "../config.ts"
import { T } from "./helpers.ts"

export interface Lane {
  id: string
  label: Text
  says: Text
  /** The model and whether it may change things. */
  runs: Text
  /** Ids of MAP_TOOLS. */
  tools: string[]
  flow: Text
}

export const MAP_TOOLS: { id: string; label: Text }[] = [
  { id: "knowledge", label: T("memory and docs", "الذاكرة والوثائق") },
  { id: "github", label: T("GitHub and jobs", "GitHub والمهام") },
  { id: "code", label: T("the repo's code", "كود المستودع") },
  { id: "web", label: T("the web", "الإنترنت") },
  { id: "seats", label: T("other chat models", "نماذج محادثة أخرى") },
  { id: "browser", label: T("browser and logs", "المتصفح والسجلات") },
  { id: "database", label: T("database", "قاعدة البيانات") },
  { id: "tests", label: T("diff and tests", "الفرق والاختبارات") },
  { id: "crm", label: T("brand kit and CRM", "الهوية وسجل العملاء") },
  { id: "media", label: T("image and video", "الصورة والفيديو") },
  { id: "deploy", label: T("deploy and watch", "النشر والمراقبة") },
]

const lane = (id: string, label: [string, string], says: [string, string], runs: [string, string], tools: string[], flow: [string, string]): Lane => ({
  id,
  label: T(...label),
  says: T(...says),
  runs: T(...runs),
  tools,
  flow: T(...flow),
})

export const LANES: Lane[] = [
  lane("ask", ["Ask", "سؤال"], ["“What is open today?” “Did the deploy pass?” “Who has this school?”", "«ما المفتوح اليوم؟» «هل نجح النشر؟» «من يتولى هذه المدرسة؟»"], ["Sonnet, low effort. Reads only.", "Sonnet بجهد منخفض. يقرأ فقط."], ["knowledge", "github"], ["Look it up, answer with where it came from.", "يبحث، ثم يجيب ويذكر المصدر."]),
  lane("explain", ["Explain", "شرح"], ["“How does the gate work?” “Why did this happen?”", "«كيف تعمل البوابة؟» «لماذا حدث هذا؟»"], ["Sonnet, medium effort. Reads only.", "Sonnet بجهد متوسط. يقرأ فقط."], ["code", "knowledge"], ["Read, explain in plain words, draw it when a drawing helps.", "يقرأ، ثم يشرح بكلمات بسيطة، ويرسم إن أفاد الرسم."]),
  lane("brainstorm", ["Brainstorm", "عصف ذهني"], ["“What if we…?” “Give me options.” “Should we…?”", "«ماذا لو…؟» «أعطني خيارات.» «هل ينبغي أن…؟»"], ["Opus, high effort. Reads only.", "Opus بجهد عالٍ. يقرأ فقط."], ["knowledge", "web", "seats"], ["Question the goal, give several options and one recommendation. “Build it” hands over to Build.", "يناقش الهدف، ويعرض خيارات وتوصية واحدة. وزر «نفّذها» ينقلها إلى البناء."]),
  lane("plan", ["Plan", "تخطيط"], ["“How should we do this?” “Plan the quarter.” “Quote this school.”", "«كيف ننجز هذا؟» «خطّط للربع.» «سعّر هذه المدرسة.»"], ["Opus, high effort. Plan mode.", "Opus بجهد عالٍ. وضع التخطيط."], ["code", "knowledge"], ["Write the plan. Nothing changes until you press Accept.", "يكتب الخطة. ولا يتغير شيء حتى تضغط «اعتمد»."]),
  lane("build", ["Build", "بناء"], ["“Add a button.” “Create the page.” “Build the report.”", "«أضف زراً.» «أنشئ الصفحة.» «ابنِ التقرير.»"], ["Opus, medium effort. Plans first; changes after you accept.", "Opus بجهد متوسط. يخطط أولاً، ويغيّر بعد اعتمادك."], ["code", "database", "tests"], ["Plan, you accept, build, check, record it on an issue.", "يخطط، فتعتمد، فيبني ويتحقق ويسجّل ذلك على قضية."]),
  lane("fix", ["Fix", "إصلاح"], ["“It is broken.” “This error.” A screenshot or a user's report.", "«تعطّل.» «هذا الخطأ.» لقطة شاشة أو بلاغ مستخدم."], ["Opus, medium effort. May change.", "Opus بجهد متوسط. يستطيع التعديل."], ["browser", "database", "code", "tests"], ["Reproduce it, find the cause, fix it, prove it is fixed.", "يعيد إنتاج العطل، ويجد السبب، ويصلحه، ويثبت أنه انصلح."]),
  lane("check", ["Check", "مراجعة"], ["“Review this.” “QA the block.” “Is it ready?”", "«راجع هذا.» «افحص البلوك.» «هل هو جاهز؟»"], ["Opus, medium effort. Reads only.", "Opus بجهد متوسط. يقرأ فقط."], ["tests", "browser", "code"], ["List the findings by weight. Change nothing.", "يرتّب الملاحظات حسب أهميتها. ولا يغيّر شيئاً."]),
  lane("research", ["Research", "بحث"], ["“Compare the competitors.” “Find tenders.” “What do others do?”", "«قارن المنافسين.» «ابحث عن مناقصات.» «ماذا يفعل غيرنا؟»"], ["Sonnet, low effort. Reads only.", "Sonnet بجهد منخفض. يقرأ فقط."], ["web", "seats"], ["Gather, cite, sum up.", "يجمع ويذكر المصادر ويلخّص."]),
  lane("write", ["Write", "كتابة"], ["“Draft a post.” “Reply to the parent.” “Write the proposal.”", "«اكتب منشوراً.» «ردّ على ولي الأمر.» «اكتب العرض.»"], ["Sonnet, medium effort.", "Sonnet بجهد متوسط."], ["crm", "knowledge"], ["Write a draft. A person sends it.", "يكتب مسودة. ويرسلها إنسان."]),
  lane("make", ["Make", "إنتاج"], ["“A picture.” “The launch film.” “Screenshots.”", "«صورة.» «فيلم الإطلاق.» «لقطات شاشة.»"], ["Opus, medium effort. May change.", "Opus بجهد متوسط. يستطيع التعديل."], ["media", "crm"], ["Brief, make, a person approves.", "موجز، ثم إنتاج، ثم يوافق إنسان."]),
  lane("account", ["Account", "حساب"], ["“Create an account with this service.” “Sign us up.” “Get the API key.”", "«أنشئ حساباً في هذه الخدمة.» «سجّلنا فيها.» «أحضر مفتاح API.»"], ["Opus, medium effort. May change.", "Opus بجهد متوسط. يستطيع التعديل."], ["browser", "knowledge"], ["Look for an existing one, sign up, stop only where a person must act, prove the key works.", "يبحث عن حساب موجود، ثم يسجّل، ولا يتوقف إلا حيث يلزم إنسان، ثم يثبت أن المفتاح يعمل."]),
  lane("operate", ["Operate", "تشغيل"], ["“Ship it.” “Run the job.” “Release.”", "«انشرها.» «شغّل المهمة.» «أصدر النسخة.»"], ["Opus, medium effort. May change.", "Opus بجهد متوسط. يستطيع التعديل."], ["deploy", "github"], ["Dry run, your yes, do it, check it.", "تجربة جافة، ثم موافقتك، ثم التنفيذ، ثم التحقق."]),
  lane("chat", ["Small talk", "حديث عابر"], ["“Hi.” “Thank you.”", "«مرحبا.» «شكراً.»"], ["The small model, Haiku.", "النموذج الصغير Haiku."], [], ["Answer. No agent starts.", "يرد، ولا يبدأ أي وكيل."]),
]

/** The layers a request passes before it lands on a lane, as the map's middle column. */
export const LAYERS: { id: string; label: Text; reads: Text }[] = [
  { id: "door", label: T("Door", "الباب"), reads: T("Typed, spoken, a tapped option, a /command, a task or a film stage. A command, formula or stage already names the lane.", "كتابة أو صوت أو خيار تلمسه أو أمر أو مهمة أو مرحلة فيلم. والأمر أو الصيغة أو المرحلة تسمّي المسار وحدها.") },
  { id: "controls", label: T("Controls", "الاختيارات"), reads: T("Department, sub-department, repo, block, tab choices, attachments and model picks. They narrow the likely lanes.", "القسم وفرعه والمستودع والبلوك والتبويبات والمرفقات والنموذج. وهي تضيّق المسارات المحتملة.") },
  { id: "words", label: T("Words", "الكلمات"), reads: T("The text or the transcript, Arabic or English: a question or an order, trigger phrases, error text, @mentions. They score the lanes.", "النص أو تفريغ الصوت بالعربية أو الإنجليزية: سؤال أم أمر، والعبارات الدالة، ونص الخطأ، والإشارات بـ@. وهي تمنح كل مسار درجته.") },
  { id: "reader", label: T("Reader", "القارئ"), reads: T("Only when the words do not settle it: Haiku, or the small model on this computer, names the lane or says it is unsure.", "فقط حين لا تحسم الكلمات: يسمّي Haiku، أو النموذج الصغير على هذا الجهاز، المسار أو يقول إنه غير متأكد.") },
  { id: "you", label: T("You choose", "أنت تختار"), reads: T("Still unsure: two or three lanes are offered under the reply, and your pick is remembered.", "إن بقي الشك يُعرض مساران أو ثلاثة تحت الرد، ويُحفظ اختيارك.") },
  { id: "arrange", label: T("Arrangement", "الترتيب"), reads: T("The lane fills what is still open: the route, the model, the tools and the steps.", "يملأ المسار ما بقي مفتوحاً: الطريقة والنموذج والأدوات والخطوات.") },
]
