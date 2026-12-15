// docs/stations/chat-chart — everything one message goes through, from opening the home screen to the answer, in nine parts. Each card cites the
// code that does it (pure.test.ts checks that it is there) and the model that runs (../models.ts). Change a step in the app: change it here.
import type { Phase } from "../config.ts"
import { B, K, Q, T } from "./helpers.ts"

export const CHAT_CHART: Phase[] = [
  {
    head: T("1. The home opens", "1. تُفتح الشاشة الرئيسية"),
    steps: [
      K("You open Kun", "تفتح كُن", ["Your last department, repo and choices come back.", "يعود آخر قسم ومستودع واختيارات لك."], "chat/context.tsx useWorkingContext", "none", "start"),
      K("It gathers what you may want", "يجمع ما قد تريده", ["The department's actions, the work you left, and the requests you repeat.", "إجراءات القسم، والعمل الذي تركته، والطلبات التي تكررها."], "chat/use-chat-home.ts loadBoardAll"),
      K("It shows the best three", "يعرض أفضل ثلاثة", ["Ranked again on every change. One you hide stays away for 7 days.", "يُعاد ترتيبها مع كل تغيير. وما تخفيه يغيب 7 أيام."], "chat/score.ts rank"),
      K("Tap one, or go on", "المس واحداً أو تابع", ["A tap starts it: what is missing is asked first, then it runs. The pencil puts it in the box instead.", "اللمس يبدؤه: يُسأل عمّا ينقص أولاً ثم يعمل. والقلم يضعه في المربع بدلاً من ذلك."], "chat/chat-options.ts pickOption"),
    ],
  },
  {
    head: T("2. Set the scene", "2. حدّد المكان"),
    steps: [
      K("Department", "القسم", ["Whose work it is. The menu, the tabs and the three options follow it.", "لمن هذا العمل. تتبعه القائمة والتبويبات والخيارات الثلاثة."], "chat/department-select.tsx DepartmentSelect"),
      K("Repo", "المستودع", ["Where the work happens. One that is not here is cloned for you.", "أين يجري العمل. وما ليس هنا يُستنسخ لك."], "chat/context.tsx cloneRepo"),
      K("Sub-department", "القسم الفرعي", ["A part of the department, such as Web in Tech. It decides which tabs show.", "جزء من القسم، مثل الويب في التقنية. ويحدد أي التبويبات تظهر."], "gear/focus-selects.tsx subIcon"),
      K("Block", "البلوك", ["One feature of the repo, or All. Each choice is remembered.", "ميزة واحدة من المستودع، أو الكل. ويُتذكر كل اختيار."], "gear/focus-selects.tsx BoxIcon"),
    ],
  },
  {
    head: T("3. The control room", "3. غرفة التحكم"),
    steps: [
      K("Press the gear", "اضغط الترس", ["The department's tabs open over the box. You never leave the home screen.", "تُفتح تبويبات القسم فوق المربع. ولا تغادر الشاشة الرئيسية."], "gear/content.tsx useGear"),
      Q("Work here, or ask for something new?", "تعمل هنا أم تطلب جديداً؟", [
        B("work here", "أعمل هنا", [K("Open a tab and do it", "افتح تبويباً وأنجز", ["Issues: take, reply. Sales: funnel, waves. Marketing: draft, publish. Support: answer. Jobs: run, pause.", "المسائل: خذ وردّ. المبيعات: القمع والموجات. التسويق: المسودة والنشر. الدعم: أجب. المهام: شغّل وأوقف."], "gear/panel.tsx IssuesTab")]),
        B("new", "جديد", [K("Fine-tune it in the New tab", "اضبطه في تبويب «جديد»", ["Pick the kind, the format, the voice and more. Your choices write the full request.", "اختر النوع والشكل والأسلوب وغيرها. واختياراتك تكتب الطلب كاملاً."], "gear/panel.tsx stationCompose")]),
      ]),
      Q("Send it as it is?", "ترسله كما هو؟", [
        B("yes", "نعم", [K("The round button sends it", "الزر الدائري يرسله", ["Or it goes by itself, 5 seconds after it has enough. The chat asks about the rest, then runs (part 8).", "أو يذهب وحده بعد 5 ثوانٍ من اكتفائه. وتسأل المحادثة عن الباقي ثم تشغّل (الجزء 8)."], "chat/use-start.ts startGear", "none", "end")]),
        B("edit", "أعدّله", [K("Tab puts it in the box", "Tab يضعه في المربع", ["The whole request, ready to change.", "الطلب كاملاً، جاهزاً للتعديل."], "chat/chat-fill.ts draftComposed")]),
      ]),
    ],
  },
  {
    head: T("4. Type", "4. اكتب"),
    steps: [
      K("Grey words finish your line", "كلمات رمادية تُكمل سطرك", ["After a short pause that follows how fast you type, from the requests you repeat and the names it knows. Tab takes it all, ⌥→ one word.", "بعد توقف قصير يتبع سرعة كتابتك، من الطلبات التي تكررها والأسماء التي يعرفها. Tab يأخذها كلها، و⌥→ كلمة واحدة."], "gate/pool-pure.ts complete"),
      K("It reads your intent", "يقرأ قصدك", ["When you pause at the end of a word, it says what is still missing and offers up to three answers.", "حين تتوقف عند نهاية كلمة يقول ما لا يزال ناقصاً ويعرض حتى ثلاث إجابات."], "intent/hint.ts readHint"),
      K("Spelling is fixed as you go", "يُصحَّح الإملاء أثناء الكتابة", ["On each space: your own names first, then common English typos. Backspace brings your word back.", "مع كل مسافة: أسماؤك أولاً، ثم أخطاء الكتابة الشائعة بالإنجليزية. وBackspace يعيد كلمتك."], "chat/live-pure.ts liveFix"),
      K("Names are underlined", "توضع خطوط تحت الأسماء", ["The repos, blocks and skills you name. One tap focuses on one.", "المستودعات والبلوكات والمهارات التي تذكرها. وبلمسة تركّز على أحدها."], "gate/spell.ts detectTerms"),
      K("A ready formula is offered", "تُعرض صيغة جاهزة", ["Or a skill, once you have three words. Tab starts a formula or takes a skill, Esc drops it.", "أو مهارة، متى كتبت ثلاث كلمات. Tab يبدأ الصيغة أو يأخذ المهارة، وEsc يتركها."], "chat/keywords.ts shouldProbe"),
      K("Type @ for files", "اكتب @ للملفات", ["Files, folders, assets, repos and CRM records, picked by name.", "الملفات والمجلدات والأصول والمستودعات وسجلات العملاء، تُختار بالاسم."], "chat/mention-rows.ts mentionEntries"),
      K("Type / for commands", "اكتب / للأوامر", ["/model, /effort, /agent, /ask and more, then formulas and skills.", "/model و/effort و/agent و/ask وغيرها، ثم الصيغ والمهارات."], "chat/command-pure.ts commandEntries"),
      K("Refine rewrites it", "إعادة الصياغة تكتبه من جديد", ["Only when you ask. ⌘Z brings your words back.", "حين تطلب فقط. و⌘Z يعيد كلماتك."], "chat/chat-fill.ts refineText", "refine"),
    ],
  },
  {
    head: T("5. Speak and attach", "5. تكلّم وأرفق"),
    steps: [
      K("Hold Space and speak", "اضغط المسافة مطولاً وتكلّم", ["Let go to finish; ⌥Space on a Mac starts at once. A bar at the cursor moves with your voice. Esc throws it away. Grey words settle as you speak, and the sound stays on this computer.", "اترك لتنتهي؛ و⌥Space على ماك يبدأ فوراً. ويتحرك مؤشر عند موضع الكتابة مع صوتك. وEsc يرميه. تستقر الكلمات الرمادية وأنت تتكلم، ويبقى الصوت على هذا الجهاز."], "voice/content.tsx VoiceDictation", "hear"),
      K("Tap the waveform to talk", "المس الموجة لتتحدث", ["A voice conversation: only the orb shows. Each line is written into the chat as you talk, and a reply you cut short is kept as far as you heard it. The next message you type tells Kun what was said. Every opening starts fresh.", "محادثة صوتية: لا تظهر إلا الدائرة. وتُكتب كل جملة في المحادثة وأنت تتكلم، وما قاطعته من رد يبقى بقدر ما سمعت. والرسالة التالية التي تكتبها تُعلم كن بما قيل. وكل فتح يبدأ من جديد."], "voice/converse-host.tsx ConverseHost", "hear"),
      K("Known names are put right", "تُصحَّح الأسماء المعروفة", ["From the gate's dictionary and your own repos and blocks.", "من قاموس البوابة ومستودعاتك وبلوكاتك."], "chat/live-pure.ts polishDictation"),
      K("Hearing mistakes are fixed", "تُصحَّح أخطاء السمع", ["10 seconds at most. Skipped for private departments.", "10 ثوانٍ كحد أقصى. ويُتخطّى للأقسام الخاصة."], "voice/actions.ts voiceClean", "clean"),
      K("Press + to attach", "اضغط + للإرفاق", ["Files, links or a WhatsApp chat. They travel beside your words.", "ملفات أو روابط أو محادثة WhatsApp. وترافق كلماتك."], "chat/composer-submit.ts withReferences"),
    ],
  },
  {
    head: T("6. Press Enter", "6. اضغط Enter"),
    steps: [
      Q("Is it a command?", "هل هو أمر؟", [
        B("yes", "نعم", [K("It is answered on the spot", "يُجاب في الحال", ["For example, /model shows and changes the model.", "مثلاً: ‎/model يعرض النموذج ويغيّره."], "chat/command-pure.ts parseCommand", "none", "end")]),
        B("no", "لا", [
          Q("Does a first message name a formula?", "هل تسمّي الرسالة الأولى صيغة؟", [
            B("yes", "نعم", [K("The formula asks, then runs", "تسأل الصيغة ثم تعمل", ["Only what is missing is asked, with real choices. There is no second Enter (part 8).", "لا يُسأل إلا عمّا ينقص، بخيارات حقيقية. ولا Enter ثانية (الجزء 8)."], "chat/start.ts Starter", "none", "end")]),
            B("no", "لا", [K("“Ask Codex to …” moves it", "«اطلب من Codex …» ينقلها", ["Name any agent or chat model at the start and it answers instead.", "سمِّ أي وكيل أو نموذج في البداية فيجيب هو."], "chat/target-pure.ts mentionTarget", "who")]),
          ]),
        ]),
      ], "chat/chat-submit.ts submitText"),
      Q("Which message is it?", "أي رسالة هي؟", [
        B("a reply", "رد", [K("Corrected and recorded", "تُصحَّح وتُسجَّل", ["It stays in its department and goes to Run (part 8).", "تبقى في قسمها وتذهب إلى التشغيل (الجزء 8)."], "gate/prepare.ts runPrepare", "none", "end")]),
        B("a task or a film stage", "مهمة أو مرحلة فيلم", [K("Straight to Run", "إلى التشغيل مباشرة", ["Its request is already written (part 8).", "طلبها مكتوب سلفاً (الجزء 8)."], "chat/chat-route.ts sendRouted", "none", "end")]),
        B("the first", "الأولى", [K("It goes through the gate", "تمر عبر البوابة", ["The next part.", "الجزء التالي."], "chat/chat-route.ts sendRouted")]),
      ], "chat/chat-route.ts sendRouted"),
    ],
  },
  {
    head: T("7. Understand", "7. الفهم"),
    steps: [
      K("The gate reads every word", "تقرأ البوابة كل كلمة", ["It picks the department, the formula and the route, and notes what is missing.", "تختار القسم والصيغة والمسار، وتسجّل ما ينقص."], "gate/prepare.ts runPrepare"),
      Q("Did it leave something open?", "هل تركت شيئاً مفتوحاً؟", [
        B("no", "لا", [K("Nobody else is asked", "لا يُسأل أحد غيرها", ["The message is clear. It goes on to the request.", "الرسالة واضحة. وتمضي إلى بناء الطلب."], "front/stage.rs gate_left_open", "none", "end")]),
        B("yes", "نعم", [
          K("The first layer reads it", "تقرؤها الطبقة الأولى", ["Haiku, a small, fast model. If it cannot be reached, the 2B on this computer decides.", "Haiku، نموذج صغير وسريع. وإن تعذّر الوصول إليه قرر نموذج 2B على هذا الجهاز."], "front/stage.rs apply", "first"),
          Q("What does it decide?", "ماذا تقرر؟", [
            B("small talk", "حديث عابر", [K("It answers", "تجيب", ["No agent starts.", "لا يبدأ أي وكيل."], "front/stage.rs apply", "first", "end")]),
            B("several jobs", "عدة مهام", [K("Split into steps opens", "تُفتح «قسّمها إلى خطوات»", ["You see the plan before anything is opened.", "ترى الخطة قبل أن يُفتح شيء."], "front/stage.rs apply", "none", "end")]),
            B("not sure", "غير متأكدة", [K("Nothing changes", "لا يتغير شيء", ["The gate's own choice stands.", "يبقى اختيار البوابة."], "front/stage.rs apply")]),
            B("one job", "مهمة واحدة", [K("It fills in the rest", "تملأ الباقي", ["The department and the route the gate left open.", "القسم والمسار اللذين تركتهما البوابة."], "front/stage.rs apply")]),
          ]),
        ]),
      ]),
      K("Few or unclear words get a brief", "الكلمات القليلة أو الغامضة تنال موجزاً", ["A task, its details and open questions. Your own words stay under it.", "مهمة وتفاصيلها وأسئلة مفتوحة. وتبقى كلماتك تحتها."], "gate/prepare.rs loose_refine", "brief"),
      K("The request is built", "يُبنى الطلب", ["Task, context, references, limits and result. One line goes to the ledger.", "المهمة والسياق والمراجع والقيود والنتيجة. ويذهب سطر إلى السجل."], "gate/enhance.rs enhance"),
    ],
  },
  {
    head: T("8. Run", "8. التشغيل"),
    steps: [
      Q("Is it private work for someone other than Claude?", "هل هو عمل خاص لغير Claude؟", [
        B("yes", "نعم", [K("It is refused", "يُرفض", ["Private work runs only on Claude, with your own sign-in.", "العمل الخاص لا يعمل إلا على Claude وبتسجيل دخولك."], "chat/class.rs private_allowed", "none", "fail")]),
        B("no", "لا", [K("Who answers", "من يجيب", ["Kun, a code agent on this computer, or a chat model.", "كُن، أو وكيل برمجة على هذا الجهاز، أو نموذج محادثة."], "chat/target-pure.ts askArgs", "who")]),
      ]),
      K("The route picks the model", "المسار يختار النموذج", ["Plan and Do use Opus, Quick uses Sonnet. A formula can differ, and /model wins over all.", "الخطة والتنفيذ على Opus، والسريع على Sonnet. وقد تختلف الصيغة، و/model يغلب الجميع."], "chat/pick.rs model_flags", "claude"),
      Q("Is Claude available?", "هل Claude متاح؟", [
        B("no", "لا", [K("Others take over", "يتولى غيره", ["Free routes first, then other agents, then chat models. Never for private work.", "المسارات المجانية أولاً، ثم وكلاء آخرون، ثم نماذج المحادثة. ولا يحدث للعمل الخاص."], "chat/fallback.rs ladder_after", "fallback")]),
        B("yes", "نعم", [K("The work starts", "يبدأ العمل", ["In the repo's own folder. A new chat also knows the sprint, your task and who is online.", "في مجلد المستودع نفسه. وتعرف المحادثة الجديدة السبرنت ومهمتك ومن هو متصل."], "chat/code.rs code_cwd", "claude")]),
      ]),
    ],
  },
  {
    head: T("9. Answer", "9. الإجابة"),
    steps: [
      K("The answer streams in", "تتدفق الإجابة", ["You see each tool as it works. Stop ends it at any time; Enter waits until it ends.", "ترى كل أداة أثناء عملها. و«أوقف» ينهيه في أي وقت، وEnter ينتظر حتى ينتهي."], "chat/use-chat-run.ts onEvent", "claude"),
      Q("How does it end?", "كيف ينتهي؟", [
        B("a plan", "خطة", [K("Accept starts the work", "«اعتمد الخطة» يبدأ العمل", ["In the same session.", "في الجلسة نفسها."], "chat/accept.ts acceptMessage")]),
        B("questions", "أسئلة", [K("Answer card by card", "أجب بطاقة بعد أخرى", ["Your answers go back into the same session.", "تعود إجاباتك إلى الجلسة نفسها."], "chat/chat-submit.ts answerWizard")]),
        B("an error", "خطأ", [K("Retry sends it again", "«أعد المحاولة» يرسله ثانية", ["The same words.", "الكلمات نفسها."], "chat/chat-command.ts retry")]),
        B("an answer", "إجابة", [K("A folded line tells the story", "سطر مطوي يروي ما جرى", ["What was understood, the company context, the model, the tools and any fallback.", "ما فُهم، وسياق الشركة، والنموذج، والأدوات، وأي بديل."], "chat/trace-pure.ts traceFront")]),
      ]),
      K("Edit or ask again", "عدّل أو اطلب ثانية", ["Under the last answer: the pencil puts your words back, the arrow runs them again.", "تحت آخر إجابة: القلم يعيد كلماتك إلى المربع، والسهم يشغّلها ثانية."], "chat/chat-command.ts editLast"),
      K("The next message waits in grey", "الرسالة التالية تنتظر بالرمادي", ["A likely next request in the empty box. Tab or → takes it.", "طلب تالٍ محتمل في المربع الفارغ. Tab أو → يأخذه."], "chat/use-suggest.ts useSuggest"),
      K("It can speak", "يستطيع أن يتكلم", ["If you spoke, it reads you a short summary.", "إن تكلمتَ قرأ لك ملخصاً قصيراً."], "chat/use-chat-run.ts speakReplyIfAvailable", "aloud"),
      K("The ledger learns", "يتعلّم السجل", ["The result is recorded, and it teaches the gate new words.", "تُسجَّل النتيجة، وتعلّم البوابة كلمات جديدة."], "chat/use-chat-run.ts gateFinish", "none", "end"),
    ],
  },
]
