// docs/stations/chat-detail-input — the dialogs of the cards of stations 4 to 6: type, speak and attach, press Enter (see chat-detail.ts).
import { T } from "./helpers.ts"
import type { StepDetail } from "./chat-detail-types.ts"

export const CHAT_DETAIL_INPUT: Record<string, StepDetail> = {
  // ---- 4. Type ----
  "Grey words finish your line": {
    why: T(
      "Words you send again and again are likely wanted again. They are ranked by how often, how recently and in which department you sent them.",
      "الكلمات التي ترسلها مراراً يُرجَّح أن تريدها ثانية. وتُرتَّب بحسب كثرة إرسالها وحداثته وقسمه.",
    ),
    fails: T(
      "Nothing shows if the pool is empty or unreadable, outside the app, for a slash command, for a text over 400 characters, or when the caret is not at the end. Then it tries to finish the word from known names, and then shows in grey what the request still lacks.",
      "لا يظهر شيء إن كان المجمّع فارغاً أو غير مقروء، أو خارج التطبيق، أو مع أمر يبدأ بشرطة مائلة، أو نص فوق 400 حرف، أو إذا لم يكن المؤشر في النهاية. وعندها يحاول إكمال الكلمة من الأسماء المعروفة، ثم يعرض بالرمادي ما ينقص الطلب.",
    ),
    refs: { code: ["chat/use-chat-prompts.ts ghost", "chat/use-composer-fields.ts ghostText"] },
  },
  "It reads your intent": {
    why: T(
      "Rust reads the draft while you type and says which detail is still missing, with real choices for it. So the gap is closed before you send, not after the run.",
      "يقرأ Rust المسودة وأنت تكتب ويقول أي تفصيل لا يزال ناقصاً، مع خيارات حقيقية له. فيُسدّ النقص قبل الإرسال لا بعد التشغيل.",
    ),
    fails: T(
      "No hint shows for a draft under three words (two in Arabic), over 400 characters, a command, a filled formula, or when nothing is missing. If Rust refuses or the app is not running, there is no hint and your text is untouched. If the options source is still warming, it asks once more after 0.4 seconds.",
      "لا يظهر تلميح لمسودة أقل من ثلاث كلمات (كلمتان بالعربية) أو فوق 400 حرف أو أمر أو صيغة معبّأة، أو حين لا ينقص شيء. وإن رفض Rust أو لم يكن التطبيق يعمل فلا تلميح ويبقى نصك كما هو. وإن كان مصدر الخيارات لا يزال يستعد سأل مرة أخرى بعد 0.4 ثانية.",
    ),
    refs: { code: ["intent/pure.ts worthReading"], issues: ["machine#94"], page: "order-gate-intent" },
  },
  "Spelling is fixed as you go": {
    why: T(
      "A wrong word costs a wrong route later, so it is mended while you type. It uses the gate's dictionary and the repos, blocks and skills it knows. No model is used.",
      "الكلمة الخاطئة تكلّف مساراً خاطئاً لاحقاً، فتُصحَّح أثناء الكتابة. يستخدم قاموس البوابة وما يعرفه من مستودعات وبلوكات ومهارات. ولا يُستخدم أي نموذج.",
    ),
    fails: T(
      "A word that is already known, has a digit, or is glued to a path, link or handle is left alone. Backspace brings your word back, and the pair is recorded so it is not offered again. With no dictionary loaded, nothing is fixed.",
      "الكلمة المعروفة أو التي فيها رقم أو الملتصقة بمسار أو رابط أو معرّف تُترك كما هي. ويعيد Backspace كلمتك ويُسجَّل الزوج فلا يُعرض ثانية. وإن لم يُحمَّل قاموس فلا يُصحَّح شيء.",
    ),
    refs: { code: ["gate/spell.ts fixWord", "chat/live-pure.ts undoFix"], issues: ["machine#83"] },
  },
  "Names are underlined": {
    why: T(
      "The lines show which words will be taken as a repo, block, skill, sub-department or department, so a wrong guess is visible before you send.",
      "تُظهر الخطوط أي الكلمات ستُعدّ مستودعاً أو بلوكاً أو مهارة أو قسماً فرعياً أو قسماً، فيظهر الخطأ في الفهم قبل الإرسال.",
    ),
    fails: T(
      "Only names of three letters or more are found, and a word goes to the first kind that claims it. A repo or block you name that is not the focused one offers a one-tap focus. Nothing moves until you tap.",
      "لا تُكتشف إلا الأسماء من ثلاثة أحرف فأكثر، وتذهب الكلمة إلى أول نوع يطالب بها. والمستودع أو البلوك الذي تسمّيه وليس المركَّز عليه يعرض تركيزاً بلمسة. ولا يتحرك شيء حتى تلمس.",
    ),
    refs: { code: ["chat/chat-options.ts focusHere"] },
  },
  "A ready formula is offered": {
    why: T(
      "A formula is a station script, so taking one fills the request with no model and no cost. The station is asked 0.25 seconds after you stop typing, from three words on.",
      "الصيغة سكربت من المحطة، فأخذها يملأ الطلب بلا نموذج وبلا تكلفة. تُسأل المحطة بعد 0.25 ثانية من توقفك عن الكتابة، ابتداءً من ثلاث كلمات.",
    ),
    fails: T(
      "A formula is offered only when the station's confidence is at least 0.6. Otherwise it offers kun's route, then a skill the text names, or nothing. A slow, outdated answer is dropped. Esc records a dismissal, and the chip stays away until the box is emptied or sent.",
      "لا تُعرض صيغة إلا حين تبلغ ثقة المحطة 0.6 على الأقل. وإلا عُرض مسار kun، ثم مهارة يسمّيها النص، أو لا شيء. والجواب البطيء القديم يُهمل. ويسجّل Esc رفضاً، ويغيب الشريط حتى يُفرَّغ المربع أو يُرسل.",
    ),
    refs: { code: ["chat/options.ts usableMatch"] },
  },
  "Type / for commands": {
    why: T(
      "Commands answer on the spot with no model, so changing the model or the agent costs nothing. Only a message that starts with a command counts. Any other slash word still reaches the skills.",
      "الأوامر تُجاب في الحال بلا نموذج، فتغيير النموذج أو الوكيل لا يكلّف شيئاً. ولا يُعدّ أمراً إلا ما تبدأ به الرسالة. وأي كلمة أخرى بعد الشرطة المائلة تصل إلى المهارات.",
    ),
    fails: T(
      "/image, /blender and /filmcraft show only where that tool is installed. A skill with the same name as a command is hidden by the command.",
      "‎/image و/blender و/filmcraft لا تظهر إلا حيث تكون أداتها مثبتة. والمهارة التي تحمل اسم أمر يخفيها الأمر.",
    ),
    refs: { code: ["chat/command-pure.ts availableCommands"], issues: ["machine#101"] },
  },
  "Refine rewrites it": {
    why: T(
      "This is the one place a model rewrites your words, and only when you ask. The station's formula is tried first: with enough confidence it fills the box with no model. Otherwise one Sonnet turn writes the brief (240 seconds at most). Paths you tagged with @ are protected from the rewrite.",
      "هذا هو المكان الوحيد الذي يعيد فيه نموذج كتابة كلماتك، وحين تطلب فقط. تُجرَّب صيغة المحطة أولاً، وإن كانت الثقة كافية ملأت المربع بلا نموذج. وإلا كتب دور واحد من Sonnet الموجز (240 ثانية كحد أقصى). والمسارات التي وسمتَها بـ @ محمية من إعادة الكتابة.",
    ),
    fails: T(
      "If it fails or returns nothing, the box keeps your words and an error mark shows. When it works, the old words are kept for ⌘Z.",
      "إن فشل أو لم يرجع شيئاً بقيت كلماتك في المربع وظهرت علامة خطأ. وإن نجح حُفظت الكلمات القديمة لـ ⌘Z.",
    ),
    refs: { code: ["chat/actions.ts refine", "chat/refine.ts parseRefined"] },
  },

  // ---- 5. Speak and attach ----
  "Tap the mic and speak": {
    why: T(
      "Speech becomes text with a speech model downloaded to this computer, so the sound is not sent anywhere. The grey draft uses the last 20 seconds. At the end the whole clip is read once, with the more exact model if it is on disk.",
      "يتحول الكلام إلى نص بنموذج صوت منزَّل على هذا الجهاز، فلا يُرسل الصوت إلى أي مكان. وتستخدم المسودة الرمادية آخر 20 ثانية. وعند التوقف يُقرأ المقطع كله مرة واحدة، بالنموذج الأدق إن وُجد على القرص.",
    ),
    fails: T(
      "If the speech model is not here yet, the button offers to download it first. If the microphone cannot be reached, it says to allow it in system settings. A draft that fails (busy, no model) is skipped and the next one tries again.",
      "إن لم يكن نموذج الصوت موجوداً عرض الزر تنزيله أولاً. وإن تعذّر الوصول إلى الميكروفون قال أن تسمح به من إعدادات النظام. والمسودة التي تفشل (مشغول أو بلا نموذج) تُتخطى وتحاول التالية.",
    ),
    refs: { code: ["voice/content.tsx toggle"], issues: ["machine#83"] },
  },
  "Known names are put right": {
    why: T(
      "A speech model often mishears product words, so the text is checked against the gate's dictionary and your own repos and blocks. This is plain code with no model.",
      "كثيراً ما يخطئ نموذج الصوت في سماع كلمات المنتجات، فيُفحص النص مقابل قاموس البوابة ومستودعاتك وبلوكاتك. وهذا كود عادي بلا نموذج.",
    ),
    fails: T(
      "Without a loaded dictionary the text stays as heard. A word that is itself a known name is never touched. What you change in a short dictation before sending is kept to teach the dictionary.",
      "دون قاموس محمَّل يبقى النص كما سُمع. والكلمة التي هي نفسها اسم معروف لا تُمَسّ. وما تغيّره في إملاء قصير قبل الإرسال يُحفظ ليعلّم القاموس.",
    ),
    refs: { code: ["chat/live-pure.ts editsOf"] },
  },
  "Hearing mistakes are fixed": {
    why: T(
      "Dictation has recognition errors that spelling rules cannot see, so one fast Claude Haiku turn at low effort fixes them. It may only correct: an answer that is a rewrite is thrown away.",
      "في الإملاء أخطاء تعرّف لا تراها قواعد الإملاء، فيصلحها دور سريع واحد من Claude Haiku بجهد منخفض. وهو يصحّح فقط: والجواب الذي يعيد الكتابة يُرمى.",
    ),
    fails: T(
      "If it takes more than 10 seconds, fails, or returns a rewrite, your text stands as it was. It is skipped for private departments, free routes and texts over 2000 characters.",
      "إن استغرق أكثر من 10 ثوانٍ أو فشل أو أعاد كتابة النص بقي نصك كما هو. ويُتخطى للأقسام الخاصة والمسارات المجانية والنصوص فوق 2000 حرف.",
    ),
    refs: { code: ["chat/actions.rs voice_clean", "chat/clean.rs clean_guard"] },
  },
  "Press + to attach": {
    why: T(
      "An attachment travels as one line in a References block after your words, with its path or address, so the agent opens it itself. The gate reads only your words and the titles, never the block.",
      "يسافر المرفق سطراً في كتلة «مراجع» بعد كلماتك، بمساره أو عنوانه، فيفتحه الوكيل بنفسه. وتقرأ البوابة كلماتك وعناوين المراجع فقط، لا الكتلة.",
    ),
    fails: T(
      "Nothing is uploaded: the agent gets the path or link, so a file it cannot reach cannot be read. A pasted link must be a web address or it is refused. If the WhatsApp chat list cannot be read, the menu says so.",
      "لا يُرفع شيء: يتلقى الوكيل المسار أو الرابط، فالملف الذي لا يصل إليه لا يُقرأ. ويجب أن يكون الرابط الملصوق عنوان ويب وإلا رُفض. وإن تعذّرت قراءة قائمة محادثات WhatsApp قالت القائمة ذلك.",
    ),
    refs: { code: ["chat/attach.ts withReferences", "chat/attach.ts fromLink"] },
  },

  // ---- 6. Press Enter ----
  "Is it a command?": {
    does: T(
      "It decides whether the message begins with a chat command that can be answered here, with no model.",
      "تقرر هل تبدأ الرسالة بأمر محادثة يمكن الرد عليه هنا، بلا نموذج.",
    ),
    why: T(
      "Commands change the chat itself (model, agent, a new chat), so they are answered before any gate, formula or model.",
      "الأوامر تغيّر المحادثة نفسها (النموذج، الوكيل، محادثة جديدة)، فتُجاب قبل أي بوابة أو صيغة أو نموذج.",
    ),
    fails: T(
      "An unknown word, a tool not installed here, or a command that takes no argument followed by text is not a command, and the message goes on as normal. In a private chat, /ask to another agent and /image are stopped with a line.",
      "الكلمة غير المعروفة أو أداة غير مثبتة هنا أو أمر بلا معامل يتبعه نص ليست أمراً، وتمضي الرسالة كالمعتاد. وفي المحادثة الخاصة يُوقَف ‎/ask إلى وكيل آخر و‎/image بسطر يشرح السبب.",
    ),
    refs: { code: ["chat/command-pure.ts availableCommands", "chat/private-pure.ts privacyStop"], issues: ["machine#101"] },
  },
  "It is answered on the spot": {
    why: T(
      "No model is called, so a command is instant and free.",
      "لا يُستدعى أي نموذج، فالأمر فوري ومجاني.",
    ),
    fails: T(
      "A missing or unknown argument changes nothing. The reply says so and lists what you can choose from. A model that is not available here is refused the same way.",
      "المعامل الناقص أو المجهول لا يغيّر شيئاً. ويقول الرد ذلك ويعرض ما يمكنك اختياره. والنموذج غير المتاح هنا يُرفض بالطريقة نفسها.",
    ),
    refs: { code: ["chat/command-pure.ts reply"], issues: ["machine#101"] },
  },
  "Does a first message name a formula?": {
    does: T(
      "It decides whether the station knows the whole request as one of its formulas. It is asked only for a first message that has no formula yet.",
      "تقرر هل تعرف المحطة الطلب كله كإحدى صيغها. ولا تُسأل إلا عن رسالة أولى ليس لها صيغة بعد.",
    ),
    why: T(
      "A formula is a ready script. When one fits with enough confidence, the request is written with no model and starts after its questions.",
      "الصيغة سكربت جاهز. وحين تناسب بثقة كافية يُكتب الطلب بلا نموذج ويبدأ بعد أسئلته.",
    ),
    fails: T(
      "If the station is unsure (confidence under 0.6), cannot be reached, or cannot fill the formula, the message goes on to the gate as you typed it.",
      "إن لم تكن المحطة متأكدة (ثقة أقل من 0.6) أو تعذّر الوصول إليها أو ملء الصيغة، مضت الرسالة إلى البوابة كما كتبتها.",
    ),
    refs: { code: ["chat/options.ts usableMatch", "chat/chat-fill.ts matchText"] },
  },
  "The formula asks, then runs": {
    why: T(
      "The station is sure what you want, so a second Enter would only slow you down. The questions are the check: they use no model, and no agent starts until you answer or skip them.",
      "المحطة متأكدة مما تريد، فلن تفعل Enter ثانية إلا أن تبطئك. والأسئلة هي المراجعة: لا تستخدم نموذجاً، ولا يبدأ أي وكيل حتى تجيب عنها أو تتخطاها.",
    ),
    fails: T(
      "If the text names another department, the department switches silently first. If you may not use it, or the fill fails, the message is sent as you typed it. Files and folders you attached go with the request.",
      "إن سمّى النص قسماً آخر تبدّل القسم بصمت أولاً. وإن لم يكن مسموحاً لك أو فشل الملء أُرسلت الرسالة كما كتبتها. وتذهب الملفات والمجلدات المرفقة مع الطلب.",
    ),
    refs: { code: ["chat/start-pure.ts pickQuestions", "chat/use-start.ts settled"], issues: ["machine#106"] },
  },
  "“Ask Codex to …” moves it": {
    why: T(
      "You can hand a first message to another agent or chat model by name, with no menu.",
      "يمكنك تسليم الرسالة الأولى إلى وكيل أو نموذج محادثة آخر بالاسم، دون قائمة.",
    ),
    fails: T(
      "It counts only for the first message of a new chat, and only for the agents and models listed here. Kun itself is never a mention. If the named one is not ready, the reason shows and your words stay. A private chat is never moved: the send stops.",
      "لا يُعمل بها إلا في الرسالة الأولى من محادثة جديدة، ولأسماء الوكلاء والنماذج المعروضة هنا فقط. وكُن نفسه لا يُذكر بهذه الطريقة. وإن لم يكن المسمّى جاهزاً ظهر السبب وبقيت كلماتك. والمحادثة الخاصة لا تُنقل أبداً: يتوقف الإرسال.",
    ),
    refs: { code: ["chat/ready-pure.ts namedUnready"], issues: ["machine#105"] },
  },
  "Which message is it?": {
    does: T(
      "It decides how much of the pipeline a message needs. Only the first message of a chat gets all of it.",
      "تقرر كم من المسار تحتاجه الرسالة. والرسالة الأولى في المحادثة وحدها تنال كله.",
    ),
    why: T(
      "Only a first message still has to be placed in a department. A reply already has its place.",
      "الرسالة الأولى وحدها تحتاج إلى تحديد قسمها. أما الرد فله مكانه أصلاً.",
    ),
    fails: T(
      "A message the front layer answered, or that opened the split card, started no session. So the next message counts as a first message again.",
      "الرسالة التي أجابت عنها الطبقة الأولى أو فتحت بطاقة التقسيم لم تبدأ جلسة. فتُعدّ الرسالة التالية أولى من جديد.",
    ),
    refs: { code: ["front/flow.ts isFresh"] },
  },
  "Corrected and recorded": {
    why: T(
      "A reply keeps the department and route it already runs on. Only spelling is mended, and the line is recorded in the ledger.",
      "يحتفظ الرد بالقسم والمسار الذي يعمل عليه أصلاً. يُصحَّح الإملاء فقط، ويُسجَّل السطر في السجل.",
    ),
    fails: T(
      "If Rust cannot read the text, your plain words go on. If the ledger cannot be written, the send still goes on.",
      "إن تعذّر على Rust قراءة النص مضت كلماتك كما هي. وإن تعذّر كتابة السجل مضى الإرسال رغم ذلك.",
    ),
    refs: { code: ["gate/prepare.ts plainGate"], page: "order-gate-record" },
  },
  "Straight to Run": {
    why: T(
      "A task or a film stage already has its request written by the station, so nothing is read or rewritten. The gate is not used at all.",
      "للمهمة أو مرحلة الفيلم طلبها المكتوب من المحطة أصلاً، فلا يُقرأ شيء ولا يُعاد كتابته. ولا تُستخدم البوابة إطلاقاً.",
    ),
    fails: T(
      "The gate cannot fail it, because it is not used. If the run fails, the answer shows the error and Retry sends the same words again.",
      "لا تستطيع البوابة إفشالها لأنها لا تُستخدم. وإن فشل التشغيل ظهر الخطأ في الإجابة وأعاد «أعد المحاولة» إرسال الكلمات نفسها.",
    ),
    refs: { code: ["chat/chat-command.ts retry"] },
  },
  "It goes through the gate": {
    why: T(
      "The first message of a new chat decides where the work goes, so it gets the whole pipeline: the gate, the first layer and the request.",
      "الرسالة الأولى من محادثة جديدة هي التي تقرر وجهة العمل، فتنال المسار كاملاً: البوابة والطبقة الأولى والطلب.",
    ),
    fails: T(
      "The gate never costs a send. If anything in it fails, your own words go on as you typed them.",
      "لا تكلّف البوابة إرسالاً أبداً. وإن فشل شيء فيها مضت كلماتك كما كتبتها.",
    ),
    refs: { code: ["gate/prepare.ts runPrepare"], page: "order-gate" },
  },

}
