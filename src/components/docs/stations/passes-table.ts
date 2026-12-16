// docs/stations/passes-table — every pass a chat message can go through, in the order the code runs them, and every place its words can
// reach. The scenarios that light them are in passes-scenarios.ts; change a step of the send path: change it here.
import type { Text } from "../config.ts"
import { T } from "./helpers.ts"

export type NetId = "whisper" | "small" | "front" | "ledger" | "claude" | "agent" | "seat" | "free" | "github"
export type PassId =
  | "dictation" | "privacy" | "command" | "formula" | "target" | "gate" | "reader" | "split" | "brief" | "lane" | "prompt" | "ledger"
  | "data" | "setup" | "run" | "fallback" | "aloud" | "next"

export interface Net {
  id: NetId
  label: Text
  /** What goes there. */
  gets: Text
  /** True when the words stay on this computer. */
  local: boolean
  code: string
}

const net = (id: NetId, local: boolean, label: [string, string], gets: [string, string], code: string): Net => ({ id, local, label: T(...label), gets: T(...gets), code })

/** Where words can go. A pass that is plain code on this computer reaches none of these. */
export const NETS: Net[] = [
  net("whisper", true, ["Whisper, here", "Whisper، هنا"], ["Whisper, on this computer: your recorded voice.", "Whisper على هذا الجهاز: صوتك المسجَّل."], "voice/actions.ts transcribe"),
  net("small", true, ["Small model, here", "النموذج الصغير، هنا"], ["The 2B model, on this computer: a first message when Haiku cannot answer, and the next-message guess.", "نموذج 2B على هذا الجهاز: الرسالة الأولى حين لا يجيب Haiku، وتخمين الرسالة التالية."], "ondevice/actions.ts localCall"),
  net("front", false, ["kun: Haiku", "كُن: Haiku"], ["kun's server, then Haiku: a first message the gate left open, with secrets taken out.", "خادم كُن ثم Haiku: الرسالة الأولى التي تركتها البوابة مفتوحة، بعد حذف الأسرار."], "front/actions.ts frontCall"),
  net("ledger", false, ["kun: ledger", "كُن: السجل"], ["kun's server: your words and the prompt made from them, with secrets taken out.", "خادم كُن: كلماتك والطلب المبني منها، بعد حذف الأسرار."], "gate/sync.rs upload_of"),
  net("claude", false, ["Your Claude", "Claude الخاص بك"], ["Anthropic, through Claude Code on your own sign-in: the prompt, the chat and the files it reads.", "Anthropic عبر Claude Code بتسجيل دخولك: الطلب والمحادثة والملفات التي يقرؤها."], "chat/run.rs run_job"),
  net("agent", false, ["Another agent", "وكيل آخر"], ["Codex, opencode, Antigravity or Hermes, on its own sign-in: the prompt and the files it reads.", "Codex أو opencode أو Antigravity أو Hermes بتسجيل دخوله: الطلب والملفات التي يقرؤها."], "chat/target-pure.ts mentionTarget"),
  net("seat", false, ["Chat site", "موقع محادثة"], ["ChatGPT, DeepSeek, Perplexity and others, signed in inside the app: text only, no files.", "ChatGPT وDeepSeek وPerplexity وغيرها، بدخولك داخل التطبيق: نص فقط بلا ملفات."], "chat/seat_brief.rs seat_text"),
  net("free", false, ["Free route", "مسار مجاني"], ["OmniRoute, NVIDIA or OpenRouter, through a proxy on this computer: a free provider can read what it gets.", "OmniRoute أو NVIDIA أو OpenRouter عبر وسيط على هذا الجهاز: والمزوّد المجاني يستطيع قراءة ما يصله."], "model/config.rs FALLBACK_ORDER"),
  net("github", false, ["GitHub", "GitHub"], ["GitHub: the steps of a split request, as issues, only after you press the button.", "GitHub: خطوات الطلب المقسَّم كقضايا، بعد أن تضغط الزر فقط."], "gabriel/actions.ts gabrielOpen"),
]

export interface Pass {
  id: PassId
  label: Text
  /** What it does when it runs. */
  does: Text
  /** When it runs, so a dark pass explains itself. */
  when: Text
  code: string
}

const pass = (id: PassId, label: [string, string], does: [string, string], when: [string, string], code: string): Pass => ({ id, label: T(...label), does: T(...does), when: T(...when), code })

