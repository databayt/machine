// docs/stations/chat-detail — what the dialog of each card of the Chat flow (chat-chart.ts) tells: why it is done this way, what happens when it
// fails, and where to read more. Keyed by the card's English text (unique in the chart; pure.test.ts checks that every card has an entry and no
// entry is left over). Write what is true in the code today. A card's own line (its `note`) is shown too, so do not repeat it.
import type { Text } from "../config.ts"
import { T } from "./helpers.ts"

export interface StepDetail {
  /** What a question (a diamond) decides. Cards have a `note` for this. */
  does?: Text
  /** Why it is done this way. */
  why: Text
  /** What happens when it fails or cannot run. */
  fails: Text
  /** More to read. The card's own `code` is always listed first; `code` here adds more ("<path under src/components> <name>"). */
  refs?: {
    code?: string[]
    /** Issues like "machine#90", or decisions like "D-20261207-chat-front-layer-haiku". */
    issues?: string[]
    /** The id of a docs page that tells more. */
    page?: string
  }
}

export const CHAT_DETAIL: Record<string, StepDetail> = {
  // ---- 1. The home opens ----
  "You open Kun": {
    why: T(
      "The home must know where you work before it offers anything. The repo is saved in Settings for each department. The sub-department and the block are saved in the page's own storage.",
      "تحتاج الشاشة إلى معرفة أين تعمل قبل أن تعرض أي شيء. يُحفظ المستودع في الإعدادات لكل قسم، ويُحفظ القسم الفرعي والبلوك في تخزين الصفحة نفسها.",
    ),
    fails: T(
      "A saved repo that is no longer on your menu is replaced by the first one on it. If the profile cannot be read, the department and repo selects do not show. Where the page cannot store (private mode), your picks last only until it closes.",
      "إن لم يعد المستودع المحفوظ في قائمتك حلّ محله أول مستودع فيها. وإن تعذّرت قراءة الملف لم يظهر اختيار القسم والمستودع. وإن لم تستطع الصفحة الحفظ (وضع خاص) بقيت اختياراتك حتى تُغلق فقط.",
    ),
    refs: { code: ["chat/repos.ts pickRepo", "menu/use-department.ts useDepartment"], issues: ["machine#83"] },
  },
  "It gathers what you may want": {
    why: T(
      "The station knows the board and scores every candidate once. The app then ranks them again on this computer, so a new sub-department, block or model pick needs no new call.",
      "تعرف المحطة اللوحة وتقيّم كل مرشّح مرة واحدة. ثم يعيد التطبيق ترتيبها على هذا الجهاز، فلا يحتاج اختيار قسم فرعي أو بلوك أو نموذج جديد إلى طلب آخر.",
    ),
    fails: T(
      "It is asked again only when the department, the repo or the health light changes, and it never holds the home back. If the full list fails or is empty, the older board is used. If that is empty too, the pack's quick actions show.",
      "يُسأل من جديد فقط حين يتغير القسم أو المستودع أو ضوء الصحة، ولا يؤخر الشاشة أبداً. وإن فشلت القائمة الكاملة أو كانت فارغة استُخدمت اللوحة الأقدم. وإن كانت فارغة أيضاً ظهرت إجراءات الحزمة السريعة.",
    ),
    refs: { code: ["chat/options.ts homeOptions", "chat/score.ts DEFAULT_WEIGHTS"], issues: ["machine#83"] },
  },
  "It shows the best three": {
    why: T(
      "Three rows fit the box. Each candidate gets a score from signals such as what waits for you, your recent work, the sprint, your picks and what you type. Ties break the same way every time, and at most two rows share a family.",
      "ثلاثة صفوف تتسع لها الشاشة. ينال كل مرشّح درجة من إشارات مثل ما ينتظرك وعملك الأخير والسبرنت واختياراتك وما تكتبه. وتُحسم التعادلات بالطريقة نفسها دائماً، ولا يتشارك أكثر من صفين في العائلة نفسها.",
    ),
    fails: T(
      "A row you hide counts against it for 7 days, and so does a row shown three times and never tapped. Neither is removed. A candidate that needs a repo, block or issue you have not picked is left out. With fewer than three candidates, fewer rows show.",
      "الصف الذي تخفيه تنخفض درجته 7 أيام، وكذلك الصف الذي ظهر ثلاث مرات ولم تلمسه. ولا يُحذف أيٌّ منهما. ويُستبعد المرشّح الذي يحتاج مستودعاً أو بلوكاً أو مهمة لم تختَرها. وإن قلّ المرشحون عن ثلاثة قلّت الصفوف.",
    ),
    refs: { code: ["chat/home-log.ts recordDismiss"], issues: ["machine#83"] },
  },
  "Tap one, or go on": {
    why: T(
      "A tap is a finished choice, so it starts. The station's script fills the formula with no model. Only a required detail that is still empty is asked, with real choices, and no agent starts before you answer.",
      "اللمس اختيار مكتمل، فيبدأ العمل. تملأ الصيغةَ سكربتُ المحطة بلا نموذج. ولا يُسأل إلا عن تفصيل مطلوب ما زال فارغاً، بخيارات حقيقية، ولا يبدأ أي وكيل قبل أن تجيب.",
    ),
    fails: T(
      "If the station cannot fill the formula, nothing starts and the option's English name goes in the box. Esc closes the questions and leaves the request in the chat with Continue. A tap during a run does nothing. A page option opens its page, and a tool option runs only a tool of the department's own pack.",
      "إن تعذّر على المحطة ملء الصيغة لم يبدأ شيء ووُضع اسم الخيار بالإنجليزية في المربع. ويغلق Esc الأسئلة ويُبقي الطلب في المحادثة مع «تابع». واللمس أثناء تشغيل لا يفعل شيئاً. وخيار الصفحة يفتح صفحته، وخيار الأداة لا يشغّل إلا أداة من حزمة القسم نفسه.",
    ),
    refs: { code: ["chat/start.ts Starter", "intent/actions.ts intentQuestions", "chat/content.tsx runOption"], issues: ["machine#106"] },
  },

  // ---- 2. Set the scene ----
  "Department": {
    why: T(
      "Rust checks the choice against your profile, so you can only pick a department your machine may use. The menu, the tabs and the options are all read for that department.",
      "يتحقق Rust من اختيارك مقابل ملفك، فلا تختار إلا قسماً يسمح به جهازك. وتُقرأ القائمة والتبويبات والخيارات كلها لهذا القسم.",
    ),
    fails: T(
      "If your profile does not allow the department, nothing changes and the old one stays.",
      "إن لم يسمح ملفك بالقسم لم يتغير شيء وبقي القديم.",
    ),
    refs: { code: ["menu/use-department.ts useDepartment"], page: "order-department" },
  },
  "Repo": {
    why: T(
      "One fixed list of databayt repos is offered, hogwarts first, and your profile may remove some. Every run is checked against this list and your profile before it starts.",
      "تُعرض قائمة ثابتة واحدة من مستودعات databayt، وhogwarts أولاً، وقد يحذف ملفك بعضها. ويُفحص كل تشغيل مقابل هذه القائمة وملفك قبل أن يبدأ.",
    ),
    fails: T(
      "If the clone fails, the pick is dropped with no message and the old repo stays. A run on a repo that is not allowed for your profile, not on the menu, or not cloned here is refused.",
      "إن فشل الاستنساخ سقط الاختيار دون رسالة وبقي المستودع القديم. ويُرفض التشغيل على مستودع لا يسمح به ملفك أو ليس في القائمة أو غير مستنسخ هنا.",
    ),
    refs: { code: ["chat/repo_menu.rs allowed_menu", "chat/repo.rs validate_repo"] },
  },
  "Sub-department": {
    why: T(
      "A department can be wide, so a sub-department narrows the tabs and lifts the options that match it. A pack may name a default one (Sales opens on Deals).",
      "قد يكون القسم واسعاً، فيضيّق القسم الفرعي التبويبات ويرفع الخيارات المطابقة له. وقد تسمّي الحزمة قسماً افتراضياً (المبيعات تفتح على الصفقات).",
    ),
    fails: T(
      "A remembered sub-department that the department no longer has is dropped. The pack's default opens instead, or the whole department when it names none.",
      "القسم الفرعي المحفوظ الذي لم يعد في القسم يُهمل، ويُفتح بدله الافتراضي في الحزمة، أو القسم كله إن لم تسمّ الحزمة شيئاً.",
    ),
    refs: { code: ["chat/context.tsx useWorkingContext"] },
  },
  "Block": {
    why: T(
      "A block gives the work a place in the repo. A picked block lifts the options that name it, and it goes with the run so the agent can find the code. With none picked, a block named in your text is used.",
      "يعطي البلوك العمل مكاناً في المستودع. والبلوك المختار يرفع الخيارات التي تذكره ويرافق التشغيل ليجد الوكيل الكود. وإن لم تختر بلوكاً استُخدم البلوك المذكور في نصك.",
    ),
    fails: T(
      "The blocks come from kun's index of the repo. If the index or the repo has none, the list is empty and the select does not show. A remembered block that is gone is dropped.",
      "تأتي البلوكات من فهرس kun للمستودع. وإن لم يكن للفهرس أو المستودع شيء كانت القائمة فارغة ولم يظهر الاختيار. والبلوك المحفوظ الذي زال يُهمل.",
    ),
    refs: { code: ["chat/actions.ts listBlocks"] },
  },

  // ---- 3. The control room ----
  "Press the gear": {
    why: T(
      "The tabs open over the box, so you keep your words and stay on the home screen. The settings are read once for a department and repo. A switch of sub-department or block only filters them, so nothing is started.",
      "تُفتح التبويبات فوق المربع فتبقى كلماتك وتظل في الشاشة الرئيسية. تُقرأ الإعدادات مرة واحدة لكل قسم ومستودع، وتبديل القسم الفرعي أو البلوك يرشّحها فقط فلا يبدأ شيء.",
    ),
    fails: T(
      "With an older kun that sends no settings, there are no tabs: only the selects show, or nothing. The Support department keeps its desk behind the gear in that case. Esc closes the panel.",
      "مع kun أقدم لا يرسل إعدادات لا تظهر تبويبات: تظهر الاختيارات فقط أو لا شيء. ويبقى مكتب الدعم خلف الترس في هذه الحالة. ويغلق Esc اللوحة.",
    ),
    refs: { code: ["gear/content.tsx GearPanel"] },
  },
  "Work here, or ask for something new?": {
    does: T(
      "It decides whether you use a tab as it is, or choose the kind, format and voice of a new request.",
      "تقرر هل تستخدم تبويباً كما هو، أم تختار نوع طلب جديد وشكله وأسلوبه.",
    ),
    why: T(
      "Both are in one panel, so you do not leave the home to move between doing and asking.",
      "كلاهما في لوحة واحدة، فلا تغادر الشاشة الرئيسية لتنتقل بين العمل والطلب.",
    ),
    fails: T(
      "A tab loads when you first open it, and only its own area waits. The tabs shown depend on the sub-department, the repo and the block.",
      "يُحمَّل التبويب عند أول فتح له، ولا تنتظر إلا منطقته. والتبويبات الظاهرة تتبع القسم الفرعي والمستودع والبلوك.",
    ),
    refs: { code: ["gear/pure.ts tabsFor"] },
  },
  "Open a tab and do it": {
    why: T(
      "A tab draws the department's own view (issues, the CRM board, social drafts, the support desk) and acts on it directly, with no message to an agent.",
      "يعرض التبويب منظور القسم نفسه (المهام، لوحة العملاء، مسودات التواصل، مكتب الدعم) ويعمل عليه مباشرة، دون رسالة إلى وكيل.",
    ),
    fails: T(
      "The Issues tab reads GitHub with gh. If gh is not signed in or not installed, the tab says so instead of listing issues. It refreshes by itself while it is visible.",
      "يقرأ تبويب المسائل GitHub عبر gh. وإن لم يكن gh مسجّل الدخول أو لم يكن مثبّتاً قال التبويب ذلك بدل عرض المسائل. ويتحدّث وحده ما دام ظاهراً.",
    ),
    refs: { code: ["tasks/issues-view.tsx IssuesTab"], page: "issues" },
  },
  "Fine-tune it in the New tab": {
    why: T(
      "Your choices write the full request through the station, so a few taps can carry every detail a formula needs. The choices are remembered for each department.",
      "تكتب اختياراتك الطلب كاملاً عبر المحطة، فتحمل لمسات قليلة كل تفصيل تحتاجه الصيغة. وتُحفظ الاختيارات لكل قسم.",
    ),
    fails: T(
      "Every change asks the station to compose again. If that fails, nothing is composed, and there is no request to send.",
      "كل تغيير يطلب من المحطة أن تكتب الطلب من جديد. وإن فشل ذلك لم يُكتب شيء ولم يجد الزر الدائري طلباً يرسله.",
    ),
    refs: { code: ["pack/actions.ts stationCompose"] },
  },
  "Send it as it is?": {
    does: T(
      "It decides whether the composed request goes now, or is first put in the box for you to change.",
      "تقرر هل يُرسل الطلب المكتوب الآن، أم يوضع أولاً في المربع لتعدّله.",
    ),
    why: T(
      "A composed request is already complete, so you may send it unseen. Tab lets you read it first.",
      "الطلب المكتوب مكتمل أصلاً، فيمكنك إرساله دون قراءة. ويتيح Tab أن تقرأه أولاً.",
    ),
    fails: T(
      "Neither path works without a composed request. With none, both do nothing.",
      "لا يعمل أيٌّ من الطريقين دون طلب مكتوب. فإن لم يوجد لم يفعلا شيئاً.",
    ),
    refs: { code: ["chat/content.tsx fillWith"] },
  },
  "The round button sends it": {
    why: T(
      "Enough means the kind is chosen and every required detail is known. Then a ring fills for 5 seconds, and any touch in the panel starts it again, so it never leaves while you are choosing. The station already wrote the request, so it skips the gate and the first layer.",
      "الاكتفاء يعني أن النوع مختار وكل تفصيل مطلوب معروف. عندها تمتلئ حلقة خلال 5 ثوانٍ، وأي لمسة في اللوحة تعيدها من البداية، فلا يذهب الطلب وأنت تختار. وقد كتبت المحطة الطلب أصلاً، فيتجاوز البوابة والطبقة الأولى.",
    ),
    fails: T(
      "The chat asks at most three things you did not choose, each on its default. Back to settings opens the panel again. Esc stops the ring, and remembered choices alone never start it. If the station cannot fill the formula, nothing is sent and the panel opens again.",
      "تسأل المحادثة عن ثلاثة أشياء على الأكثر لم تخترها، وكلٌّ على قيمته الافتراضية. وتفتح «العودة إلى الإعدادات» اللوحة من جديد. ويوقف Esc الحلقة، ولا تبدؤها الاختيارات المحفوظة وحدها. وإن تعذّر على المحطة ملء الصيغة لم يُرسل شيء وفُتحت اللوحة ثانية.",
    ),
    refs: { code: ["gear/use-enough.ts useEnough", "chat/start.ts Starter"], issues: ["machine#106"] },
  },
  "Tab puts it in the box": {
    why: T(
      "You see the whole request first and may change any word before you send it.",
      "ترى الطلب كاملاً أولاً، ويمكنك تغيير أي كلمة قبل أن ترسله.",
    ),
    fails: T(
      "If the station cannot fill the formula, the box stays as it was.",
      "إن تعذّر على المحطة ملء الصيغة بقي المربع كما كان.",
    ),
    refs: { code: ["chat/content.tsx fillWith"] },
  },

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
    refs: { code: ["chat/content.tsx ghost", "chat/composer.tsx ghostText"] },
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
    refs: { code: ["chat/content.tsx focusHere"] },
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
    refs: { code: ["chat/options.ts usableMatch", "chat/content.tsx matchText"] },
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
    refs: { code: ["chat/content.tsx retry"] },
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

  // ---- 7. Understand ----
  "The gate reads every word": {
    why: T(
      "One reader in Rust scores the departments, picks the formula and the route, and lists what is missing, so typed and spoken words follow the same rules. The References block and CRM records are not read.",
      "قارئ واحد في Rust يقيّم الأقسام ويختار الصيغة والمسار ويسرد الناقص، فتتبع الكلمات المكتوبة والمنطوقة القواعد نفسها. ولا تُقرأ كتلة المراجع ولا سجلات العملاء.",
    ),
    fails: T(
      "If Rust refuses the text (over 100,000 bytes) or the app is not running, the plain gate is used: your selected department, nothing placed, nothing missing.",
      "إن رفض Rust النص (فوق 100,000 بايت) أو لم يكن التطبيق يعمل استُخدمت بوابة بسيطة: قسمك المختار، دون تحديد شيء ودون نقص.",
    ),
    refs: { code: ["intent/actions.ts intentRead"], page: "order-gate-score" },
  },
  "Did it leave something open?": {
    does: T(
      "It decides whether the gate placed the message clearly: a department, a formula and enough words. If it did not, the first layer reads it.",
      "تقرر هل حدّدت البوابة الرسالة بوضوح: قسماً وصيغة وكلمات كافية. وإن لم تفعل قرأتها الطبقة الأولى.",
    ),
    why: T(
      "A clear message pays no wait and goes to no model.",
      "الرسالة الواضحة لا تنتظر ولا تذهب إلى أي نموذج.",
    ),
    fails: T(
      "The first layer is also skipped for an empty text, a filled formula, a text over 6000 characters, when it is turned off in Settings, and when the target is not Kun.",
      "وتُتخطى الطبقة الأولى أيضاً مع نص فارغ أو صيغة معبّأة أو نص فوق 6000 حرف، وحين تُطفأ من الإعدادات، وحين لا يكون الهدف كُن.",
    ),
    refs: { code: ["front/flow.ts gateLeftOpen"] },
  },
  "Nobody else is asked": {
    why: T(
      "A clear message needs no second reader, so it keeps the gate's department, formula and route.",
      "الرسالة الواضحة لا تحتاج قارئاً ثانياً، فتحتفظ بقسم البوابة وصيغتها ومسارها.",
    ),
    fails: T(
      "No model is called here, so nothing in this step can fail. If the gate itself could not read the text, the plain text goes on.",
      "لا يُستدعى نموذج هنا، فلا يفشل شيء في هذه الخطوة. وإن لم تستطع البوابة نفسها قراءة النص مضى النص كما هو.",
    ),
    refs: { code: ["gate/prepare.ts runPrepare"] },
  },
  "The first layer reads it": {
    why: T(
      "A small, fast model costs far less than starting a large agent just to find where a message belongs. By default it is Claude Haiku on kun's server. The key stays on the server, and the whole team shares a $10 monthly cap. Secrets are removed from the text first.",
      "نموذج صغير وسريع أرخص بكثير من تشغيل وكيل كبير لمعرفة وجهة الرسالة. وهو افتراضياً Claude Haiku على خادم kun. يبقى المفتاح على الخادم، ويتشارك الفريق سقفاً شهرياً قدره 10 دولارات. وتُزال الأسرار من النص أولاً.",
    ),
    fails: T(
      "Haiku gets 12 seconds at most, and a failure never stops a send. If Haiku cannot be reached (offline, no token, the cap), the 2B on this computer decides instead when it is installed, and Haiku is left alone for 60 seconds. Without the 2B, or after a timeout or a bad reply, the message goes on as the gate left it. A text over 6000 characters is not sent.",
      "ينال Haiku 12 ثانية كحد أقصى، ولا يوقف فشله إرسالاً أبداً. وإن تعذّر الوصول إليه (انقطاع الشبكة أو غياب الرمز أو بلوغ السقف) قرر نموذج 2B على هذا الجهاز بدلاً منه إن كان مثبّتاً، وتُرك Haiku 60 ثانية. ودون 2B، أو بعد انتهاء المهلة أو رد معيب، تمضي الرسالة كما تركتها البوابة. والنص فوق 6000 حرف لا يُرسل.",
    ),
    refs: { code: ["front/mod.rs call_with", "front/choice.ts haikuFirst"], issues: ["D-20261207-chat-front-layer-haiku", "machine#90"], page: "order-gabriel-front" },
  },
  "What does it decide?": {
    does: T(
      "It chooses one of four: answer small talk, split several jobs, say it is not sure, or hand one job to a department.",
      "تختار واحداً من أربعة: ترد على حديث عابر، أو تقسّم عدة مهام، أو تقول إنها غير متأكدة، أو تسلّم مهمة واحدة إلى قسم.",
    ),
    why: T(
      "The gate's own choice always stands. The model can only fill in what the gate left open.",
      "يبقى اختيار البوابة دائماً. ولا يملأ النموذج إلا ما تركته البوابة مفتوحاً.",
    ),
    fails: T(
      "A reply that is not one of the four, or that fails the app's own checks, counts as no answer, and the message goes on.",
      "الرد الذي ليس من الأربعة أو لا يجتاز فحوص التطبيق نفسه يُعدّ بلا جواب، وتمضي الرسالة.",
    ),
    refs: { code: ["front/reply.ts sane"], issues: ["machine#90"] },
  },
  "It answers": {
    why: T(
      "A greeting needs no agent, so it gets a short reply and nothing else starts.",
      "التحية لا تحتاج وكيلاً، فتنال رداً قصيراً ولا يبدأ شيء آخر.",
    ),
    fails: T(
      "The reply is used only when the gate placed nothing and no references are attached. Otherwise the message is real work and goes on. The next message counts as a first message again.",
      "لا يُستخدم الرد إلا إذا لم تحدّد البوابة شيئاً ولم تُرفق مراجع. وإلا فالرسالة عمل حقيقي وتمضي. وتُعدّ الرسالة التالية أولى من جديد.",
    ),
    refs: { code: ["front/flow.ts isFresh"] },
  },
  "Split into steps opens": {
    why: T(
      "Several jobs in one message are easier to follow as separate steps. You see the plan before any issue is opened.",
      "عدة مهام في رسالة واحدة أسهل متابعة حين تصير خطوات منفصلة. وترى الخطة قبل أن تُفتح أي مسألة.",
    ),
    fails: T(
      "It is offered only for a text of 4000 characters or less, and only when the department keeps its data as its own. A private department never gets it, because its steps would be public issues. Otherwise the message goes on as one. Cancel puts your words back in the box, and sent again they run as a normal chat.",
      "تُعرض فقط لنص من 4000 حرف أو أقل، ولقسم يحتفظ ببياناته لنفسه. والقسم الخاص لا ينالها أبداً لأن خطواته ستصير مسائل عامة. وإلا مضت الرسالة واحدة. ويعيد «إلغاء» كلماتك إلى المربع، وإن أُرسلت ثانية عملت كمحادثة عادية.",
    ),
    refs: { code: ["gabriel/plan-card.tsx PlanCard", "front/actions.ts splitAllowed"], page: "order-gabriel-split" },
  },
  "Nothing changes": {
    why: T(
      "A wrong guess costs more than no guess, so when the model is unsure the gate's choice stands.",
      "التخمين الخاطئ أغلى من عدم التخمين، فحين يتردد النموذج يبقى اختيار البوابة.",
    ),
    fails: T(
      "The message goes on to build the request just as the gate left it. A brief that came back with the answer is still used.",
      "تمضي الرسالة إلى بناء الطلب كما تركته البوابة. ويُستخدم الموجز الذي عاد مع الجواب إن وُجد.",
    ),
    refs: { code: ["front/flow.ts frontStage"] },
  },
  "It fills in the rest": {
    why: T(
      "The model fills only what the gate left empty: a department (one your profile may use) and a route by its meaning (plan, do or quick).",
      "لا يملأ النموذج إلا ما تركته البوابة فارغاً: قسماً (يسمح به ملفك) ومساراً بحسب معناه (خطة أو تنفيذ أو سريع).",
    ),
    fails: T(
      "A department that is not yours is ignored. If the gate's formula names a route, that route stays. If the department has no route of that meaning, the gate's route stands. If Rust cannot read the text again for the new department, the gate's placement stands.",
      "القسم الذي ليس لك يُهمل. وإن سمّت صيغة البوابة مساراً بقي ذلك المسار. وإن لم يكن للقسم مسار بذلك المعنى بقي مسار البوابة. وإن تعذّر على Rust قراءة النص ثانية للقسم الجديد بقي تحديد البوابة.",
    ),
    refs: { code: ["front/flow.ts routeFor"] },
  },
  "Few or unclear words get a brief": {
    why: T(
      "A text under three words, or with no department, is too thin to send as it is. A brief gives the agent a task, its details and open questions, and keeps your own words under it so nothing of yours is lost.",
      "النص الأقل من ثلاث كلمات أو بلا قسم أرقّ من أن يُرسل كما هو. يعطي الموجز الوكيل مهمة وتفاصيلها وأسئلة مفتوحة، ويُبقي كلماتك تحته فلا يضيع منها شيء.",
    ),
    fails: T(
      "The brief comes from the first layer, or else from one Sonnet refine (240 seconds at most). If both fail or return nothing, your words go on unrefined. A text that is already a formula is never refined.",
      "يأتي الموجز من الطبقة الأولى، أو من تنقيح واحد من Sonnet (240 ثانية كحد أقصى). وإن فشل كلاهما أو لم يرجع شيئاً مضت كلماتك دون تنقيح. والنص الذي هو صيغة أصلاً لا يُنقَّح أبداً.",
    ),
    refs: { code: ["front/flow.ts briefText", "gate/pure.ts isLoose"], issues: ["machine#90"], page: "order-gate-route" },
  },
  "The request is built": {
    why: T(
      "Every request has the same parts (task, context, references, limits, result), taken from the department's formula, so the agent starts from the same shape each time. A formula that is already filled goes as it is.",
      "لكل طلب الأجزاء نفسها (المهمة والسياق والمراجع والقيود والنتيجة) من صيغة القسم، فيبدأ الوكيل من الشكل نفسه كل مرة. والصيغة المعبّأة أصلاً تمضي كما هي.",
    ),
    fails: T(
      "If the ledger line cannot be written, the send still goes on and the ledger id is empty. A detail you picked from the options is not listed as missing.",
      "إن تعذّر كتابة سطر السجل مضى الإرسال ويبقى معرّف السجل فارغاً. والتفصيل الذي اخترته من الخيارات لا يُعدّ ناقصاً.",
    ),
    refs: { code: ["gate/pure.ts alreadyFormula", "gate/actions.ts gateRecord"], page: "order-prompt" },
  },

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
    refs: { code: ["chat/notice.rs private_waits", "chat/private-pure.ts privacyStop"] },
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
    refs: { code: ["chat/content.tsx sendToKun"] },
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
    refs: { code: ["chat/trace-pure.ts summaryLine", "chat/score.ts explain"], issues: ["machine#83"] },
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
