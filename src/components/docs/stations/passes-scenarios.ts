// docs/stations/passes-scenarios — one message each: the passes it goes through and the places it reaches, read from the send path
// (chat/chat-submit.ts, chat/chat-route.ts, chat/use-chat-send.ts, gate/prepare.rs, front/stage.rs, chat/ask.rs). It assumes Settings as
// they ship: the reader on Haiku, Fallback on Auto, Claude chosen. passes-pure.test.ts holds each one to the rules of the code.
import type { Text } from "../config.ts"
import { T } from "./helpers.ts"
import type { NetId, PassId } from "./passes-table.ts"

export interface Scenario {
  id: string
  label: Text
  /** What you send. */
  say: Text
  /** The passes that run, each with the places it reaches (none: plain code on this computer). */
  on: Partial<Record<PassId, NetId[]>>
  /** What decides it, and how it ends. */
  ends: Text
}

type On = Scenario["on"]
const scene = (id: string, label: [string, string], say: [string, string], ends: [string, string], on: On): Scenario => ({ id, label: T(...label), say: T(...say), ends: T(...ends), on })

/** A first message, as far as the gate. */
const FIRST: On = { privacy: [], formula: [], target: [], gate: [] }
/** From the prompt to the answer, on your own Claude. */
const TO_CLAUDE: On = { lane: [], prompt: [], ledger: ["ledger"], data: [], setup: [], run: ["claude"], next: ["small", "claude"] }
const OPEN: On = { ...FIRST, reader: ["front"], ...TO_CLAUDE }
const without = (on: On, ...ids: PassId[]): On => Object.fromEntries(Object.entries(on).filter(([id]) => !ids.includes(id as PassId)))