/** In the order the code runs them. */
export const PASSES: Pass[] = [
  pass("dictation", ["Dictation", "الإملاء"], ["Turns speech into text here, then Haiku fixes what was heard wrong.", "يحوّل الكلام إلى نص هنا، ثم يصحح Haiku ما سُمع خطأً."], ["Only when you speak.", "فقط حين تتكلم."], "voice/actions.ts voiceClean"),
  pass("privacy", ["Privacy stop", "حاجز الخصوصية"], ["Stops a private chat from going to another agent or a chat site.", "يمنع المحادثة الخاصة من الذهاب إلى وكيل آخر أو موقع محادثة."], ["On every message.", "في كل رسالة."], "chat/private-pure.ts privacyStop"),
  pass("command", ["/command", "/أمر"], ["Answers a chat command in the app.", "يجيب عن أمر المحادثة داخل التطبيق."], ["Only when the message starts with one of the chat's own commands.", "فقط حين تبدأ الرسالة بأحد أوامر المحادثة."], "chat/command-parse.ts parseCommand"),
  pass("formula", ["Formula match", "مطابقة الصيغة"], ["Looks for a ready request of the department. A match starts it and asks for what is missing.", "يبحث عن طلب جاهز في القسم. وعند التطابق يبدؤه ويسأل عمّا ينقص."], ["Only on the first typed or spoken message of a chat.", "فقط في أول رسالة مكتوبة أو منطوقة في المحادثة."], "pack/actions.ts matchText"),
  pass("target", ["Who answers", "من يجيب"], ["Reads an agent's name, or words like discuss and research, and picks who runs it.", "يقرأ اسم وكيل أو كلمات مثل ناقش وابحث، ويختار من ينفّذ."], ["Only on a first message that is not a ready request.", "فقط في رسالة أولى ليست طلباً جاهزاً."], "chat/seat-route-pure.ts routeBySeat"),
  pass("gate", ["Gate", "البوابة"], ["Corrects the words. On a first message it also scores the departments and picks the route.", "تصحح الكلمات. وفي الرسالة الأولى تقيّم الأقسام وتختار المسار أيضاً."], ["On every message except commands, tasks and film stages.", "في كل رسالة ما عدا الأوامر والمهام ومراحل الأفلام."], "gate/prepare.rs run"),
  pass("reader", ["First reader", "القارئ الأول"], ["Reads what the gate left open: answer it, split it, or name the department and route.", "يقرأ ما تركته البوابة مفتوحاً: يجيب أو يقسّم أو يسمّي القسم والمسار."], ["Only on a first message to Kun when the gate did not find both a department and a formula.", "فقط في رسالة أولى إلى كُن لم تجد لها البوابة قسماً وصيغة معاً."], "front/stage.rs gate_left_open"),
  pass("split", ["Split card", "بطاقة التقسيم"], ["Shows the steps of a big request. Nothing opens until you press.", "تعرض خطوات الطلب الكبير. ولا يُفتح شيء حتى تضغط."], ["Only when the reader sees several jobs, in a department whose data is our own.", "فقط حين يرى القارئ عدة أعمال، في قسم بياناته ملك لنا."], "gabriel/actions.ts gabrielPlan"),
  pass("brief", ["Brief", "الموجز"], ["Turns few or vague words into a clear task, and keeps your own words inside it.", "يجعل الكلمات القليلة أو الغامضة مهمة واضحة، ويبقي كلماتك داخلها."], ["Only when the text is loose: under 3 words, or no department found.", "فقط حين يكون النص فضفاضاً: أقل من 3 كلمات أو بلا قسم."], "front/stage.rs brief_text"),
  pass("lane", ["Lane", "المسار"], ["Names what you want (ask, fix, plan and so on) and fills the route and model still open.", "يسمّي ما تريد (سؤال أو إصلاح أو تخطيط…) ويملأ الطريقة والنموذج إن بقيا مفتوحين."], ["Only on a first message that goes on to a run.", "فقط في رسالة أولى تمضي إلى التشغيل."], "gate/lanes.rs classify"),
  pass("prompt", ["Prompt", "صياغة الطلب"], ["Writes the prompt for the department lead under its headings.", "يكتب الطلب لقائد القسم تحت عناوينه."], ["Only on a first message that goes on to a run. A reply goes as you typed it, corrected.", "فقط في رسالة أولى تمضي إلى التشغيل. والردّ يذهب كما كتبته بعد التصحيح."], "gate/enhance.rs enhance"),
  pass("ledger", ["Ledger", "السجل"], ["Writes one line here, closes it with the result, and copies it to kun.", "يكتب سطراً هنا، ويغلقه بالنتيجة، وينسخه إلى كُن."], ["On every message the gate read.", "في كل رسالة قرأتها البوابة."], "gate/store.rs complete"),
  pass("data", ["Data check", "فحص البيانات"], ["Decides if the work is private. Private work runs on your own Claude or not at all.", "يقرر إن كان العمل خاصاً. والخاص يعمل على Claude الخاص بك أو لا يعمل."], ["Before every run, whatever started it.", "قبل كل تشغيل، أياً كان ما بدأه."], "chat/class.rs private_allowed"),
  pass("setup", ["Set up the run", "تجهيز التشغيل"], ["Sets the folder, the tools, the model, the memory and the context line.", "يحدد المجلد والأدوات والنموذج والذاكرة وسطر السياق."], ["Before every run.", "قبل كل تشغيل."], "chat/setup.rs prepare_run"),
  pass("run", ["The run", "التشغيل"], ["The agent works and its answer streams into the chat.", "يعمل الوكيل وتصل إجابته إلى المحادثة تباعاً."], ["On every message that was not answered, split or stopped before.", "في كل رسالة لم تُجب ولم تُقسَّم ولم تتوقف قبله."], "chat/ask.rs ask_turn"),
  pass("fallback", ["Fallback", "البديل"], ["Claude could not start: tries the next route once, or waits when the work is private.", "تعذّر بدء Claude: يجرّب المسار التالي مرة واحدة، أو ينتظر إن كان العمل خاصاً."], ["Only when the chosen agent cannot answer.", "فقط حين لا يستطيع الوكيل المختار أن يجيب."], "chat/fallback.rs climb"),
  pass("aloud", ["Read aloud", "القراءة صوتاً"], ["Speaks a short summary in this computer's own voice.", "ينطق ملخصاً قصيراً بصوت هذا الجهاز."], ["Only when you spoke, or when you turned spoken answers on.", "فقط حين تتكلم، أو حين تشغّل الإجابات المنطوقة."], "voice/actions.ts speakReply"),
  pass("next", ["Next message", "الرسالة التالية"], ["Guesses your next message in grey: the small model here first, then Haiku.", "يخمّن رسالتك التالية بالرمادي: النموذج الصغير هنا أولاً ثم Haiku."], ["Only after a good answer, never with a client record in the chat or in a film stage.", "فقط بعد إجابة سليمة، وليس مع سجل عميل في المحادثة ولا في مرحلة فيلم."], "chat/actions.ts suggest"),
]
