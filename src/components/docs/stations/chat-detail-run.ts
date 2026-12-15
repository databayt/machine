// docs/stations/chat-detail-run — the dialogs of the cards of stations 8 and 9: run, answer (see chat-detail.ts).
import { T } from "./helpers.ts"
import type { StepDetail } from "./chat-detail-types.ts"

export const CHAT_DETAIL_RUN: Record<string, StepDetail> = {
  // ---- 8. Run ----
  "Is it private work for someone other than Claude?": {
    does: T(
      "It decides whether private work (client data, such as a CRM record in the chat) is about to leave Claude.",
      "تقرر هل سيخرج عمل خاص (بيانات عملاء، مثل سجل عميل في المحادثة) من Claude.",
    ),
    why: T(
      "Private work must not reach a free provider or another agent. It runs only on Claude with your own sign-in.",
      "يجب ألا يصل العمل الخاص إلى مزوّد مجاني أو وكيل آخر. فلا يعمل إلا على Claude بتسجيل دخولك.",
    ),
    fails: T(
      "The send is refused with one line, before anything leaves the computer. A private run whose Claude is not available waits and never falls to a free model.",
      "يُرفض الإرسال بسطر واحد قبل أن يخرج شيء من الجهاز. والتشغيل الخاص الذي لا يتوفر Claude له ينتظر ولا ينتقل أبداً إلى نموذج مجاني.",
    ),
    refs: { code: ["chat/notice.rs private_waits", "chat/private-pure.ts privacyStop"], page: "order-gate-fallbacks" },
  },
  "It is refused": {
    why: T(
      "Stopping is better than sending client data to a place that may read it.",
      "التوقف أفضل من إرسال بيانات العملاء إلى جهة قد تقرؤها.",
    ),
    fails: T(
      "Nothing is sent. The line tells you to check Settings, Model, or start a new chat. Your words stay in the turn.",
      "لا يُرسل شيء. ويطلب السطر أن تراجع الإعدادات ثم النموذج، أو تبدأ محادثة جديدة. وتبقى كلماتك في الدور.",
    ),
    refs: { code: ["chat/ready-pure.ts PRIVATE_REFUSED"], page: "settings-model" },
  },
  "Who answers": {
    why: T(
      "The list is Kun, then the code agents installed here, then the chat models of signed-in sites. Your choice is saved.",
      "القائمة هي كُن، ثم وكلاء البرمجة المثبّتون هنا، ثم نماذج المحادثة في المواقع المسجَّل الدخول إليها. ويُحفظ اختيارك.",
    ),
    fails: T(
      "An agent or model that is not ready is left out of the list, and a saved choice that is unknown becomes Kun.",
      "الوكيل أو النموذج غير الجاهز يُستبعد من القائمة، والاختيار المحفوظ المجهول يصير كُن.",
    ),
    refs: { code: ["chat/target-pure.ts targetRows", "chat/target-pure.ts parseTarget"], issues: ["machine#105"], page: "terminal-agents" },
  },
  "The route picks the model": {
    why: T(
      "Plan and Do need depth and Quick needs speed, so each route carries its own model. In the department packs, Plan and Do use Opus and Quick uses Sonnet. A formula can name another, Settings, Model can pin one, and your /model pick wins over all of them.",
      "الخطة والتنفيذ تحتاجان عمقاً والسريع يحتاج سرعة، فيحمل كل مسار نموذجه. في حزم الأقسام تستخدم الخطة والتنفيذ Opus ويستخدم السريع Sonnet. وقد تسمّي الصيغة نموذجاً آخر، وقد تثبّت الإعدادات نموذجاً، ويغلب اختيارك بـ ‎/model الجميع.",
    ),
    fails: T(
      "A model name with odd characters, or Fable, is refused as a bad pick, not as a failed run. Another agent takes only your own pick, never the route's Claude model.",
      "اسم النموذج ذو الأحرف الغريبة، أو Fable، يُرفض كاختيار سيئ لا كتشغيل فاشل. والوكيل الآخر يأخذ اختيارك أنت فقط، لا نموذج Claude الخاص بالمسار.",
    ),
    refs: { code: ["chat/pick.rs policy_model", "chat/pick.rs clean_pick"], page: "settings-model", issues: ["machine#101"] },
  },
  "Is Claude available?": {
    does: T(
      "It decides whether the run stays on Claude or moves to another route. This is learned when the run starts, from the CLI's own answer: not signed in, usage limit, no subscription, or an account to verify.",
      "تقرر هل يبقى التشغيل على Claude أم ينتقل إلى مسار آخر. ويُعرف ذلك عند بدء التشغيل من جواب الأداة نفسها: غير مسجّل الدخول، أو بلوغ الحد، أو لا اشتراك، أو حساب يحتاج تحققاً.",
    ),
    why: T(
      "Asking by running gives an answer that is true now. The run is held back until it is known.",
      "السؤال بالتشغيل يعطي جواباً صحيحاً الآن. ويُحبس التشغيل حتى يُعرف.",
    ),
    fails: T(
      "If Fallback in Settings is Ask or Off, the run stops with a line that says why. Ask names the free route that is ready. Private work never moves.",
      "إن كان «البديل» في الإعدادات «اسأل» أو «إيقاف» توقف التشغيل بسطر يشرح السبب، ويذكر «اسأل» المسار المجاني الجاهز. والعمل الخاص لا ينتقل أبداً.",
    ),
    refs: { code: ["driver/unavailable.rs classify_unavailable", "chat/notice.rs fallback_stop"], page: "settings-model" },
  },
  "Others take over": {
    why: T(
      "A limit or a sign-in problem should not end the work. The run climbs: ready free routes first, then the other installed agents, then chat sites that have an adapter. Each is tried once.",
      "بلوغ الحد أو مشكلة تسجيل الدخول يجب ألا ينهيا العمل. فيصعد التشغيل: المسارات المجانية الجاهزة أولاً، ثم الوكلاء المثبّتون الآخرون، ثم مواقع المحادثة التي لها محوّل. ويُجرَّب كلٌّ منها مرة واحدة.",
    ),
    fails: T(
      "A step that fails leads to the next, and each hop is told to you in a line. If none works, the run ends with an error that names Claude's reason and points you to Settings, Model. A free provider can read what it is sent, and the line says so.",
      "الخطوة التي تفشل تقود إلى التالية، ويُخبَرك سطر عن كل انتقال. وإن لم تنجح أي خطوة انتهى التشغيل بخطأ يذكر سبب Claude ويدلّك على الإعدادات ثم النموذج. والمزوّد المجاني يستطيع قراءة ما يُرسل إليه، والسطر يقول ذلك.",
    ),
    refs: { code: ["chat/fallback.rs climb", "chat/notice.rs fallback_notice"] },
  },
  "The work starts": {
    why: T(
      "Running in the repo's own folder loads that repo's CLAUDE.md, hooks, skills and MCP, as if you typed it in a terminal there. The company context is at most six short lines, so the agent knows what the work belongs to.",
      "التشغيل في مجلد المستودع نفسه يحمّل ملف CLAUDE.md وخطافاته ومهاراته وMCP الخاصة به، كأنك كتبته في طرفية هناك. وسياق الشركة ستة أسطر قصيرة على الأكثر، فيعرف الوكيل إلى ماذا ينتمي العمل.",
    ),
    fails: T(
      "This happens only when the agent is Claude, the turn names a repo, your profile may write code, and it is not a task. The folder must be a git checkout of that databayt repo. Otherwise the run starts in its generated folder. Only a new chat on Claude carries the company context, and a private task gives its number, never its title.",
      "يحدث هذا فقط حين يكون الوكيل Claude ويسمّي الدور مستودعاً ويسمح ملفك بكتابة الكود وليس مهمة. ويجب أن يكون المجلد نسخة git من ذلك المستودع في databayt. وإلا بدأ التشغيل في مجلده المولَّد. ولا يحمل سياق الشركة إلا محادثة جديدة على Claude، والمهمة الخاصة تعطي رقمها لا عنوانها.",
    ),
    refs: { code: ["chat/code.rs is_databayt_checkout", "gabriel/aware.rs render"], issues: ["machine#106"] },
  },

  // ---- 9. Answer ----
  "The answer streams in": {
    why: T(
      "You see each tool as it runs, so you can judge the work and catch a wrong turn early.",
      "ترى كل أداة أثناء عملها، فتحكم على العمل وتلاحظ أي انحراف مبكراً.",
    ),
    fails: T(
      "Stop ends the run at any time. A failed run ends with a plain reason in your language (sign-in, limit, restriction). A tool still running when the next event arrives is counted as finished.",
      "«أوقف» ينهي التشغيل في أي وقت. والتشغيل الفاشل ينتهي بسبب واضح بلغتك (تسجيل الدخول أو الحد أو التقييد). والأداة التي لا تزال تعمل حين يصل الحدث التالي تُعدّ منتهية.",
    ),
    refs: { code: ["chat/ready-pure.ts plainFailure"] },
  },
  "How does it end?": {
    does: T(
      "It decides what the answer asks of you next. A turn may end with a plan block, a question block or an error. Otherwise it is just an answer.",
      "تقرر ما تطلبه الإجابة منك بعد ذلك. قد ينتهي الدور بكتلة خطة أو كتلة أسئلة أو خطأ. وإلا فهي إجابة فحسب.",
    ),
    why: T(
      "The agent ends a turn with a typed block, so the app can show a card instead of text you must answer by typing.",
      "ينهي الوكيل الدور بكتلة محددة النوع، فيعرض التطبيق بطاقة بدل نص تضطر إلى الرد عليه كتابة.",
    ),
    fails: T(
      "A block that cannot be read is dropped, and only the text shows.",
      "الكتلة التي لا يمكن قراءتها تُهمل ولا يظهر إلا النص.",
    ),
    refs: { code: ["chat/block-pure.ts parseTurn"] },
  },
  "Accept starts the work": {
    why: T(
      "A plan runs read-only first. Accept is the one step that switches to the working route. It sends a fixed message in the same session, so the plan is already in context.",
      "تعمل الخطة للقراءة فقط أولاً. و«اعتمد الخطة» هي الخطوة الوحيدة التي تنتقل إلى مسار العمل. وترسل رسالة ثابتة في الجلسة نفسها، فالخطة موجودة في السياق أصلاً.",
    ),
    fails: T(
      "If the department has no working route, Accept does nothing. In a private chat, a plan that files issues is refused with a line. For a work order or a film, the app then searches GitHub to see that the issue was filed, and can ask again.",
      "إن لم يكن للقسم مسار عمل فلا يفعل «اعتمد» شيئاً. وفي المحادثة الخاصة تُرفض الخطة التي تفتح مسائل بسطر. وفي أمر العمل أو الفيلم يبحث التطبيق في GitHub بعدها ليتأكد أن المسألة فُتحت، ويستطيع أن يطلب ثانية.",
    ),
    refs: { code: ["chat/accept.ts filedQuery"] },
  },
  "Answer card by card": {
    why: T(
      "Your answers go back as one message into the same session, so the agent continues with what you chose.",
      "تعود إجاباتك رسالة واحدة إلى الجلسة نفسها، فيتابع الوكيل بما اخترت.",
    ),
    fails: T(
      "Cancel or Esc sends a message that tells the run to go on with sensible defaults and say which it chose. A card has 2 to 4 choices, and a question block that breaks this is dropped.",
      "«إلغاء» أو Esc يرسل رسالة تأمر التشغيل أن يتابع بخيارات معقولة ويقول ما اختار. وللبطاقة من 2 إلى 4 خيارات، وكتلة الأسئلة التي تخالف ذلك تُهمل.",
    ),
    refs: { code: ["chat/ask-pure.ts answersMessage", "chat/ask-pure.ts DECLINED_MESSAGE"] },
  },
  "Retry sends it again": {
    why: T(
      "The same words go again, with their References block, so nothing you typed is lost to a failed run. A first message goes through the gate again.",
      "تُرسل الكلمات نفسها مع كتلة المراجع، فلا يضيع مما كتبت شيء بسبب تشغيل فاشل. والرسالة الأولى تمر عبر البوابة من جديد.",
    ),
    fails: T(
      "A command such as /blender runs again as the command. A private chat stays private. If the run fails again, the same error shows. After a failed agent, Use Kun sends the same message to Kun.",
      "الأمر مثل ‎/blender يُشغَّل ثانية كأمر. والمحادثة الخاصة تبقى خاصة. وإن فشل التشغيل ثانية ظهر الخطأ نفسه. وبعد فشل وكيل يرسل «استخدم كُن» الرسالة نفسها إلى كُن.",
    ),
    refs: { code: ["chat/chat-command.ts sendToKun"] },
  },
  "A folded line tells the story": {
    why: T(
      "Every reply keeps a trace: what the gate understood, the route and model that ran, the tools in order, any fallback and the first layer's note. It is folded so the answer stays clean.",
      "يحتفظ كل رد بأثر: ما فهمته البوابة، والمسار والنموذج اللذين عملا، والأدوات بالترتيب، وأي بديل، وملاحظة الطبقة الأولى. وهو مطوي لتبقى الإجابة نظيفة.",
    ),
    fails: T(
      "The trace never changes the answer. The first layer's note says what was used and why not (for example timeout, private, unauthorised). A stopped send keeps the note but shows nothing applied. The trace stays on this computer's ledger line.",
      "لا يغيّر الأثر الإجابة أبداً. وتقول ملاحظة الطبقة الأولى ما استُخدم ولماذا لم يُستخدم غيره (مثل انتهاء المهلة أو الخاص أو غير المصرّح). والإرسال الموقوف يحتفظ بالملاحظة ولا يُظهر أن شيئاً طُبّق. ويبقى الأثر في سطر السجل على هذا الجهاز.",
    ),
    refs: { code: ["chat/trace-steps.ts summaryLine", "chat/score.ts explain"], issues: ["machine#83"] },
  },
  "Edit or ask again": {
    why: T(
      "A wrong turn is easier to fix than to explain. The pencil puts your last words back in the box, and when you send, that turn and its answer give way to the new one. The arrow sends the same words again on the same route.",
      "تصحيح دور خاطئ أسهل من شرحه. يعيد القلم كلماتك الأخيرة إلى المربع، وحين ترسل يحلّ الدور الجديد محل ذلك الدور وإجابته. ويرسل السهم الكلمات نفسها ثانية على المسار نفسه.",
    ),
    fails: T(
      "Both show only under the last answer and while nothing runs. An edit replaces what you see, but a resumed session still remembers the old turn. A ready formula that starts from the edited words runs as a new turn.",
      "يظهران تحت آخر إجابة فقط وحين لا يعمل شيء. يستبدل التعديل ما تراه، لكن الجلسة المستأنفة تتذكر الدور القديم. والصيغة الجاهزة التي تبدأ من الكلمات المعدّلة تعمل كدور جديد.",
    ),
    refs: { code: ["chat/chat-route.ts chatRoute", "chat/chat-command.ts retry"], issues: ["machine#130"] },
  },
  "The next message waits in grey": {
    why: T(
      "After an answer, what you will likely ask next is often clear. It is written in grey in the empty box, as Claude Code does, and one key takes it.",
      "بعد الإجابة كثيراً ما يكون سؤالك التالي واضحاً. فيُكتب بالرمادي في المربع الفارغ، كما يفعل Claude Code، ومفتاح واحد يأخذه.",
    ),
    fails: T(
      "It is asked less often after several go unused, and never in a chat with a CRM record or a film stage. Typing anything else or Esc puts it away.",
      "يُطلب أقل بعد أن يُترك عدة مرات، ولا يُطلب أبداً في محادثة فيها سجل عميل أو مرحلة فيلم. وكتابة أي شيء آخر أو Esc يبعده.",
    ),
    refs: { code: ["chat/suggest-pure.ts askNow"] },
  },
  "It can speak": {
    why: T(
      "If you spoke, you may not be looking at the screen, so a short spoken summary answers you. It takes the first sentences, without markdown or code, up to 300 characters.",
      "إن تكلمتَ فقد لا تنظر إلى الشاشة، فيجيبك ملخص قصير منطوق. يأخذ الجمل الأولى بلا تنسيق أو كود، حتى 300 حرف.",
    ),
    fails: T(
      "It stays silent when the voice feature has no speak function, the run failed, or the text is empty. If read-aloud is on, that reads the whole reply instead.",
      "يبقى صامتاً إن لم تكن في ميزة الصوت دالة للنطق أو فشل التشغيل أو كان النص فارغاً. وإن كانت القراءة بصوت عالٍ مفعّلة قرأت الرد كله بدلاً منه.",
    ),
    refs: { code: ["gate/pure.ts speakSummary", "gate/actions.ts speakReplyIfAvailable"] },
  },
  "The ledger learns": {
    why: T(
      "Each prompt is recorded when it is sent and closed when the run ends (ok, fail or fallback, and how long). Only a redacted copy is uploaded, and the trace stays local. The gate's vocabulary is a separate file, written by another agent from these records.",
      "يُسجَّل كل طلب حين يُرسل ويُغلق حين ينتهي التشغيل (نجح أو فشل أو بديل، وكم استغرق). ولا تُرفع إلا نسخة منقّحة من الأسرار، ويبقى الأثر محلياً. أما قاموس البوابة فملف منفصل يكتبه وكيل آخر من هذه السجلات.",
    ),
    fails: T(
      "Writing the ledger never fails a run: every error is caught. If the vocabulary file is missing or half written, the gate runs on empty defaults. A prompt the hub rejects is never retried.",
      "كتابة السجل لا تُفشل تشغيلاً أبداً: تُلتقط كل الأخطاء. وإن كان ملف القاموس مفقوداً أو ناقصاً عملت البوابة بقيم فارغة افتراضية. والطلب الذي يرفضه المركز لا يُعاد.",
    ),
    refs: { code: ["gate/entries.rs Entry", "gate/vocab.rs cached"], page: "order-ledger-learn" },
  },
}
