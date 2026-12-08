// docs/department — a station of the orderchain.
import type { Page } from "../config.ts"
import { T } from "./helpers.ts"

export const DEPARTMENT: Page[] = [
  {
    id: "order-department",
    parent: "order",
    title: T("Department", "القسم"),
    lead: T(
      "A department is a pack: its pack.json, its formula files and its lead agent. This station runs the prompt on the right route, under the right data class, with the department's rules in force.",
      "القسم حزمة: ملف pack.json وملفات صيغه ووكيله القائد. وتشغّل هذه المحطة الطلب على المسار الصحيح، وبفئة البيانات الصحيحة، مع سريان قواعد القسم.",
    ),
    blocks: [
      {
        head: T("In and out", "المدخل والمخرج"),
        items: [
          T("In: the filled prompt from the prompt station, the route, and the data class of the department.", "المدخل: الطلب المملوء من محطة الطلب، والمسار، وفئة بيانات القسم."),
          T("Out: a run of the department lead on that route, with the pack's rules and tools.", "المخرج: تشغيل لقائد القسم على ذلك المسار، مع قواعد الحزمة وأدواتها."),
        ],
      },
      {
        head: T("Status and open items", "الحال والمفتوح"),
        items: [
          T("The page is not working: «الصفحة لا تعمل» ties tech with support, whose keyword «لا تعمل» it contains. The gate leaves that choice to you on purpose, because a school's report may belong to either desk.", "«الصفحة لا تعمل»: تتعادل فيها التقنية مع الدعم الذي تحوي كلمته «لا تعمل». وتترك البوابة هذا الاختيار لك عمداً، فقد يخص بلاغ مدرسة أيّاً من المكتبين."),
          T("Fixed: steps and queue runs never saw the department's rules (kun 5887562).", "أُصلح: لم تكن خطوات الطابور وتشغيلاته ترى قواعد القسم (kun 5887562)."),
          T("Open: steps do not run as the lead. This is proposed on kun#271 and needs one measured run before it changes cost.", "مفتوح: الخطوات لا تعمل كالقائد. وهذا مقترح في kun#271 ويحتاج تشغيلاً مقيساً واحداً قبل أن يغيّر التكلفة."),
          T("Open: business, image and rnd have 3 formulas each. Add one when the ledger shows a repeated ask, not before.", "مفتوح: للأعمال والصور والبحث والتطوير 3 صيغ لكل منها. أضف صيغة حين يُظهر السجل طلباً متكرراً، لا قبل ذلك."),
        ],
      },
    ],
  },
  {
    id: "order-department-pack",
    parent: "order-department",
    title: T("What a pack holds", "ما تحمله الحزمة"),
    lead: T(
      "A pack is the data of one department. The skill skills/<d>/SKILL.md holds its board, its formulas and its lead.",
      "الحزمة هي بيانات قسم واحد. وتحمل المهارة skills/<d>/SKILL.md لوحته وصيغه وقائده.",
    ),
    blocks: [
      {
        head: T("The fields of a pack", "حقول الحزمة"),
        items: [
          T("keywords, items, repos: which words are its own, which skills and agents it uses, which repos it touches.", "keywords وitems وrepos: أي كلمات تخصّه، وأي مهارات ووكلاء يستخدم، وأي مستودعات يمسّ."),
          T("subs: sub-departments, each with a name, titles, keywords, formulas, items, repos and a lane. A sub is pack data, never an agent of its own.", "subs: الأقسام الفرعية، لكل منها اسم وعناوين وكلمات وصيغ وعناصر ومستودعات ومسار. والقسم الفرعي بيانات في الحزمة لا وكيل مستقل."),
          T("constraints and formula: the rules that always hold, and the generic skeleton in English and Arabic.", "constraints وformula: القواعد التي تسري دائماً، والهيكل العام بالإنجليزية والعربية."),
          T("routes and defaultRoute: plan is the judge lane (opus, high, plan mode), do is the work lane (opus, medium), quick is the research lane (sonnet, low). The default is plan everywhere, and video adds workflow.", "routes وdefaultRoute: plan هو مسار الحكم (opus وجهد عالٍ ووضع التخطيط)، وdo هو مسار العمل (opus وجهد متوسط)، وquick هو مسار البحث (sonnet وجهد منخفض). والافتراضي plan في كل مكان، والفيديو يضيف workflow."),
          T("data and lead: the data class, and the lead agent. Every lead pins the model opus.", "data وlead: فئة البيانات، والوكيل القائد. وكل قائد يثبّت النموذج opus."),
        ],
      },
      {
        head: T("The eight departments", "الأقسام الثمانية"),
        lines: [
          T("Each line gives the data class, the formula count and the subs with their formula counts.", "يذكر كل سطر فئة البيانات وعدد الصيغ والأقسام الفرعية مع عدد صيغ كل منها."),
        ],
        items: [
          T("tech: private, 7 formulas. Subs: web (2), mobile (2), infra (1).", "التقنية: خاص، 7 صيغ. الفرعية: web (2) وmobile (2) وinfra (1)."),
          T("sales: private, 13. Subs: leads (5), deals (7).", "المبيعات: خاص، 13. الفرعية: leads (5) وdeals (7)."),
          T("support: private, 12. Subs: desk (7), incidents (3).", "الدعم: خاص، 12. الفرعية: desk (7) وincidents (3)."),
          T("business: private, 3. Subs: vision (2), coordination (1).", "الأعمال: خاص، 3. الفرعية: vision (2) وcoordination (1)."),
          T("marketing: own, 12. Subs: copywriting (5), translation (1), relations (5).", "التسويق: ملك، 12. الفرعية: copywriting (5) وtranslation (1) وrelations (5)."),
          T("video: own, 38. Subs: production (5), voiceover (2), edit (5), capture (2).", "الفيديو: ملك، 38. الفرعية: production (5) وvoiceover (2) وedit (5) وcapture (2)."),
          T("image: own by default, 3. Subs: graphics (1), screenshots (1).", "الصور: ملك افتراضياً، 3. الفرعية: graphics (1) وscreenshots (1)."),
          T("rnd: own by default, 3. Subs: research (1), benchmark (1).", "البحث والتطوير: ملك افتراضياً، 3. الفرعية: research (1) وbenchmark (1)."),
        ],
      },
    ],
  },
  {
    id: "order-department-data",
    parent: "order-department",
    title: T("Data class", "فئة البيانات"),
    lead: T(
      "The data class of a department says where its work may run: private or own. A pack with no class reads as own.",
      "تقول فئة بيانات القسم أين يجوز أن يجري عمله: خاص أو ملك. والحزمة بلا فئة تُقرأ ملكاً.",
    ),
    blocks: [
      {
        head: T("The two classes", "الفئتان"),
        items: [
          T("Private: the work runs only on Claude with your own sign-in. It is never rewritten on a free model, and it never falls back to another driver.", "خاص: يعمل العمل فقط على Claude بتسجيل دخولك أنت. ولا يُعاد كتابته على نموذج مجاني، ولا يرجع إلى مشغّل آخر أبداً."),
          T("Own: the work may fall back to another driver.", "ملك: قد يرجع العمل إلى مشغّل آخر."),
        ],
      },
      {
        head: T("Plans", "الخطط"),
        lines: [
          T("A private chat is never offered a plan, because plans open issues, mostly in public repos.", "لا تُعرض على المحادثة الخاصة خطة أبداً، لأن الخطط تفتح قضايا، معظمها في مستودعات عامة."),
          T("The app reads the class from kun's files, never from the webview.", "ويقرأ التطبيق الفئة من ملفات كن لا من واجهة الويب."),
        ],
      },
    ],
  },
  {
    id: "order-department-lead",
    parent: "order-department",
    title: T("How the lead runs", "كيف يعمل القائد"),
    lead: T(
      "The lead runs differently on each door. Only the Machine chat starts a run as the lead itself.",
      "يعمل القائد بطريقة مختلفة على كل باب. ومحادثة Machine وحدها تبدأ تشغيلاً بصفة القائد نفسه.",
    ),
    blocks: [
      {
        head: T("Door by door", "باباً باباً"),
        items: [
          T("Machine chat: chat::ask reads the data class. route_flags_for turns the route into --model, --effort and --agent <lead>, and the quick route has no agent. A formula's own model, or Settings → Model, can override the model for one run. The command is claude -p with a permission mode of plan or auto, streamed back into the chat.", "محادثة Machine: يقرأ chat::ask فئة البيانات. ويحوّل route_flags_for المسار إلى --model و--effort و--agent <lead>، ومسار quick بلا وكيل. ويمكن لنموذج الصيغة نفسها أو الإعدادات ← النموذج تجاوز النموذج لتشغيل واحد. والأمر هو claude -p بوضع أذونات plan أو auto، يُبثّ إلى المحادثة."),
          T("A plan step or a queue issue: the lane (build by default) maps to a model and effort through engine.json. build is sonnet medium, research is sonnet low, lookup and mechanical are haiku low, and free is the free pool. The run goes through kun-claude.sh with KUN_MANDATE=1 and the mandate in its prompt.", "خطوة خطة أو قضية طابور: يُحوَّل المسار (build افتراضياً) إلى نموذج وجهد عبر engine.json. build هو sonnet متوسط، وresearch هو sonnet منخفض، وlookup وmechanical هما haiku منخفض، وfree هو المجموعة المجانية. ويجري التشغيل عبر kun-claude.sh مع KUN_MANDATE=1 والتفويض في طلبه."),
          T("The terminal and Hermes: they run in whatever session is open. The department shows up only as a hint in kun-route when your words name it.", "الطرفية وHermes: يعملان في أي جلسة مفتوحة. ولا يظهر القسم إلا كتلميح في kun-route حين تسمّيه كلماتك."),
        ],
      },
      {
        head: T("Why a step does not run as the lead", "لماذا لا تعمل الخطوة كالقائد"),
        lines: [
          T("Every lead pins opus, so --agent would turn each sonnet build step into an opus run.", "كل قائد يثبّت opus، فيحوّل --agent كل خطوة بناء على sonnet إلى تشغيل على opus."),
          T("Instead, the step's task names its formula file and, since kun 5887562, carries the department's constraints.", "وبدلاً من ذلك تسمّي مهمة الخطوة ملف صيغتها وتحمل، منذ kun 5887562، قيود القسم."),
        ],
      },
      {
        head: T("What the lead gets", "ما يحصل عليه القائد"),
        items: [
          T("Persona and model: from plugins/kun-company/agents/<d>.md, on the app's plan and do routes only.", "الشخصية والنموذج: من plugins/kun-company/agents/<d>.md، على مساري plan وdo في التطبيق فقط."),
          T("Rules: the pack constraints, written into the prompt under Constraints by the prompt station.", "القواعد: قيود الحزمة، تُكتب في الطلب تحت Constraints بواسطة محطة الطلب."),
          T("Skills and agents: the pack's items. Extra folders: the pack's, passed as --add-dir.", "المهارات والوكلاء: عناصر الحزمة. والمجلدات الإضافية: من الحزمة، وتمرَّر بـ --add-dir."),
          T("The repo: the one selected in the chat, or the step's repo.", "المستودع: المحدد في المحادثة، أو مستودع الخطوة."),
        ],
      },
    ],
  },
]
