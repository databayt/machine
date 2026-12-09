// docs/stations/chat-detail-understand — the dialogs of the cards of station 7: understand (see chat-detail.ts).
import { T } from "./helpers.ts"
import type { StepDetail } from "./chat-detail-types.ts"

export const CHAT_DETAIL_UNDERSTAND: Record<string, StepDetail> = {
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
    refs: { code: ["front/stage.rs gate_left_open"] },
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
    refs: { code: ["gabriel/plan-card.tsx PlanCard", "gate/prepare_live.rs owns_data"], page: "order-gabriel-split" },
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
    refs: { code: ["front/stage.rs apply"] },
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
    refs: { code: ["front/stage.rs route_for"] },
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
    refs: { code: ["front/stage.rs brief_text", "gate/formula.rs is_loose"], issues: ["machine#90"], page: "order-gate-route" },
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
    refs: { code: ["gate/pure.ts alreadyFormula", "gate/prepare_live.rs record"], page: "order-prompt" },
  },

}
