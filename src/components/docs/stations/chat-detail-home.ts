// docs/stations/chat-detail-home — the dialogs of the cards of stations 1 to 3: the home opens, set the scene, the control room (see chat-detail.ts).
import { T } from "./helpers.ts"
import type { StepDetail } from "./chat-detail-types.ts"

export const CHAT_DETAIL_HOME: Record<string, StepDetail> = {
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
    refs: { code: ["chat/options.ts homeOptions", "chat/score-board.ts DEFAULT_WEIGHTS"], issues: ["machine#83"] },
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
    refs: { code: ["chat/start.ts Starter", "intent/actions.ts intentQuestions", "chat/chat-options.ts runOption"], issues: ["machine#106"] },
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
    refs: { code: ["chat/chat-fill.ts fillWith"] },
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
    refs: { code: ["chat/chat-fill.ts fillWith"] },
  },

}