export const SCENARIOS: Scenario[] = [
  scene("open", ["Normal request", "طلب عادي"], ["“make the newsletter shorter”", "«اختصر النشرة البريدية»"], ["The gate finds the department but no formula, so Haiku reads it too. Then Claude runs it.", "تجد البوابة القسم بلا صيغة، فيقرؤها Haiku أيضاً. ثم ينفّذها Claude."], OPEN),
  scene("placed", ["Gate is sure", "البوابة متأكدة"], ["Words that name both a department and one of its formulas.", "كلمات تسمّي قسماً وإحدى صيغه معاً."], ["Nothing is left open, so no reader is asked and nobody waits. The lane is only named: the formula keeps its own route.", "لم يبق شيء مفتوح، فلا يُسأل أي قارئ ولا ينتظر أحد. ويُسمّى المسار فقط، وتحتفظ الصيغة بطريقتها."], { ...FIRST, ...TO_CLAUDE }),
  scene("loose", ["Few words", "كلمات قليلة"], ["“fix it”", "«أصلحه»"], ["Haiku decides and writes the brief in the same wait. Your own words stay inside the brief.", "يقرر Haiku ويكتب الموجز في الانتظار نفسه. وتبقى كلماتك داخل الموجز."], { ...OPEN, brief: ["front"] }),
  scene("offline", ["Haiku is down", "Haiku لا يعمل"], ["“fix it”, while Haiku cannot answer", "«أصلحه»، وHaiku لا يستطيع الإجابة"], ["The small model here decides, when it is installed. It writes no brief, so Sonnet does, on your own Claude.", "يقرر النموذج الصغير هنا إن كان مثبتاً. ولا يكتب موجزاً، فيكتبه Sonnet على Claude الخاص بك."], { ...OPEN, reader: ["front", "small"], brief: ["claude"] }),
  scene("talk", ["Small talk", "حديث عابر"], ["“hi, how are you?”", "«مرحبا، كيف حالك؟»"], ["The reader answers it. No agent starts, and your next message is a first message again.", "يجيب القارئ. ولا يبدأ أي وكيل، وتبقى رسالتك التالية رسالة أولى."], { ...FIRST, reader: ["front"], ledger: ["ledger"], next: ["small", "claude"] }),
  scene("several", ["Several jobs", "عدة أعمال"], ["“write the launch post and then design the banner”, in Marketing", "«اكتب منشور الإطلاق ثم صمم اللافتة»، في التسويق"], ["The split card opens in place of a run. Press Open and the steps become GitHub issues.", "تظهر بطاقة التقسيم بدل التشغيل. وبعد الضغط على «افتح» تصير الخطوات قضايا في GitHub."], { ...FIRST, reader: ["front"], split: ["front", "github"], ledger: ["ledger"] }),
  scene("formula", ["Ready request", "طلب جاهز"], ["A sentence that matches one of the department's ready requests.", "جملة تطابق أحد الطلبات الجاهزة في القسم."], ["The app asks for what is missing, then runs it. The gate only records it: no reader, lane or new prompt.", "يسأل التطبيق عمّا ينقص ثم يشغّله. والبوابة تسجّله فقط: بلا قارئ ولا مسار ولا صياغة جديدة."], { ...without({ ...FIRST, ...TO_CLAUDE }, "target", "lane", "prompt") }),
  scene("reply", ["A reply", "ردّ"], ["“yes, go on”, in a running chat", "«نعم، تابع» في محادثة جارية"], ["The department, route and lane stay as the first message set them. The words are corrected and recorded.", "يبقى القسم والطريقة والمسار كما حددتها الرسالة الأولى. وتُصحَّح الكلمات وتُسجَّل."], { privacy: [], gate: [], ledger: ["ledger"], data: [], setup: [], run: ["claude"], next: ["small", "claude"] }),
  scene("command", ["A /command", "أمر"], ["“/status”", "الأمر «/status»"], ["Answered in the app. No model runs and no words leave. /ask, /image and the tool commands do start a model.", "يُجاب داخل التطبيق. لا يعمل نموذج ولا تخرج كلمة. أما /ask و/image وأوامر الأدوات فتشغّل نموذجاً."], { privacy: [], command: [] }),
  scene("voice", ["You speak", "تتكلم"], ["“make the newsletter shorter”, with the microphone", "«اختصر النشرة البريدية»، بالميكروفون"], ["The same as a typed request, with a pass at each end. Haiku's clean-up is skipped in a private department.", "مثل الطلب المكتوب مع خطوة في كل طرف. ويُتجاوز تصحيح Haiku في الأقسام الخاصة."], { ...OPEN, dictation: ["whisper", "claude"], aloud: [] }),
  scene("agent", ["Name an agent", "تسمية وكيل"], ["“ask Codex to review the newsletter”", "«اطلب من codex يراجع النشرة البريدية»"], ["The chat moves to Codex and stays there. The reader is skipped: it only reads for Kun. In a private department Codex is refused at the data check.", "تنتقل المحادثة إلى Codex وتبقى معه. ويُتجاوز القارئ لأنه يقرأ لكُن فقط. وفي القسم الخاص يُرفض Codex عند فحص البيانات."], { ...FIRST, ...TO_CLAUDE, run: ["agent"] }),
  scene("seat", ["Discuss or search", "نقاش أو بحث"], ["“let's discuss ideas for the newsletter”", "«خلينا نفكر في أفكار للنشرة البريدية»"], ["The words pick a signed-in site for this chat: discuss goes to ChatGPT, research to Perplexity. “Build it” hands over to Claude.", "تختار الكلمات موقعاً مسجلاً لهذه المحادثة: النقاش إلى ChatGPT والبحث إلى Perplexity. و«نفذها» تسلّمها إلى Claude."], { ...FIRST, ...TO_CLAUDE, run: ["seat"] }),
  scene("record", ["Client record", "سجل عميل"], ["“write a follow-up for this school”, with a CRM record attached", "«اكتب متابعة لهذه المدرسة» مع سجل عميل مرفق"], ["The chat turns private and runs only on your own Claude. The readers get your words without the record.", "تصير المحادثة خاصة وتعمل على Claude الخاص بك فقط. ويصل القرّاءَ كلامُك دون السجل."], without(OPEN, "next")),
  scene("stop", ["Private, elsewhere", "خاص لغير Claude"], ["The same record, with Codex or a chat site picked", "السجل نفسه، مع اختيار Codex أو موقع محادثة"], ["It stops before anything starts. Nothing leaves, and the app says why.", "تتوقف قبل أن يبدأ شيء. لا يخرج شيء، ويقول التطبيق السبب."], { privacy: [] }),
  scene("limit", ["Claude at its limit", "Claude بلغ حده"], ["“make the newsletter shorter”, with no Claude left", "«اختصر النشرة البريدية» وقد نفد رصيد Claude"], ["Each rung is tried once: free routes, other agents, then chat sites. A note says where it ran. Ask and Off stop here.", "تُجرَّب كل درجة مرة: المجاني ثم الوكلاء ثم مواقع المحادثة. وتقول ملاحظة أين عمل. و«اسأل» و«إيقاف» يتوقفان هنا."], { ...OPEN, fallback: ["free", "agent", "seat"], next: ["small"] }),
  scene("wait", ["Private, at limit", "خاص عند الحد"], ["A client record, or Tech, Sales, Support or Business work, with no Claude left", "سجل عميل، أو عمل في التقنية أو المبيعات أو الدعم أو الأعمال، وقد نفد رصيد Claude"], ["Private work never moves. It waits for your own Claude and says so.", "العمل الخاص لا ينتقل أبداً. ينتظر Claude الخاص بك ويقول ذلك."], { ...without(OPEN, "next"), fallback: [] }),
  scene("free", ["Free model picked", "نموذج مجاني"], ["“make the newsletter shorter”, with a free route chosen in Settings", "طلب عادي مع مسار مجاني مختار في الإعدادات"], ["Your pick runs it. Only the small model here guesses the next message. A private department is refused.", "ينفّذه اختيارك. والنموذج الصغير هنا وحده يخمّن التالية. ويُرفض القسم الخاص."], { ...OPEN, run: ["free"], next: ["small"] }),
  scene("stage", ["A film stage", "مرحلة فيلم"], ["“make the opening shorter”, in a stage's chat", "«اجعل البداية أقصر» في محادثة مرحلة"], ["The stage already says what the work is, so the gate is not used. The first reply carries the stage's own formula.", "المرحلة تحدد العمل، فلا تُستعمل البوابة. ويحمل أول ردّ صيغة المرحلة نفسها."], { privacy: [], data: [], setup: [], run: ["claude"] }),
]
