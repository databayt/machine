// docs/stations/net-cases — requests the team really sends, each as what is true of it (net-pure.ts `Case`); the walk works out the road.
// Change one when the app's behaviour changes what it shows. net-pure.test.ts checks that together they light every node.
import type { Text } from "../config.ts"
import { CASE, type Case } from "../net-pure.ts"
import { T } from "./helpers.ts"

export interface NetCase {
  id: string
  label: Text
  /** What is sent, or done. */
  say: Text
  of: Case
}

const one = (id: string, label: [string, string], say: [string, string], of: Partial<Case>): NetCase => ({ id, label: T(...label), say: T(...say), of: { ...CASE, ...of } })

export const CASES: NetCase[] = [
  one("post", ["Draft a post", "اكتب منشوراً"], ["“Draft the post for the new school year”", "«اكتب منشور العام الدراسي الجديد»"], { sub: "social", lane: "write" }),
  one("spoken", ["Say it", "قلها"], ["“Make the newsletter shorter”, with Space held", "«اختصر النشرة»، مع الضغط على المسافة"], { door: "hold", sub: "content", lane: "write" }),
  one("picture", ["Launch picture", "صورة الإطلاق"], ["“Make the launch picture”, with the logo attached", "«اصنع صورة الإطلاق»، مع إرفاق الشعار"], { dept: "image", sub: "graphics", lane: "make", uses: ["scene:attach"] }),
  one("ideas", ["Campaign ideas", "أفكار حملة"], ["“What if parents paid on WhatsApp? Give me options”", "«ماذا لو دفع الأهل عبر واتساب؟ أعطني خيارات»"], { sub: "campaigns", lane: "brainstorm" }),
  one("discuss", ["Discuss elsewhere", "نقاش في موقع"], ["“Let's discuss ideas for the newsletter”, which moves to ChatGPT", "«لنناقش أفكاراً للنشرة»، فتنتقل إلى ChatGPT"], { sub: "content", lane: "brainstorm", agent: "seat" }),
  one("codex", ["Ask Codex", "اسأل Codex"], ["“Ask Codex to review the newsletter page”", "«اطلب من Codex مراجعة صفحة النشرة»"], { repo: "kun", lane: "check", agent: "codex" }),
  one("two", ["Two jobs at once", "عملان معاً"], ["“Write the launch post and then design the banner”", "«اكتب منشور الإطلاق ثم صمّم اللافتة»"], { words: "several" }),
  one("free", ["On free", "على المجاني"], ["“/free”, then “make the newsletter shorter”", "«/free» ثم «اختصر النشرة»"], { sub: "content", lane: "write", free: true }),
  one("limit", ["Claude at its limit", "Claude بلغ حدّه"], ["“Make the newsletter shorter”, with no Claude left", "«اختصر النشرة»، ولم يبقَ رصيد في Claude"], { sub: "content", lane: "write", claude: "limit" }),
  one("mid", ["Limit in the middle", "الحد في المنتصف"], ["A long answer, and the limit comes halfway", "إجابة طويلة، ويبلغ الحد في منتصفها"], { lane: "write", claude: "mid" }),
  one("fix", ["Fix a bug", "إصلاح عطل"], ["“The attendance page is broken”", "«صفحة الحضور معطلة»"], { dept: "tech", repo: "hogwarts", sub: "web", block: "attendance", lane: "fix" }),
  one("build", ["Build a page", "بناء صفحة"], ["“Add a print button to the report page” @page.tsx", "«أضف زر طباعة لصفحة التقرير» @page.tsx"], { dept: "tech", repo: "hogwarts", sub: "web", block: "exams", lane: "build", uses: ["write:at"] }),
  one("check", ["Is it ready?", "هل هو جاهز؟"], ["“Review the booking block”", "«راجع بلوك الحجز»"], { dept: "tech", repo: "mkan", sub: "quality", block: "booking", lane: "check" }),
  one("ship", ["Ship it", "انشرها"], ["“Deploy mkan and watch it”, by voice", "«انشر مكان وراقبه»، بالصوت"], { door: "hold", dept: "tech", repo: "mkan", sub: "infra", lane: "operate" }),
  one("account", ["Open an account", "فتح حساب"], ["“Create an official ElevenLabs account”, in Video", "«أنشئ حساباً رسمياً في ElevenLabs»، في الفيديو"], { dept: "video", sub: "production", repo: "kun", lane: "account" }),
  one("explain", ["Why did it fail?", "لماذا فشل؟"], ["“Explain why the build failed”", "«اشرح لماذا فشل البناء»"], { dept: "tech", repo: "kun", lane: "explain" }),
  one("skill", ["A typed /skill", "مهارة مكتوبة"], ["“/check”, sent as it is", "«/check» كما هي"], { dept: "tech", repo: "kun", lane: null, words: "skill" }),
  one("refused", ["Private, on Codex", "خاص على Codex"], ["“Ask Codex to fix the login”, in Technology", "«اطلب من Codex إصلاح الدخول»، في التقنية"], { dept: "tech", repo: "hogwarts", lane: "fix", agent: "codex" }),
  one("wait", ["Private, at limit", "خاص والحد بلغ"], ["“Fix the login”, in Technology, with no Claude left", "«أصلح الدخول»، في التقنية، ولم يبقَ رصيد"], { dept: "tech", repo: "hogwarts", lane: "fix", claude: "limit" }),
  one("overnight", ["Long, on free", "طويل على المجاني"], ["A goal that runs overnight in the catalog", "هدف يعمل طوال الليل في الكتالوج"], { dept: "rnd", repo: "catalog", sub: "curriculum", lane: null, free: true, long: true }),
  one("longown", ["Long, private", "طويل وخاص"], ["A long goal in Technology: your own Claude runs it", "هدف طويل في التقنية: ينفّذه Claude الخاص بك"], { dept: "tech", repo: "kun", sub: "desktop", lane: null, long: true }),
  one("loose", ["Two words", "كلمتان"], ["“Fix it”", "«أصلحه»"], { dept: "rnd", sub: "product", words: "loose", lane: "fix" }),
  one("offline", ["Haiku is down", "Haiku لا يجيب"], ["“Look into it”, and Haiku cannot answer", "«انظر في الأمر»، ولا يجيب Haiku"], { dept: "rnd", sub: "product", words: "loose", lane: null, haiku: false }),
  one("compare", ["Research", "بحث"], ["“What do other school systems charge?”", "«كم تتقاضى أنظمة المدارس الأخرى؟»"], { dept: "rnd", sub: "research", lane: "research", laneRead: true }),
  one("quote", ["Quote a school", "تسعير مدرسة"], ["“Plan the quote for this school”, refined first", "«خطّط لعرض هذه المدرسة»، بعد التحسين"], { dept: "sales", sub: "deals", lane: "plan", uses: ["write:refine"] }),
  one("record", ["Client record", "سجل عميل"], ["“Write the follow-up for this school”, with its record", "«اكتب المتابعة لهذه المدرسة»، مع سجلها"], { dept: "sales", sub: "outreach", lane: "write", record: true }),
  one("stopped", ["Record, elsewhere", "سجل في مكان آخر"], ["The same record, with a chat site picked", "السجل نفسه، مع اختيار موقع محادثة"], { dept: "sales", sub: "outreach", lane: "write", record: true, agent: "seat" }),
  one("reply", ["Yes, go on", "نعم، أكمل"], ["A reply in a running chat", "رد في محادثة جارية"], { dept: "support", sub: "desk", repo: "hogwarts", first: false, lane: "fix" }),
  one("ask", ["What is open?", "ما المفتوح؟"], ["“Which cases are open today?”", "«ما الحالات المفتوحة اليوم؟»"], { dept: "support", sub: "desk", lane: "ask" }),
  one("option", ["Tap an option", "لمس خيار"], ["One of the three on the home screen", "أحد الخيارات الثلاثة في الشاشة الرئيسية"], { dept: "business", sub: "rhythm", door: "option" }),
  one("placed", ["The gate is sure", "البوابة متأكدة"], ["Words that name a ready request of Business", "كلمات تسمّي طلباً جاهزاً في الأعمال"], { dept: "business", sub: "vision", words: "placed", lane: "plan" }),
  one("film", ["New film", "فيلم جديد"], ["The New tab: format, voice and market picked", "تبويب «جديد»: الصيغة والصوت والسوق"], { dept: "video", sub: "production", door: "newtab" }),
  one("versions", ["Three versions", "ثلاث نسخ"], ["“Make three versions of the clip”, with Workflow picked", "«اصنع ثلاث نسخ من المقطع»، مع اختيار سير العمل"], { dept: "video", sub: "edit", lane: "make", route: "workflow" }),
  one("stage", ["A film stage", "مرحلة فيلم"], ["“Make the opening shorter”, in the stage's chat", "«اختصر الافتتاح»، في محادثة المرحلة"], { dept: "video", sub: "script", door: "stage", lane: null }),
  one("haiku", ["On Haiku", "على Haiku"], ["“/model haiku”, then “what does this repo do?”", "«/model haiku» ثم «ماذا يفعل هذا المستودع؟»"], { dept: "rnd", repo: "codebase", lane: "explain", model: "haiku", effort: "low" }),
  one("talk", ["Small talk", "حديث عابر"], ["“Hi, how are you?”", "«مرحباً، كيف حالك؟»"], { words: "talk", lane: null }),
  one("live", ["Live talk", "محادثة صوتية"], ["You tap the waveform and talk", "تلمس الموجة وتتكلم"], { door: "live", lane: null }),
  one("status", ["A command", "أمر"], ["“/status”", "تكتب «/status»"], { door: "command", lane: null }),
]
