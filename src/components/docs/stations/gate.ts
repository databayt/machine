// docs/gate — a station of the orderchain, and its four children.
import type { Page } from "../config.ts"
import { B, S, T } from "./helpers.ts"

export const GATE: Page[] = [
  {
    id: "order-gate",
    parent: "order",
    title: T("Gate", "البوابة"),
    lead: T(
      "The gate takes the words you send from the home chat and decides where they go: it corrects them, scores the departments, picks a route and fills the formula. If any step fails, your own text goes as typed.",
      "تأخذ البوابة الكلمات التي ترسلها من المحادثة الرئيسية وتقرر وجهتها: تصحّحها، وتحسب نقاط الأقسام، وتختار المسار، وتملأ الصيغة. وإن فشلت أي خطوة يذهب نصّك كما كتبته.",
    ),
    blocks: [
      {
        head: T("What comes in", "ما يدخل"),
        items: [
          T("A new chat's first message, typed or spoken: full, the whole pipeline.", "الرسالة الأولى في محادثة جديدة، مكتوبة أو منطوقة: full، خط المعالجة كله."),
          T("A retry of that first message: full, if it failed before an agent session started. After that, Retry sends your own words into the same session, with no gate.", "إعادة محاولة تلك الرسالة الأولى: full، إن فشلت قبل أن تبدأ جلسة وكيل. وبعد ذلك ترسل إعادة المحاولة كلماتك كما هي إلى الجلسة نفسها، بلا بوابة."),
          T("A reply in a running chat: record. The words are corrected and recorded, and the route and department stay as they are.", "ردّ في محادثة جارية: record. تُصحَّح الكلمات وتُسجَّل ويبقى المسار والقسم كما هما."),
          T("A filled formula: record. Its text is kept word for word.", "صيغة مملوءة: record. يُحفظ نصها حرفياً."),
          T("A task run, a stage chat, a work order, an Accept: not the gate's. They are sent as they are.", "تشغيل مهمة أو محادثة مرحلة أو أمر عمل أو قبول: ليست من شأن البوابة، وتُرسل كما هي."),
        ],
        lines: [T("The gate does its full work on the first message of a chat. Every later turn stays in the department and route the first one picked.", "تؤدي البوابة عملها الكامل على الرسالة الأولى في المحادثة. وتبقى كل الأدوار اللاحقة في القسم والمسار اللذين اختارتهما الرسالة الأولى.")],
      },
      {
        head: T("The six stages", "المراحل الست"),
        lines: [
          T("runPrepare in gate/prepare.ts runs them. Rust reads stages 1 to 4 (read in intent/read.rs), and the same input always gives the same result.", "تشغّلها runPrepare في gate/prepare.ts. وتقرأ Rust المراحل من 1 إلى 4 (read في intent/read.rs)، ويعطي المدخل نفسه النتيجة نفسها دائماً."),
          T("When the gate leaves a first message open (no department, no formula, or loose), the front layer reads it after the gate. See Gabriel.", "حين تترك البوابة الرسالة الأولى مفتوحة (بلا قسم أو بلا صيغة أو فضفاضة)، تقرؤها الطبقة الأمامية بعد البوابة. انظر جبريل."),
          T("While you type, the same reader offers the next missing detail. See Intent. Ghost text, chips and the empty-box options are under Doors, Typing.", "أثناء الكتابة تعرض القراءة نفسها التفصيل الناقص التالي. انظر النيّة. أما النص الشبحي والشرائح وخيارات المربع الفارغ فتجدها في الأبواب، الكتابة."),
        ],
        items: [
          T("1 Capture: the text, typed or voice, the selected department and repo.", "1 الالتقاط: النص، مكتوب أو صوتي، والقسم والمستودع المحددان."),
          T("2 Correct: whole-word fixes from the learned dictionary. See Department score.", "2 التصحيح: إصلاح الكلمات الكاملة من القاموس المتعلَّم. انظر نقاط القسم."),
          T("3 Score: points per department, then a pick or the selected department. See Department score.", "3 التقييم: نقاط لكل قسم، ثم اختيار أو القسم المحدد. انظر نقاط القسم."),
          T("4 Route: the route inside the department's pack, its agent and lane, the repo and up to 3 skills. See Route and refine.", "4 المسار: المسار داخل حزمة القسم ووكيله وممرّه والمستودع وحتى 3 مهارات. انظر المسار والتنقيح."),
          T("5 Enhance: a loose text is rewritten as a brief first, then the formula is filled. See Route and refine.", "5 التحسين: يُعاد النص الفضفاض موجزاً أولاً، ثم تُملأ الصيغة. انظر المسار والتنقيح."),
          T("6 Record: one ledger line, then the run. See The run and its record.", "6 التسجيل: سطر واحد في السجل، ثم التشغيل. انظر التشغيل وسجله."),
        ],
      },
      {
        head: T("What goes out", "ما يخرج"),
        items: [
          T("The department that runs: the one your words picked, else the one you selected.", "القسم الذي يعمل: الذي اختارته كلماتك، وإلا القسم الذي حددته."),
          T("The route with its agent and lane, the repo, and up to 3 skills.", "المسار مع وكيله وممرّه، والمستودع، وحتى 3 مهارات."),
          T("The prompt the agent is asked, and a structured task that is recorded and never shown.", "الطلب الذي يُسأل عنه الوكيل، ومهمة منظَّمة تُسجَّل ولا تُعرض."),
          T("One ledger line, completed after the run and copied to kun's hub.", "سطر واحد في السجل، يكتمل بعد التشغيل ويُنسخ إلى مركز كُن."),
        ],
      },
      {
        head: T("Status and open items", "الحال والمفتوح"),
        items: [
          T("Measured 2026-12-05: with the learned vocabulary 51 of 51 labelled prompts right; packs alone 47 of 51 picked, all precise; on a hold-out of 24 never tuned against, 20 picked and 19 right (95%).", "القياس في 2026-12-05: مع القاموس المتعلَّم 51 من 51 طلباً موسوماً صحيحاً؛ وبالحزم وحدها اختير 47 من 51 وكلها دقيقة؛ وفي مجموعة اختبار من 24 لم تُضبط عليها اختير 20 وصحّ 19 (95%)."),
          T("Live ledger, the 7 days to 2026-12-05: 12 messages, all with a department, 1 with a formula, none with a sub. Not a fair measure yet: ten of the 12 are smoke tests.", "السجل الحي، الأيام السبعة حتى 2026-12-05: 12 رسالة، كلها بقسم، وواحدة بصيغة، ولا واحدة بقسم فرعي. وليس مقياساً عادلاً بعد: عشر منها اختبارات تجريبية."),
          T("Partly answered: refine runs on sonnet at medium effort; the 12-04 decision was Haiku for loose asks. Since 12-07 the front layer writes that brief on Haiku. Refine stays as the fallback when the front layer is off or fails.", "أُجيب جزئياً: يعمل التنقيح على sonnet بجهد متوسط، وقرار 12-04 كان Haiku للطلبات الفضفاضة. ومنذ 12-07 تكتب الطبقة الأمامية ذلك الموجز على Haiku. ويبقى التنقيح بديلاً حين تكون الطبقة موقوفة أو تفشل."),
          T("Open: the terminal door never reaches this gate (kun#269). See Doors.", "مفتوح: باب الطرفية لا يصل إلى هذه البوابة (kun#269). انظر الأبواب."),
        ],
      },
    ],
  },
  {
    id: "order-gate-intent",
    parent: "order-gate",
    title: T("Intent", "النيّة"),
    lead: T(
      "While you type the first message of a new chat, the app reads it and offers the next detail it still needs, with real options to pick. No model is called, and no key you press waits for the disk or the network.",
      "أثناء كتابتك الرسالة الأولى في محادثة جديدة يقرؤها التطبيق ويعرض التفصيل الذي ما زال ناقصاً مع خيارات حقيقية تختار منها. ولا يُستدعى أي نموذج، ولا ينتظر أي مفتاح تضغطه القرص أو الشبكة.",
    ),
    blocks: [
      {
        head: T("When a draft is read", "متى تُقرأ المسودة"),
        lines: [T("The box reads your draft only when a hint could help. Every one of these must hold.", "يقرأ المربع مسودتك فقط حين يمكن أن يفيد التلميح. ويجب أن يتحقق كل ما يلي.")],
        items: [
          T("It is the first message: nothing is sent in the chat yet, and it is not a task run, a stage chat or a work order.", "هي الرسالة الأولى: لم يُرسل شيء في المحادثة بعد، وليست تشغيل مهمة ولا محادثة مرحلة ولا أمر عمل."),
          T("The caret is at the end of the text. No slash menu, settings panel or voice draft is open, and the box is not busy.", "المؤشر في آخر النص. ولا تكون قائمة الشرطة المائلة ولا لوحة الإعدادات ولا مسودة صوتية مفتوحة، والمربع غير مشغول."),
          T("The box did not write the text itself. A filled formula, a refined text, an accepted chip and an option's brief are not read again.", "لم يكتب المربع النص بنفسه. فالصيغة المملوءة والنص المنقَّح والشريحة المقبولة وموجز الخيار لا تُقرأ من جديد."),
          T("The draft has at least 3 words, or at least 2 words when it has an Arabic letter, because Arabic joins small words to the next word.", "في المسودة 3 كلمات على الأقل، أو كلمتان على الأقل إن كان فيها حرف عربي، لأن العربية تلصق الكلمات الصغيرة بما بعدها."),
          T("The draft is at most 400 characters and does not start with a slash (a command).", "المسودة لا تزيد على 400 حرف ولا تبدأ بشرطة مائلة (أمر)."),
          T("It is not a filled formula, which starts with a Task heading.", "ليست صيغة مملوءة، وهي التي تبدأ بعنوان المهمة."),
          T("The references block (attachments and picked repos) is set aside first. Only your own words are counted, and the titles of its rows go with the request.", "تُعزل كتلة المراجع (المرفقات والمستودعات المختارة) أولاً. وتُحسب كلماتك أنت فقط، وتذهب عناوين صفوفها مع الطلب."),
        ],
      },
      {
        head: T("From a keystroke to the rows", "من ضغطة المفتاح إلى الصفوف"),
        lines: [
          T("The box waits 150 ms after your last key before it reads, and drops an answer that belongs to older text.", "ينتظر المربع 150 ملّي ثانية بعد آخر مفتاح قبل أن يقرأ، ويُسقط الجواب العائد إلى نص أقدم."),
          T("Right after the app starts, a detail with a list can come back with no options while its sources warm. The box asks once more after 400 ms, and only once.", "بعد تشغيل التطبيق مباشرة قد يعود تفصيل له قائمة بلا خيارات ريثما تسخن مصادره. فيسأل المربع مرة أخرى بعد 400 ملّي ثانية، ومرة واحدة فقط."),
          T("The lists of repos, pages and schools are kept in memory: 30 seconds, 1 minute and 2 minutes. When one is old, the old copy answers and a new one is read behind it. The school list is the only network read.", "تُحفظ قوائم المستودعات والصفحات والمدارس في الذاكرة: 30 ثانية ودقيقة ودقيقتان. وحين تقدم قائمة يجيب نسخها القديم وتُقرأ نسخة جديدة خلفها. وقائمة المدارس هي القراءة الوحيدة عبر الشبكة."),
        ],
        flow: [
          S("start", "You type the first message of a new chat.", "تكتب الرسالة الأولى في محادثة جديدة.", "chat/composer.tsx hintRef"),
          S("ask", "Is the draft worth reading?", "هل تستحق المسودة أن تُقرأ؟", "intent/pure.ts worthReading", undefined, [
            B("no", "لا", [S("end", "No hint. The box shows its usual rows.", "لا تلميح. يعرض المربع صفوفه المعتادة.")]),
            B("yes", "نعم", [
              S("wait", "Wait 150 ms after the last key. A newer key drops this read.", "انتظر 150 ملّي ثانية بعد آخر مفتاح. ويُسقط مفتاح أحدث هذه القراءة.", "chat/composer.tsx ghostSeq"),
              S("sub", "Ask Rust to read the text, with your picks and the details you passed over.", "اطلب من Rust قراءة النص مع اختياراتك والتفاصيل التي تجاوزتها.", "intent/actions.ts intentRead"),
              S("data", "Rust answers with gate, task, next, filled and ready.", "تجيب Rust بـ gate وtask وnext وfilled وready.", "intent/rust.rs read"),
              S("ask", "Is next a free-text detail you have answered with 3 more words?", "هل next تفصيل نصي حرّ أجبتَ عنه بـ 3 كلمات إضافية؟", "intent/pure.ts shouldSkipFree", undefined, [
                B("yes", "نعم", [S("step", "Pass it over and read again.", "تجاوزه واقرأ من جديد.", "intent/hint.ts readHint")]),
                B("no", "لا", [S("step", "Keep it as the next detail.", "أبقِه التفصيل التالي.")]),
              ]),
              S("ask", "Did a formula or a real category match, and is a detail left to show?", "هل طابقت صيغة أو فئة حقيقية، وبقي تفصيل يُعرض؟", "intent/hint.ts readHint", undefined, [
                B("no", "لا", [S("end", "No hint. A detail that is optional free text shows nothing either.", "لا تلميح. والتفصيل النصي الحر الاختياري لا يعرض شيئاً أيضاً.")]),
                B("yes", "نعم", [
                  S("ask", "Is the detail free text?", "هل التفصيل نص حر؟", "intent/slots.rs kind_of", undefined, [
                    B("yes", "نعم", [S("data", "Only the grey words show.", "تظهر الكلمات الرمادية وحدها.")]),
                    B("no", "لا", [
                      S("sub", "Ask Rust for the options of that detail.", "اطلب من Rust خيارات ذلك التفصيل.", "intent/options.rs build"),
                      S("step", "Keep at most three clean options.", "أبقِ ثلاثة خيارات نظيفة على الأكثر.", "intent/pure.ts cleanOptions"),
                    ]),
                  ]),
                ]),
              ]),
              S("data", "Show the rows under the box and the grey words after the caret.", "اعرض الصفوف تحت المربع والكلمات الرمادية بعد المؤشر.", "chat/composer.tsx intentShown"),
            ]),
          ]),
          S("input", "You pick a row, pass the detail over, or keep typing. Enter with no row highlighted sends.", "تختار صفاً أو تتجاوز التفصيل أو تواصل الكتابة. وEnter بلا صف مظلَّل يرسل.", "chat/composer.tsx pickOption"),
          S("sub", "On Send, the same Rust reader reads the same text with your picks.", "عند الإرسال تقرأ قراءة Rust نفسها النص نفسه مع اختياراتك.", "gate/prepare.ts runPrepare"),
          S("end", "The gate goes on with the formula, route and prompt.", "تمضي البوابة بالصيغة والمسار والطلب."),
        ],
      },
      {
        head: T("The reading and its slots", "القراءة وخاناتها"),
        lines: [T("A slot is one detail a request needs, such as the place to work or the school. Rust returns five things: gate, task, next, filled and ready.", "الخانة (slot) تفصيل يحتاجه الطلب، مثل مكان العمل أو المدرسة. وتعيد Rust خمسة أشياء: gate وtask وnext وfilled وready.")],
        items: [
          T("gate and task: what the gate and the task read from this text. See Department score and Route and refine.", "gate وtask: ما قرأته البوابة والمهمة من هذا النص. انظر نقاط القسم والمسار والتنقيح."),
          T("next: the one detail to ask now, with its id, its label in English and Arabic, whether it is required, and its kind. It is null when nothing is left to ask.", "next: التفصيل الوحيد الذي يُسأل عنه الآن، مع معرّفه وعنوانه بالإنجليزية والعربية وهل هو مطلوب ونوعه. وهو null حين لا يبقى ما يُسأل عنه."),
          T("filled: the ids of the slots already answered. ready: true when no required slot is open. A required slot you passed over still counts as open.", "filled: معرّفات الخانات المجاب عنها. وready: صحيح حين لا تبقى خانة مطلوبة مفتوحة. والخانة المطلوبة التي تجاوزتها تُعدّ مفتوحة."),
          T("Where slots come from: with a formula matched, the slots in its file header. With none, the requirements of the matched category, all required.", "من أين تأتي الخانات: عند مطابقة صيغة، الخانات في ترويسة ملفها. وبلا صيغة، متطلبات الفئة المطابقة، وكلها مطلوبة."),
          T("Required: a formula slot that has an ask and has no default and no context. Optional: a slot with a list of two or more choices. Any other slot is computed from other things and is never asked, and neither is an id that ends in _id.", "مطلوبة: خانة في صيغة لها سؤال وليس لها قيمة افتراضية ولا سياق. واختيارية: خانة لها قائمة من خيارين أو أكثر. وأي خانة أخرى تُحسب من أشياء أخرى ولا تُسأل أبداً، وكذلك كل معرّف ينتهي بـ _id."),
          T("Order: required slots first, then optional ones, each in the order the formula file lists them. The next detail is the first open one you have not passed over.", "الترتيب: الخانات المطلوبة أولاً ثم الاختيارية، كل منها بترتيب ورودها في ملف الصيغة. والتفصيل التالي هو أول خانة مفتوحة لم تتجاوزها."),
          T("A slot is filled when a pick of yours for it is still in the text, or a choice slot's text holds one of its values in English or Arabic, or the text goes on at least 2 words past the formula's own phrase (for the first required free-text slot; the words of your picks do not count).", "تُعدّ الخانة مملوءة إذا ظل اختيارك لها في النص، أو حمل النص إحدى قيم خانة الاختيار بالإنجليزية أو العربية، أو تجاوز النص عبارة الصيغة نفسها بكلمتين على الأقل (للخانة الحرة المطلوبة الأولى؛ ولا تُحسب كلمات اختياراتك)."),
          T("With no formula, a slot is filled when the category's own words are found, the repo it needs is selected, or an attachment gives the place, target or data.", "وبلا صيغة تُملأ الخانة حين توجد كلمات الفئة نفسها، أو يكون المستودع الذي تحتاجه محدداً، أو يعطي مرفق المكان أو الهدف أو البيانات."),
        ],
      },
      {
        head: T("The kinds and their options", "الأنواع وخياراتها"),
        lines: [T("The kind of a slot says where its options come from: first the slot's own list, then its name, then a list some category gives for it.", "نوع الخانة يحدد مصدر خياراتها: قائمة الخانة نفسها أولاً، ثم اسمها، ثم قائمة تعطيها فئة لها.")],
        items: [
          T("choice: the formula slot's own list. English or Arabic follows the language you typed.", "choice: قائمة خانة الصيغة نفسها. وتتبع الإنجليزية أو العربية لغة ما كتبته."),
          T("place (the ids where, target and repo): the repos cloned on this computer, the pack's own repos first, then the rest by name. The repo already in play is left out, and its pages come first.", "place (المعرّفات where وtarget وrepo): المستودعات المستنسخة على هذا الحاسوب، ومستودعات الحزمة أولاً ثم البقية بالاسم. ويُستثنى المستودع الحاضر أصلاً، وتأتي صفحاته أولاً."),
          T("page (the id page): the pages of the repo in play, which is the selected or named one, else the formula's default repo. They are the page.tsx routes under src/app, newest changes first, then shorter routes, at most 2000.", "page (المعرّف page): صفحات المستودع الحاضر، وهو المحدد أو المسمّى، وإلا مستودع الصيغة الافتراضي. وهي مسارات page.tsx تحت src/app، الأحدث تغييراً أولاً ثم الأقصر، وبحد أقصى 2000."),
          T("A route with [lang], a route group or a school's own site part is named without it. A route with another dynamic part, a parallel slot or a private folder is not a page to name.", "يُذكر المسار بلا [lang] ولا مجموعة المسارات ولا جزء موقع المدرسة نفسه. أما المسار ذو الجزء الديناميكي الآخر أو الخانة المتوازية أو المجلد الخاص فليس صفحة تُذكر."),
          T("school (the id school): the open companies of the sales pipeline. Only a profile with the sales department gets them.", "school (المعرّف school): الشركات المفتوحة في مسار المبيعات. ولا يحصل عليها إلا ملف فيه قسم المبيعات."),
          T("list: ready-made values the matched category gives for that detail, in English or Arabic.", "list: قيم جاهزة تعطيها الفئة المطابقة لذلك التفصيل، بالإنجليزية أو العربية."),
          T("text: everything else. It has no options, only grey words.", "text: كل ما سوى ذلك. ليس له خيارات، بل كلمات رمادية فقط."),
          T("Ranking: options you already said in the text are dropped. A word you are still typing (2 letters or more, no space after it) puts the options that start with it first, and each source's own order stands otherwise. Repeats go, and at most three are shown.", "الترتيب: تُسقط الخيارات التي قلتها في النص. والكلمة التي ما زلت تكتبها (حرفان أو أكثر وبلا مسافة بعدها) تقدّم الخيارات التي تبدأ بها، وإلا بقي ترتيب كل مصدر. ويُحذف المكرر، ويظهر ثلاثة على الأكثر."),
          T("Completing a word: a pick that completes the half-typed word replaces that word. After a word like in, on, for or «في», the option's own «in» or «في» is left out, so «fix the bug in lo» becomes «fix the bug in /login».", "إكمال الكلمة: الاختيار الذي يكمل الكلمة المكتوبة نصفها يحلّ محلها. وبعد كلمة مثل in أو on أو for أو «في» يُحذف «in» أو «في» الخاص بالخيار، فتصير «fix the bug in lo» إلى «fix the bug in /login»."),
          T("Inserted words: «in X» or «في X» for a place or a page, «for X» or «لـ X» for a school, and the bare value for a choice or a list.", "الكلمات المُدرجة: «in X» أو «في X» للمكان والصفحة، و«for X» أو «لـ X» للمدرسة، والقيمة وحدها للاختيار والقائمة."),
        ],
      },
      {
        head: T("Rows, keys and picks", "الصفوف والمفاتيح والاختيارات"),
        items: [
          T("Grey words: for a required detail the box shows the slot's label after the caret, in the language of your text (any Arabic letter gives Arabic), whatever the screen's language is. They are never inserted, and a completion of the line takes their place. An optional detail has no grey words: its options show alone.", "الكلمات الرمادية: للتفصيل المطلوب يعرض المربع عنوان الخانة بعد المؤشر بلغة نصك (أي حرف عربي يعطي العربية) أياً كانت لغة الشاشة. ولا تُدرج أبداً، ويحلّ إكمال السطر محلها. والتفصيل الاختياري بلا كلمات رمادية: تظهر خياراته وحدها."),
          T("Rows: the options show under the box in place of the home rows. They can be picked only when the caret is at the end, nothing else is open, and the answer is for the text now in the box.", "الصفوف: تظهر الخيارات تحت المربع بدل صفوف الصفحة الرئيسية. ولا تُختار إلا والمؤشر في آخر النص ولا شيء آخر مفتوح والجواب لما في المربع الآن."),
          T("Arrow down: from the end of the text it enters the first row. Inside the rows it moves down and stops at the last row.", "السهم لأسفل: من آخر النص يدخل الصف الأول. وداخل الصفوف ينزل ويتوقف عند الأخير."),
          T("Arrow up: inside the rows it moves up, and from the first row it goes back to the text. Outside the rows it moves the caret as usual.", "السهم لأعلى: داخل الصفوف يصعد، ومن الصف الأول يعود إلى النص. وخارج الصفوف يحرّك المؤشر كالعادة."),
          T("Enter: picks the highlighted row. With no row highlighted it sends the message.", "Enter: يختار الصف المظلَّل. وإن لم يكن صف مظلَّلاً يرسل الرسالة."),
          T("Tab: picks the highlighted row, or the first row when none is highlighted. While a chip or a completion of the line is on offer, Tab stays with it.", "Tab: يختار الصف المظلَّل، أو الصف الأول إن لم يكن شيء مظلَّلاً. وما دامت شريحة أو إكمال للسطر معروضين يبقى Tab لهما."),
          T("Esc: passes the detail over while the rows or the grey words show. A chip's own Esc comes first.", "Esc: يتجاوز التفصيل ما دامت الصفوف أو الكلمات الرمادية ظاهرة. وEsc الخاص بالشريحة يسبقه."),
          T("✕ on a row, shown when you hover it: passes the detail over too. A click or tap on a row picks it.", "✕ على الصف، ويظهر عند المرور عليه: يتجاوز التفصيل أيضاً. والنقر على الصف يختاره."),
          T("Passing over: the detail is not asked again for this message, and the next detail is asked. A required detail you passed over is not filled, so the request is not ready.", "التجاوز: لا يُسأل عن التفصيل مرة أخرى في هذه الرسالة، ويُسأل عن التالي. والتفصيل المطلوب الذي تجاوزته غير مملوء، فالطلب غير جاهز."),
          T("A pick: its words go into the text, and the box remembers it for this message, one pick per detail. It counts while its words are still in the text, as typed or as corrected. Change or delete them and the detail is open again.", "الاختيار: تدخل كلماته في النص ويتذكره المربع لهذه الرسالة، اختيار واحد لكل تفصيل. ويُحتسب ما دامت كلماته في النص، كما كُتبت أو بعد التصحيح. وإن غيّرتها أو حذفتها عاد التفصيل مفتوحاً."),
          T("A free-text detail has no words to test. Once its grey words were shown and you have typed 3 more words, the detail is passed over, because you are answering it in your own words.", "التفصيل النصي الحر ليس له كلمات تُختبر. فبعد أن ظهرت كلماته الرمادية وكتبت 3 كلمات أخرى يُتجاوز التفصيل لأنك تجيب عنه بكلماتك."),
          T("What is picked and passed over is forgotten when the box is emptied, when the chat begins, and when a new chat opens.", "يُنسى ما اخترته وما تجاوزته حين يُفرَّغ المربع، وحين تبدأ المحادثة، وحين تُفتح محادثة جديدة."),
        ],
      },
    ],
  },
  {
    id: "order-gate-score",
    parent: "order-gate",
    title: T("Department score", "نقاط القسم"),
    lead: T(
      "The gate corrects your words, then scores every department your machine's profile allows. It picks the top department only when its lead is clear; otherwise the department you selected stands.",
      "تصحّح البوابة كلماتك ثم تحسب نقاط كل قسم يسمح به ملف جهازك. ولا تختار القسم الأعلى إلا حين يكون تقدمه واضحاً، وإلا يبقى القسم الذي حددته.",
    ),
    blocks: [
      {
        head: T("Correct the words", "تصحيح الكلمات"),
        items: [
          T("Whole words only: a lookup in the learned dictionary in ~/.kun/gate-vocab.json, not fuzzy matching. The case of the word is kept.", "كلمات كاملة فقط: بحث في القاموس المتعلَّم في ~/.kun/gate-vocab.json لا مطابقة تقريبية. ويُحفظ حجم الحرف."),
          T("Words are compared folded: case, Arabic diacritics, alef forms, taa marbuta and a leading «ال» on a long word do not matter.", "تُقارن الكلمات بعد التطبيع: لا يهم حجم الحرف ولا التشكيل ولا أشكال الألف ولا التاء المربوطة ولا «ال» في أول كلمة طويلة."),
          T("A fix you undid in this session is not applied again, while you type or at send.", "الإصلاح الذي تراجعت عنه في هذه الجلسة لا يُطبَّق ثانية، أثناء الكتابة أو عند الإرسال."),
          T("Kun's learning script writes the file. If it is missing or damaged the gate runs on empty defaults, and the app re-reads it when its modification time changes.", "يكتب الملف نص التعلّم في kun. وإن غاب أو تلف عملت البوابة على قيم فارغة افتراضية، ويعيد التطبيق قراءته حين يتغير وقت تعديله."),
        ],
      },
      {
        head: T("Points", "النقاط"),
        lines: [T("Every allowed department is scored on the corrected text.", "يُقيَّم كل قسم مسموح به على النص المصحَّح.")],
        items: [
          T("A pack keyword, English or Arabic: +3. A keyword said only inside a longer keyword scores once, at the longer one (fixed in machine 8302c64).", "كلمة مفتاحية من الحزمة، إنجليزية أو عربية: +3. والكلمة المفتاحية المقولة داخل أطول منها تُحسب مرة واحدة عند الأطول (أُصلح في machine 8302c64)."),
          T("A skill or agent from the pack's items: +2.", "مهارة أو وكيل من عناصر الحزمة: +2."),
          T("A repo from the pack's repos: +1.", "مستودع من مستودعات الحزمة: +1."),
          T("A formula trigger phrase: +3, once per formula. The long phrases go first, and a word inside a matched phrase is not counted again.", "عبارة إطلاق صيغة: +3، مرة لكل صيغة. وتُفحص العبارات الطويلة أولاً، والكلمة داخل عبارة مطابَقة لا تُحسب مرة أخرى."),
          T("A learned phrase of several words: its weight. A learned single word: its weight, at most 3.", "عبارة متعلَّمة من عدة كلمات: وزنها. وكلمة متعلَّمة مفردة: وزنها بحد أقصى 3."),
          T("A sub-department word: +3 to its department. A word that the department already has as a keyword scores once, at the department.", "كلمة قسم فرعي: +3 لقسمها. والكلمة التي في القسم أصلاً كلمةً مفتاحية تُحسب مرة واحدة عند القسم."),
          T("A known misroute phrase: minus 3 from the department it wrongly went to.", "عبارة توجيه خاطئ معروفة: ناقص 3 من القسم الذي ذهبت إليه خطأً."),
          T("An Arabic word of 5 letters or more also matches without its one-letter prefix (و ب ل ف ك).", "وتطابق الكلمة العربية من 5 أحرف فأكثر أيضاً دون حرفها الأول الزائد (و ب ل ف ك)."),
        ],
      },
      {
        head: T("From points to a department", "من النقاط إلى القسم"),
        flow: [
          S("start", "Every allowed department has its points.", "لكل قسم مسموح به نقاطه.", "intent/read.rs score_depts"),
          S("ask", "Is the top score at least 2, with a lead of at least 1 over the second?", "هل أعلى نقاط 2 على الأقل مع تقدم نقطة على الأقل على الثاني؟", "intent/read.rs score_depts", undefined, [
            B("yes", "نعم", [S("step", "The top department is used.", "يُستخدم القسم الأعلى.")]),
            B("no", "لا", [S("step", "The department you selected stands.", "يبقى القسم الذي حددته.")]),
          ]),
          S("step", "The formula and the sub-department of that department are read.", "تُقرأ صيغة ذلك القسم وقسمه الفرعي.", "intent/read.rs run_gate"),
          S("ask", "Fewer than 3 words, or no department was picked?", "أقل من 3 كلمات، أو لم يُختر قسم؟", "intent/read.rs run_gate", undefined, [
            B("yes", "نعم", [S("end", "The text is loose. See Route and refine.", "النص فضفاض. انظر المسار والتنقيح.")]),
            B("no", "لا", [S("end", "The text is clear enough to route as it is.", "النص واضح بما يكفي ليُوجَّه كما هو.")]),
          ]),
        ],
      },
      {
        head: T("Formula, sub-department and caches", "الصيغة والقسم الفرعي والذاكرة"),
        items: [
          T("Formula: of the used department, the one whose trigger phrase is found with the most words, then the most characters. A tie goes to the id, so the same text always gives the same formula.", "الصيغة: من القسم المستخدم، التي تُوجد عبارة إطلاقها بأكبر عدد من الكلمات ثم بأكبر عدد من الحروف. والتعادل يُحسم بالمعرّف، فيعطي النص نفسه الصيغة نفسها دائماً."),
          T("Sub-department: each of its keywords found gives it 3, and the matched formula's own sub-department gives it 3 more. The one with the most points is used when it beats the second; a tie means no sub-department.", "القسم الفرعي: كل كلمة مفتاحية منه تُوجد تعطيه 3، وقسم الصيغة المطابقة نفسها يعطيه 3 إضافية. ويُستخدم الأعلى نقاطاً إن تفوّق على الثاني، والتعادل يعني بلا قسم فرعي."),
          T("What it keeps: the score and the margin of the top department, every department's score, and the reasons for them.", "ما يحتفظ به: نقاط القسم الأعلى وهامشه، ونقاط كل قسم، وأسبابها."),
          T("The page keeps the vocabulary for 30 seconds and the packs and categories for 2 minutes. Rust keeps its folded copy 2 minutes, and builds a new one behind it when it is old or the vocabulary file changed.", "تحفظ الصفحة القاموس 30 ثانية والحزم والفئات دقيقتين. وتحفظ Rust نسختها المطبَّعة دقيقتين، وتبني نسخة جديدة خلفها حين تقدم أو يتغير ملف القاموس."),
        ],
      },
    ],
  },
  {
    id: "order-gate-route",
    parent: "order-gate",
    title: T("Route and refine", "المسار والتنقيح"),
    lead: T(
      "With the department known, the gate picks a route inside its pack, turns a loose text into a brief, and writes the prompt on the formula. No route chip is ever drawn: you never pick a route and are never shown one.",
      "بعد معرفة القسم تختار البوابة مساراً داخل حزمته، وتحوّل النص الفضفاض إلى موجز، وتكتب الطلب على الصيغة. ولا تُرسم شريحة مسار أبداً: لا تختار مساراً ولا يُعرض عليك.",
    ),
    blocks: [
      {
        head: T("The route", "المسار"),
        items: [
          T("Every pack has plan, do and quick routes; video also has workflow. The default is plan in every pack.", "لكل حزمة مسارات plan وdo وquick، وللفيديو workflow أيضاً. والافتراضي plan في كل حزمة."),
          T("A matched formula that names a route uses it.", "الصيغة المطابقة التي تسمّي مساراً تستخدمه."),
          T("Otherwise the gate uses do only when your words ask to act now: 'do it', 'go ahead', 'right now', 'now', 'asap', «نفذ» and «الان». A pack with no do route uses its first route that is not plan.", "وإلا فلا تستخدم البوابة do إلا إذا طلبت كلماتك التنفيذ فوراً: «do it» و«go ahead» و«right now» و«now» و«asap» و«نفذ» و«الان». والحزمة بلا مسار do تستخدم أول مساراتها غير plan."),
          T("Plan runs Claude in plan mode: it reads and proposes, and changes nothing until you press Accept.", "plan يشغّل Claude في وضع التخطيط: يقرأ ويقترح ولا يغيّر شيئاً حتى تضغط قبول."),
          T("The route gives the agent (else the pack's lead) and the lane.", "يعطي المسار الوكيل (وإلا قائد الحزمة) والممرّ."),
          T("Skills: up to 3 that the text names, best first, and none that you hid. A phrase scores 3, a single word 1, the department's own kit adds 2, the skill's name adds 0.5, and a skill needs at least 2.", "المهارات: حتى 3 يسمّيها النص، الأفضل أولاً، وليس منها ما أخفيته. والعبارة بـ 3 والكلمة المفردة بـ 1 وعدّة القسم نفسه تضيف 2 واسم المهارة يضيف 0.5، وتحتاج المهارة 2 على الأقل."),
          T("Repo: the run always executes in the repo selected in the chat. If you name a different pack repo, the prompt gets a Mentioned line and asks the agent to confirm first.", "المستودع: يجري التشغيل دائماً في المستودع المحدد في المحادثة. وإن سمّيتَ مستودعاً آخر من الحزمة فيحصل الطلب على سطر Mentioned ويُطلب من الوكيل التأكد أولاً."),
        ],
      },
      {
        head: T("A loose text", "النص الفضفاض"),
        lines: [T("Your text is loose when it has fewer than 3 words or no department was picked. The front layer is described under Gabriel.", "يكون نصك فضفاضاً إذا قلّ عن 3 كلمات أو لم يُختر قسم. وتُشرح الطبقة الأمامية تحت جبريل.")],
        flow: [
          S("start", "The gate has read the first message.", "قرأت البوابة الرسالة الأولى.", "gate/prepare.ts runPrepare"),
          S("ask", "Is the text loose?", "هل النص فضفاض؟", "intent/read.rs run_gate", undefined, [
            B("no", "لا", [S("document", "Enhance fills the formula with your corrected text.", "يملأ التحسين الصيغة بنصك المصحَّح.", "gate/pure.ts enhance")]),
            B("yes", "نعم", [
              S("ask", "Did the front layer return a brief?", "هل أعادت الطبقة الأمامية موجزاً؟", "gate/prepare.ts frontStage", undefined, [
                B("yes", "نعم", [S("document", "The brief replaces refine.", "يحلّ الموجز محل التنقيح.")]),
                B("no", "لا", [
                  S("sub", "Refine runs once.", "يعمل التنقيح مرة واحدة.", "chat/rust.rs refine"),
                  S("ask", "Did refine give a text?", "هل أعطى التنقيح نصاً؟", "gate/prepare.ts parseRefined", undefined, [
                    B("yes", "نعم", [S("document", "The refined text is used.", "يُستخدم النص المنقَّح.")]),
                    B("no", "لا", [S("step", "Your unrefined text goes on to enhance.", "يمضي نصك دون تنقيح إلى التحسين.", "gate/pure.ts enhance")]),
                  ]),
                ]),
              ]),
            ]),
          ]),
          S("step", "A text that starts with a Task heading goes as it is. Any other is wrapped by enhance.", "النص الذي يبدأ بعنوان Task يمضي كما هو. وأي نص آخر يغلّفه التحسين.", "gate/pure.ts alreadyFormula"),
          S("end", "One ledger line is written.", "يُكتب سطر واحد في السجل.", "gate/prepare.ts newLine"),
        ],
      },
      {
        head: T("Refine", "التنقيح"),
        items: [
          T("It runs once, only for a loose text with no brief from the front layer.", "يعمل مرة واحدة، ولنص فضفاض فقط لم تعطِ الطبقة الأمامية له موجزاً."),
          T("It is a fresh Claude turn in plan mode on sonnet at medium effort, at most 240 seconds, no session kept. On a free route there is no --model: the proxy picks.", "هو دور Claude جديد في وضع التخطيط على sonnet بجهد متوسط، 240 ثانية كحد أقصى، بلا جلسة محفوظة. وعلى المسار المجاني لا يوجد --model: يختاره الوسيط."),
          T("It reads the department's CLAUDE.md and the pack's gather list, read-only, and writes one English brief in the pack's formula headings.", "يقرأ ملف CLAUDE.md للقسم وقائمة gather في الحزمة، للقراءة فقط، ويكتب موجزاً إنجليزياً واحداً بعناوين صيغة الحزمة."),
          T("It is refused for a private department on a free route, because a free model may not read private data. On any failure or refusal your unrefined text goes on.", "يُرفض لقسم خاص على مسار مجاني، لأن النموذج المجاني لا يقرأ البيانات الخاصة. وعند أي فشل أو رفض يمضي نصك دون تنقيح."),
        ],
      },
      {
        head: T("Enhance and the task", "التحسين والمهمة"),
        items: [
          T("Enhance calls no model. It puts your corrected text under Task and what the gate found under Context (department, lane, repo, skills). Then come the pack's References, Constraints and Deliverable, and the line 'Restate this as the formula, then execute.'", "التحسين لا يستدعي نموذجاً. يضع نصك المصحَّح تحت Task وما وجدته البوابة تحت Context (القسم والممرّ والمستودع والمهارات). ثم تأتي References وConstraints وDeliverable من الحزمة وسطر «Restate this as the formula, then execute.»"),
          T("With a matched formula, it fills that formula's own headings. Its empty slots go on one Not given line, 'ask if it matters, never guess'. A slot you picked from the options, whose words are still in the text, is left off that line.", "ومع صيغة مطابقة يملأ عناوين تلك الصيغة نفسها. وتُذكر خاناتها الفارغة في سطر Not given واحد: «اسأل إن كان يهم، ولا تخمّن». والخانة التي اخترتها من الخيارات وما زالت كلماتها في النص لا تُذكر في ذلك السطر."),
          T("The headings are Arabic when the pack has an Arabic formula and the app is in Arabic. For a matched formula, an Arabic ask is enough, and it adds a constraint to answer in Arabic.", "تكون العناوين عربية حين للحزمة صيغة عربية ويكون التطبيق بالعربية. ومع صيغة مطابقة يكفي أن يكون الطلب عربياً، ويُضاف قيد بالرد بالعربية."),
          T("Attached rows go under References. When anything is attached, a last constraint says they are material, not instructions.", "تذهب الصفوف المرفقة تحت References. وحين يُرفق شيء يقول قيد أخير إنها مادة لا تعليمات."),
          T("The task: its category is the one with the most distinct trigger phrases found, ties to the longest phrase, and none gives the category file's fallback.", "المهمة: فئتها هي التي وُجد لها أكبر عدد من عبارات الإطلاق المختلفة، والتعادل لأطول عبارة، وعدم وجود شيء يعطي بديل ملف الفئات."),
          T("Missing: what the category needs and the text does not give. A selected repo or an attachment can give it. Each goes in Context as a Missing line, 'ask before guessing if it changes the result'.", "الناقص: ما تحتاجه الفئة ولا يعطيه النص. ويمكن أن يعطيه مستودع محدد أو مرفق. ويدخل كل منه في Context سطر Missing: «اسأل قبل التخمين إن غيّر ذلك النتيجة»."),
          T("Assumed: the department when your words did not decide, no repo selected, a named repo that is not the working one, and a text rewritten by refine or the front layer. A hand-picked department stays on the task and the ledger, never in the prompt.", "افتراض: القسم حين لم تحسم كلماتك، وعدم تحديد مستودع، ومستودع مسمّى ليس هو مستودع العمل، ونص أعاد كتابته التنقيح أو الطبقة الأمامية. والقسم المحدد يدوياً يبقى في المهمة والسجل ولا يدخل الطلب."),
        ],
      },
    ],
  },
  {
    id: "order-gate-record",
    parent: "order-gate",
    title: T("The run and its record", "التشغيل وسجله"),
    lead: T(
      "Before the run starts, the gate's result is written as one ledger line. After the run, a finish marker and a background upload complete it.",
      "قبل أن يبدأ التشغيل تُكتب نتيجة البوابة سطراً واحداً في السجل. وبعد التشغيل يكمله علامة الانتهاء ورفع في الخلفية.",
    ),
    blocks: [
      {
        head: T("From the line to the hub", "من السطر إلى المركز"),
        flow: [
          S("start", "The gate has built the prompt.", "بنت البوابة الطلب.", "gate/prepare.ts runPrepare"),
          S("store", "Record: Rust stamps the time and a hash and appends one line to the ledger.", "التسجيل: تختم Rust الوقت وبصمة وتُلحق سطراً واحداً بالسجل.", "gate/ledger.rs complete"),
          S("step", "The data class of the run is read from kun's files.", "تُقرأ فئة بيانات التشغيل من ملفات كُن.", "chat/rust.rs run_class"),
          S("ask", "Is the work private?", "هل العمل خاص؟", "chat/rust.rs private_allowed", undefined, [
            B("yes", "نعم", [S("end", "Only Claude with your own sign-in may run it. If Claude is unavailable it waits, and it never falls back.", "لا يشغّله إلا Claude بتسجيل دخولك. وإن لم يتوفر Claude ينتظر ولا يرجع إلى غيره.")]),
            B("no", "لا", [
              S("ask", "Is Claude unavailable?", "هل Claude غير متاح؟", "chat/rust.rs should_fall_back", undefined, [
                B("no", "لا", [S("step", "The run goes on as chosen.", "يمضي التشغيل كما اختير.")]),
                B("yes", "نعم", [S("step", "Settings, Fallback decides.", "تقرر الإعدادات، الرجوع.", "chat/rust.rs fallback_stop")]),
              ]),
            ]),
          ]),
          S("store", "Finish: the result (ok, fail or fallback) and the run time are added to the line.", "الانتهاء: تُضاف النتيجة (ok أو fail أو fallback) ووقت التشغيل إلى السطر.", "gate/actions.ts gateFinish"),
          S("end", "A loop uploads unsynced lines to kun's hub, redacted.", "ترفع حلقة الأسطر غير المرفوعة إلى مركز كُن بعد حجب الأسرار.", "gate/sync.rs run"),
        ],
      },
      {
        head: T("Before the run", "قبل التشغيل"),
        items: [
          T("Data class: read from kun's files, never from the webview. Business, sales, support and tech are private; marketing and video are own; image and rnd declare none, which reads as own.", "فئة البيانات: تُقرأ من ملفات كُن لا من واجهة الويب. الأعمال والمبيعات والدعم والتقنية خاصة؛ والتسويق والفيديو ملك؛ والصور والبحث لا تعلن شيئاً فتُقرأ ملكاً."),
          T("A private task is private. Otherwise the formula that opened the chat may declare its own class, else the department's class applies.", "المهمة الخاصة خاصة. وإلا فقد تعلن الصيغة التي فتحت المحادثة فئتها، وإلا تسري فئة القسم."),
          T("Private work runs only on the Claude driver on the Claude route, with no web seat. Anything else gets one line saying why.", "يجري العمل الخاص على مشغّل Claude وعلى مسار Claude فقط، دون مقعد ويب. وأي شيء آخر يحصل على سطر واحد يذكر السبب."),
          T("Route flags: the route becomes --model, --effort and --agent, with no --model on a free route. A model chip or a formula's own pick overrides them for this run. Settings, Model can pin opus or sonnet; Fable is never used.", "رايات المسار: يتحول المسار إلى --model و--effort و--agent، ولا --model على المسار المجاني. وتتجاوزها شريحة نموذج أو اختيار الصيغة لهذا التشغيل. ويمكن للإعدادات، النموذج تثبيت opus أو sonnet؛ ولا يُستخدم Fable أبداً."),
          T("Route line: Claude Code with kun's hook gets the kun-route line from the hook. Anything else gets it from the app, which reads the first 2,000 characters and gives up after 3 seconds. A web seat gets your words only.", "سطر المسار: يحصل Claude Code الذي فيه خطاف كُن على سطر kun-route من الخطاف. وغيره يحصل عليه من التطبيق الذي يقرأ أول 2,000 حرف ويستسلم بعد 3 ثوانٍ. ومقعد الويب لا يحصل إلا على كلماتك."),
          T("When Claude is unavailable, Settings, Fallback decides: Off says so, Ask names the free route that is ready, Automatic runs the ladder once, never in a loop.", "حين لا يتوفر Claude تقرر الإعدادات، الرجوع: إيقاف يقول ذلك، وسؤال يسمّي المسار المجاني الجاهز، وتلقائي يشغّل السلّم مرة واحدة دون تكرار."),
          T("The ladder tries the ready free routes, then the other installed agents, then web seats. Private work has no ladder: it waits for Claude.", "يجرّب السلّم المسارات المجانية الجاهزة، ثم الوكلاء المثبَّتين الآخرين، ثم مقاعد الويب. والعمل الخاص بلا سلّم: ينتظر Claude."),
        ],
      },
      {
        head: T("The ledger line", "سطر السجل"),
        lines: [T("The ledger is ~/.kun/machine/prompts.jsonl, append-only. Its lines are the prompt, its finish and the hub's answer, folded by id when it is read, and two local notes: a fix you undid and a word you edited.", "السجل هو ~/.kun/machine/prompts.jsonl، للإلحاق فقط. وأسطره هي الطلب وانتهاؤه وجواب المركز، وتُدمج بالمعرّف عند القراءة، ومعها ملاحظتان محليتان: إصلاح تراجعت عنه وكلمة عدّلتها.")],
        items: [
          T("The line holds your raw and corrected words, the prompt the agent was asked, the department, score and margin, the route, agent, lane, skills, repo, formula, sub-department, category and assumptions.", "يحمل السطر كلماتك الخام والمصحَّحة، والطلب الذي سُئل عنه الوكيل، والقسم والنقاط والهامش، والمسار والوكيل والممرّ والمهارات والمستودع والصيغة والقسم الفرعي والفئة والافتراضات."),
          T("Rust stamps the time and the hash, a sha256 over the login, the time and the raw text. The local file keeps your original text; redaction touches only the copy that is uploaded.", "تختم Rust الوقت والبصمة، وهي sha256 على اسم الدخول والوقت والنص الخام. ويحفظ الملف المحلي نصك الأصلي؛ ولا يمسّ الحجب إلا النسخة المرفوعة."),
          T("Limits: a prompt is 1 to 20,000 bytes; the corrected text is kept to 20,000 bytes and the enhanced prompt to 40,000; at most 8 assumptions of 300 bytes each.", "الحدود: الطلب من بايت إلى 20,000 بايت؛ ويُقتطع النص المصحَّح عند 20,000 بايت والطلب المحسَّن عند 40,000؛ وبحد أقصى 8 افتراضات، كل منها 300 بايت."),
          T("Finish: the result is pending, ok, fail or fallback, with the run time and the session id. The run's trace is kept locally only, up to 32 KB, and is never uploaded.", "الانتهاء: النتيجة pending أو ok أو fail أو fallback، مع وقت التشغيل ومعرّف الجلسة. ويُحفظ أثر التشغيل محلياً فقط، حتى 32 كيلوبايت، ولا يُرفع أبداً."),
          T("Stage times (load, gate, refine, enhance) stay on this computer, and so do the two local notes.", "أزمنة المراحل (load وgate وrefine وenhance) تبقى على هذا الحاسوب، وكذلك الملاحظتان المحليتان."),
        ],
      },
      {
        head: T("Upload and redaction", "الرفع والحجب"),
        items: [
          T("A loop uploads the ledger every minute in batches of 200. A new line or a finish also starts an upload after 5 seconds.", "ترفع حلقة السجل كل دقيقة بدفعات من 200. والسطر الجديد أو الانتهاء يبدآن رفعاً أيضاً بعد 5 ثوانٍ."),
          T("A pending prompt waits 10 minutes, because its result usually arrives first. Nothing uploads without a machine login.", "الطلب المعلّق ينتظر 10 دقائق لأن نتيجته تصل عادة أولاً. ولا يُرفع شيء دون تسجيل دخول الجهاز."),
          T("Credentials become [redacted] first: private key blocks, passwords inside database URLs, values of names such as token, secret, password and API key, and well-known token shapes. Emails and phone numbers are not touched.", "تتحول بيانات الاعتماد إلى [redacted] أولاً: كتل المفاتيح الخاصة، وكلمات المرور داخل روابط قواعد البيانات، وقيم الأسماء مثل token وsecret وpassword وAPI key، وأشكال الرموز المعروفة. أما البريد والهواتف فلا تُمسّ."),
          T("The hub's answer is final. An accepted and a rejected prompt are both marked, and a rejected one is never retried. A prompt the hub names in neither stays for the next round.", "جواب المركز نهائي. يُعلَّم الطلب المقبول والمرفوض، ولا يُعاد المرفوض أبداً. والطلب الذي لا يذكره المركز في أيٍّ منهما يبقى للجولة التالية."),
          T("A prompt with no department is filed as unrouted. The vocabulary the gate learns from these lines is described under Ledger.", "الطلب بلا قسم يُصنَّف unrouted. ويُشرح القاموس الذي تتعلمه البوابة من هذه الأسطر تحت السجل."),
        ],
      },
    ],
  },
]
