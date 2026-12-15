// docs/stations/compute/compare — every way to get computing power, side by side, with the break-even worked out (databayt/machine#235).
// Prices checked 2026-12-15 (see Sources). A figure marked "calculated" shows its formula and inputs; change the inputs to change the answer.
import type { Choice, Page } from "../../config.ts"
import { B, Q, R, S, T } from "../helpers.ts"

type Row = [string, string]
const L = (label: [string, string], en: string, ar: string): Row => [`${label[0]}: ${en}`, `${label[1]}: ${ar}`]
const START: Row = ["Cost to start", "كلفة البدء"]
const MONTH: Row = ["Monthly cost", "الكلفة الشهرية"]
const SPEED: Row = ["Speed", "السرعة"]
const PRIVACY: Row = ["Privacy", "الخصوصية"]
const EFFORT: Row = ["Effort to run", "جهد التشغيل"]
const RISK: Row = ["Main risk", "الخطر الرئيس"]
const BEST: Row = ["Best for", "الأنسب لـ"]

/** One option: the seven rows, then the numbers behind them in a second block. */
const opt = (id: string, title: [string, string], lead: [string, string], rows: Row[], nums: Row[]): Choice => ({
  id,
  title: T(...title),
  lead: T(...lead),
  blocks: [{ items: rows.map(([a, b]) => T(a, b)) }, { head: T("The numbers", "الأرقام"), items: nums.map(([a, b]) => T(a, b)) }],
})

const OPTIONS: Choice[] = [
  opt("api", ["(a) Hosted API", "(أ) واجهة مستضافة"], ["Pay per token to a provider that runs Qwen4-35B-A3B for you.", "تدفع على الرمز لمزود يشغّل Qwen4-35B-A3B عنك."], [
    L(START, "$0.", "لا شيء."),
    L(MONTH, "per token; a $10 cap is proposed, not decided.", "على الرمز؛ ومقترح سقف 10 دولارات، لم يُقرر."),
    L(SPEED, "not measured by us.", "لم نقسها."),
    L(PRIVACY, "the provider sees every prompt. Non-private work only.", "المزود يرى كل طلب. للأعمال غير الخاصة فقط."),
    L(EFFORT, "low: one gateway and a monthly cap.", "قليل: بوابة واحدة وسقف شهري."),
    L(RISK, "prices and providers change; a provider can log prompts.", "الأسعار والمزودون يتغيرون؛ وقد يسجّل المزود الطلبات."),
    L(BEST, "now, for the team's non-private work.", "الآن، لأعمال الفريق غير الخاصة."),
  ], [
    ["OpenRouter, 2026-12-15: cheapest Darkbloom int4 $0.024 in / $0.144 out per million tokens.", "OpenRouter في 2026-12-15: الأرخص Darkbloom int4 بسعر 0.024 دولار للدخل و0.144 للخرج لكل مليون رمز."],
    ["DeepInfra fp4 $0.06 in / $0.36 out per million tokens (2026-12-15). Client data stays on your own Claude.", "DeepInfra fp4 بسعر 0.06 للدخل و0.36 للخرج لكل مليون رمز (2026-12-15). وبيانات العملاء تبقى على Claude الخاص بك."],
  ]),
  opt("rented", ["(b) Rented GPU", "(ب) بطاقة مستأجرة"], ["A GPU in someone's data center, billed by the hour, that we set up and run.", "بطاقة في مركز بيانات لغيرنا، تُحاسب بالساعة، ونهيّئها ونشغّلها نحن."], [
    L(START, "$0, plus setup time.", "لا شيء، إضافة إلى وقت التهيئة."),
    L(MONTH, "by the hour; see the numbers (calculated).", "بالساعة؛ انظر الأرقام (محسوبة)."),
    L(SPEED, "not measured.", "لم تُقس."),
    L(PRIVACY, "better than a shared API: the machine is ours for the hour. Still not our building.", "أفضل من واجهة مشتركة: الجهاز لنا طوال الساعة. لكنه ليس في مبنانا."),
    L(EFFORT, "high: we install, update and watch the server.", "كبير: نثبّت الخادم ونحدّثه ونراقبه."),
    L(RISK, "paying for idle hours.", "دفع ثمن ساعات خاملة."),
    L(BEST, "steady, heavy use above the break-even below.", "استعمال ثابت وكثيف فوق نقطة التعادل أدناه."),
  ], [
    ["RunPod Secure Cloud on-demand, 2026-12-15: A40 48 GB $0.59/hour, L40S 48 GB $1.09, RTX PRO 6000 96 GB $2.69.", "RunPod Secure Cloud بالطلب، 2026-12-15: ‏A40 بذاكرة 48 GB بسعر 0.59 دولار للساعة، وL40S بسعر 1.09، وRTX PRO 6000 بذاكرة 96 GB بسعر 2.69."],
    ["On 24/7 (730 hours, calculated): A40 $430.70, L40S $795.70, RTX PRO 6000 $1,963.70 a month.", "مشغّلة دائماً (730 ساعة، محسوب): ‏A40 ‏430.70 دولار، وL40S ‏795.70، وRTX PRO 6000 ‏1,963.70 شهرياً."],
    ["A 48 GB card holds the 35.2 GB file with about 12.8 GB left, by file size only.", "بطاقة 48 GB تحمل ملف 35.2 GB ويبقى نحو 12.8 GB، بحسب حجم الملف فقط."],
  ]),
  opt("serverless", ["(c) Serverless GPU", "(ج) بطاقة عند الطلب"], ["A GPU that starts when a request arrives and is billed only while it works.", "بطاقة تبدأ حين يصل طلب وتُحاسب فقط أثناء عملها."], [
    L(START, "$0.", "لا شيء."),
    L(MONTH, "only for the seconds it works; see the numbers.", "فقط عن ثواني عملها؛ انظر الأرقام."),
    L(SPEED, "not measured. Cold start (loading 35 GB) not checked.", "لم تُقس. والبدء البارد (تحميل 35 GB) لم يُفحص."),
    L(PRIVACY, "as the rented GPU: a third party's machine.", "كالبطاقة المستأجرة: جهاز طرف ثالث."),
    L(EFFORT, "medium: packaging the model for the platform.", "متوسط: تجهيز النموذج للمنصة."),
    L(RISK, "a slow first answer after idle time; a higher hourly price.", "جواب أول بطيء بعد الخمول؛ وسعر أعلى بالساعة."),
    L(BEST, "bursty use, a few hours a day.", "استعمال متقطع، بضع ساعات يومياً."),
  ], [
    ["RunPod flex, 2026-12-15, per-hour equivalent: A6000/A40 48 GB $1.22, L40/L40S $1.89.", "RunPod المرن، 2026-12-15، المكافئ بالساعة: ‏A6000/A40 بذاكرة 48 GB بسعر 1.22 دولار، وL40/L40S بسعر 1.89."],
    ["Modal per second: L40S $0.000553, about $1.99 an hour (calculated). Starter plan $0 with $30 a month credits.", "Modal بالثانية: ‏L40S بسعر 0.000553، نحو 1.99 دولار للساعة (محسوب). وخطة Starter مجانية مع رصيد 30 دولاراً شهرياً."],
  ]),
  opt("buy", ["(d) Buy one big machine", "(د) شراء جهاز كبير واحد"], ["One unified-memory machine that holds the model alone, in our office.", "جهاز واحد بذاكرة موحّدة يحمل النموذج وحده، في مكتبنا."], [
    L(START, "thousands of dollars up front; see the numbers.", "آلاف الدولارات مقدماً؛ انظر الأرقام."),
    L(MONTH, "about $93: fibre about $60 (estimate), LTE $20, power $13.", "نحو 93 دولاراً: ألياف نحو 60 (تقدير)، وLTE ‏20، وكهرباء 13."),
    L(SPEED, "614 GB/s on the 128 GB Mac. Qwen4-35B-A3B not measured.", "614 GB/s في Mac بذاكرة 128 GB. ولم يُقس Qwen4-35B-A3B."),
    L(PRIVACY, "best: data never leaves the building.", "الأفضل: لا تغادر البيانات المبنى."),
    L(EFFORT, "medium: one machine, power backup, a link that stays up.", "متوسط: جهاز وطاقة احتياطية واتصال دائم."),
    L(RISK, "paying up front; one machine is one point of failure.", "دفع مقدماً؛ وجهاز واحد نقطة فشل واحدة."),
    L(BEST, "privacy, control and offline use; not for saving money.", "الخصوصية والتحكم والعمل دون إنترنت؛ لا لتوفير المال."),
  ], [
    ["Mac Studio 128 GB: about $7,900 (kun hardware.mdx; not independently verified). Running cost: hardware.mdx.", "Mac Studio بذاكرة 128 GB: نحو 7,900 دولار (hardware.mdx في kun؛ لم يُتحقق منه باستقلال). وكلفة التشغيل من الملف نفسه."],
    ["DGX Spark 128 GB: $6,950 since 2026-10-02 (The Register). Ryzen AI Halo 128 GB: $3,999 at launch (Tom's Hardware).", "DGX Spark بذاكرة 128 GB: ‏6,950 دولار منذ 2026-10-02 (The Register). وRyzen AI Halo بذاكرة 128 GB: ‏3,999 عند الإطلاق (Tom's Hardware)."],
    ["GPU cards are inflated: RTX 5090 cheapest $6,389 (2026-09-14); RTX PRO 6000 $13,250.", "أسعار البطاقات متضخمة: أرخص RTX 5090 بسعر 6,389 (2026-09-14)، وRTX PRO 6000 بسعر 13,250."],
    ["The file's note: gpt-oss-120b about 75 tok/s measured on a 128 GB Mac. A different model.", "ملاحظة الملف: ‏gpt-oss-120b بنحو 75 tok/s مقيسة على Mac بذاكرة 128 GB. وهو نموذج آخر."],
  ]),
  opt("datacenter", ["(e) Our data-center machines", "(هـ) أجهزتنا في مركز البيانات"], ["The machines we already have in a data center: 16 GB each; GPU memory or RAM is not known yet.", "أجهزتنا في مركز البيانات: 16 GB لكل منها، ولا نعرف بعد أهي ذاكرة بطاقة أم ذاكرة عادية."], [
    L(START, "$0 for the machines we have; count, memory type and network unknown.", "لا شيء للأجهزة الموجودة؛ والعدد ونوع الذاكرة والشبكة مجهولة."),
    L(MONTH, "not known: ask the owner what the data center costs.", "غير معروفة: اسأل المالك عن كلفة مركز البيانات."),
    L(SPEED, "not measured.", "لم تُقس."),
    L(PRIVACY, "good: our own hardware.", "جيدة: عتادنا نفسه."),
    L(EFFORT, "high: we run the servers.", "كبير: نشغّل الخوادم بأنفسنا."),
    L(RISK, "the 35B needs several GPUs on a fast network; we do not know if we have that.", "النموذج 35B يحتاج عدة بطاقات على شبكة سريعة؛ ولا نعرف إن كانت عندنا."),
    L(BEST, "a small model, or later, once count and network are known.", "نموذج صغير، أو لاحقاً حين يُعرف العدد والشبكة."),
  ], [
    ["One 16 GB machine cannot hold Qwen4-35B-A3B: the smallest file is 21.3 GB.", "جهاز 16 GB واحد لا يحمل Qwen4-35B-A3B: أصغر ملف 21.3 GB."],
    ["It could hold gpt-oss-20b (11.6 GB), by file size only.", "وتحمل gpt-oss-20b (11.6 GB) بحسب حجم الملف فقط."],
  ]),
  opt("split", ["(f) Split across team laptops", "(و) تقسيم على حواسيب الفريق"], ["One model spread over several laptops; each word passes through them in turn.", "نموذج واحد موزّع على عدة حواسيب؛ وتمر كل كلمة عليها بالتتابع."], [
    L(START, "$0 in hardware; setup time.", "لا شيء عتاداً؛ ووقت التهيئة."),
    L(MONTH, "$0 plus power.", "لا شيء إضافة إلى الكهرباء."),
    L(SPEED, "an estimate, not measured: slow. Expect it to miss the coding-agent bar.", "تقدير لا قياس: بطيء. وتوقّع ألا يبلغ مستوى وكيل البرمجة."),
    L(PRIVACY, "the laptops are ours, but the tool warns it is insecure.", "الحواسيب لنا، لكن الأداة تحذّر من أنها غير آمنة."),
    L(EFFORT, "high.", "كبير."),
    L(RISK, "it may simply be too slow; one laptop that sleeps stops everyone.", "قد يكون بطيئاً جداً؛ وحاسوب واحد ينام يوقف الجميع."),
    L(BEST, "nothing yet: measure first on 16 GB laptops on one wired switch.", "لا شيء بعد: قِس أولاً على حواسيب 16 GB على محوّل واحد بالسلك."),
  ], [
    ["Every token waits on the slowest laptop and the link. Ours are 4-17 Mbps.", "كل رمز ينتظر أبطأ حاسوب والوصلة. ووصلاتنا 4-17 Mbps."],
    ["By file size alone, 35.2 GB needs at least 3 laptops of 16 GB (2 hold only 32 GB), before context.", "بحسب حجم الملف وحده يحتاج 35.2 GB إلى 3 حواسيب على الأقل بذاكرة 16 GB (اثنان يحملان 32 GB فقط) قبل السياق."],
    ["llama.cpp RPC says it is fragile and insecure and must never run on an open network.", "تقول llama.cpp RPC إنها هشة وغير آمنة ولا تُشغَّل أبداً على شبكة مفتوحة."],
  ]),
  opt("jobs", ["(g) Laptops as a job pool", "(ز) الحواسيب كمجمّع مهام"], ["Each laptop does whole, independent jobs; no model is split.", "كل حاسوب ينجز مهام كاملة مستقلة؛ ولا يُقسَّم نموذج."], [
    L(START, "$0; the pool already exists for fixed jobs.", "لا شيء؛ والمجمّع موجود أصلاً للمهام الثابتة."),
    L(MONTH, "$0 plus power.", "لا شيء إضافة إلى الكهرباء."),
    L(SPEED, "many jobs at once; each at one laptop's speed.", "مهام كثيرة معاً؛ وكل مهمة بسرعة حاسوب واحد."),
    L(PRIVACY, "good: fixed templates through kun; machines never talk to each other.", "جيدة: قوالب ثابتة عبر kun؛ والأجهزة لا تتحدث معاً."),
    L(EFFORT, "low: it is built; small-model jobs would be new.", "قليل: هو مبني؛ أما مهام النماذج الصغيرة فجديدة."),
    L(RISK, "cannot run Qwen4-35B-A3B; laptops hold only small models.", "لا يشغّل Qwen4-35B-A3B؛ والحواسيب لا تحمل إلا نماذج صغيرة."),
    L(BEST, "the laptops' real strength: parallel jobs.", "قوة الحواسيب الحقيقية: المهام المتوازية."),
  ], [
    ["Today's jobs: transcribe, render, encode (pool/mod.rs).", "مهام اليوم: تفريغ وعرض وترميز (pool/mod.rs)."],
  ]),
  opt("free", ["(h) The free token pool", "(ح) مجمّع الرموز المجاني"], ["Free allowances from providers, behind the Machine gateway.", "حصص مجانية من المزودين خلف بوابة Machine."], [
    L(START, "$0.", "لا شيء."),
    L(MONTH, "$0, but with limits; see the numbers.", "لا شيء، لكن بحدود؛ انظر الأرقام."),
    L(SPEED, "not measured; rate limits apply.", "لم تُقس؛ وتنطبق حدود المعدل."),
    L(PRIVACY, "free tiers may log prompts: client data never goes here.", "الطبقات المجانية قد تسجّل الطلبات: لا تُرسل هنا بيانات عملاء."),
    L(EFFORT, "low: it is the existing gateway.", "قليل: هي البوابة الموجودة."),
    L(RISK, "limits change; Workers AI can bill without warning.", "الحدود تتغير؛ وقد تحاسب Workers AI دون إنذار."),
    L(BEST, "light, non-private, occasional work.", "أعمال خفيفة غير خاصة ومتقطعة."),
  ], [
    ["NVIDIA free source about 40 requests a minute. OpenRouter free 50 requests a day (1,000 after $10 credit).", "مصدر NVIDIA المجاني نحو 40 طلباً في الدقيقة. وOpenRouter المجاني 50 طلباً يومياً (1,000 بعد رصيد 10 دولارات)."],
    ["Cloudflare Workers AI: 10,000 neurons a day free, then $0.011 per 1,000.", "Cloudflare Workers AI: ‏10,000 neuron يومياً مجاناً ثم 0.011 دولار لكل 1,000."],
    ["About $25 was spent unexpectedly 24 Nov to 8 Dec 2026 (kun pool.mdx).", "أُنفق نحو 25 دولاراً دون قصد بين 24 نوفمبر و8 ديسمبر 2026 (pool.mdx في kun)."],
  ]),
]

/** The same flow ends for both group sizes: only the hosted line differs. */
const budget = (hosted: [string, string]) =>
  Q("Is the budget monthly or one-off?", "هل الميزانية شهرية أم دفعة واحدة؟", [
    B("monthly", "شهرية", [
      Q("Do you need it offline?", "هل تحتاجه دون إنترنت؟", [
        B("no", "لا", [S("end", hosted[0], hosted[1])]),
        B("yes", "نعم", [S("end", "(d) Buy one big machine: no hosted option works offline, so it needs a one-off payment", "(د) اشترِ جهازاً كبيراً: لا خيار مستضاف يعمل دون إنترنت، فيلزم دفع مرة واحدة")]),
      ]),
    ]),
    B("one-off", "دفعة واحدة", [
      Q("Do you need it offline?", "هل تحتاجه دون إنترنت؟", [
        B("yes", "نعم", [S("end", "(d) Buy one big machine that holds the model alone", "(د) اشترِ جهازاً كبيراً يحمل النموذج وحده")]),
        B("no", "لا", [S("end", "(a) Hosted API still costs less; buy only for control or privacy (see the break-even)", "(أ) الواجهة المستضافة ما زالت أرخص؛ اشترِ فقط من أجل التحكم أو الخصوصية (انظر نقطة التعادل)")]),
      ]),
    ]),
  ])

export const COMPARE: Page = {
  id: "compute-compare",
  parent: "compute",
  title: T("Compare", "المقارنة"),
  lead: T("Every way to get computing power side by side: cost, speed, privacy, effort, risk, and where each one wins.", "كل طرق الحصول على قوة الحوسبة جنباً إلى جنب: الكلفة والسرعة والخصوصية والجهد والخطر، وأين يتفوق كل منها."),
  blocks: [
    {
      head: T("Which option?", "أي خيار؟"),
      flow: [
        S("start", "You need computing power for a job", "تحتاج قوة حوسبة لمهمة"),
        Q("Is the data private (client data, or a private department)?", "هل البيانات خاصة (بيانات عملاء أو قسم خاص)؟", [
          B("yes", "نعم", [S("end", "Own Claude only: no hosted or local open model", "على Claude الخاص بك فقط: لا نموذج مفتوح مستضاف ولا محلي", "chat/class.rs private_allowed", "works")]),
          B("no", "لا", [
            Q("How many people use it at once?", "كم شخصاً يستعملونه معاً؟", [
              B("one to three", "من واحد إلى ثلاثة", [budget(["(a) Hosted API with a monthly cap; or (h) the free pool if the work is light", "(أ) واجهة مستضافة بسقف شهري؛ أو (ح) المجمّع المجاني إن كان العمل خفيفاً"])]),
              B("the whole team", "الفريق كله", [budget(["(a) Hosted API with a monthly cap; (b) a rented GPU only above the break-even volume", "(أ) واجهة مستضافة بسقف شهري؛ و(ب) بطاقة مستأجرة فقط فوق حجم التعادل"])]),
            ]),
          ]),
        ]),
      ],
    },
    { head: T("The options", "الخيارات"), lines: [T("Pick one. Prices are as checked on 2026-12-15 and move often. Speeds are not measured unless a line says so.", "اختر واحداً. الأسعار كما فُحصت في 2026-12-15 وتتغير كثيراً. والسرعات غير مقيسة ما لم يقل السطر غير ذلك.")], picker: OPTIONS },
    {
      head: T("Break-even (calculated)", "نقطة التعادل (محسوبة)"),
      lines: [T("Change an input and redo the sums. Every figure below is calculated, not a quote.", "غيّر أي مدخل وأعد الحساب. كل رقم أدناه محسوب لا عرض سعر.")],
      items: [
        T("Inputs: token mix 20 input to 1 output (assumption: an agent reads far more than it writes).", "المدخلات: خليط الرموز 20 دخلاً مقابل 1 خرجاً (افتراض: الوكيل يقرأ أكثر مما يكتب)."),
        T("Inputs: 36 months of life for bought hardware (assumption); prices from OpenRouter, 2026-12-15.", "المدخلات: عمر العتاد المشترى 36 شهراً (افتراض)؛ والأسعار من OpenRouter، 2026-12-15."),
        T("Formula: blended price per million tokens = (20 x input price + 1 x output price) / 21.", "الصيغة: السعر المدمج لكل مليون رمز = (20 × سعر الدخل + 1 × سعر الخرج) / 21."),
        T("Cheapest Darkbloom ($0.024 / $0.144) = $0.0297 per million. DeepInfra ($0.06 / $0.36) = $0.0743 per million.", "الأرخص Darkbloom (0.024 / 0.144) = 0.0297 دولار للمليون. وDeepInfra (0.06 / 0.36) = 0.0743 دولار للمليون."),
        T("The proposed $10 monthly cap buys 10 / 0.0743 = about 135 million tokens a month at the DeepInfra price.", "السقف المقترح 10 دولارات شهرياً يشتري 10 / 0.0743 = نحو 135 مليون رمز شهرياً بسعر DeepInfra."),
      ],
    },
    {
      head: T("Break-even: a rented GPU", "التعادل: بطاقة مستأجرة"),
      items: [
        T("Rented 48 GB GPU on 24/7: monthly cost = $0.59 x 730 hours = $430.70 (RunPod A40).", "بطاقة 48 GB مشغّلة دائماً: الكلفة الشهرية = 0.59 × 730 ساعة = 430.70 دولار (RunPod A40)."),
        T("Break-even tokens = 430.70 / 0.0743 = about 5.8 billion tokens a month at the DeepInfra price.", "رموز التعادل = 430.70 / 0.0743 = نحو 5.8 مليار رمز شهرياً بسعر DeepInfra."),
        T("At the cheapest price: 430.70 / 0.0297 = about 14.5 billion. Below that, the API is cheaper.", "بأرخص سعر: 430.70 / 0.0297 = نحو 14.5 مليار. وتحت ذلك تكون الواجهة أرخص."),
      ],
    },
    {
      head: T("Break-even: a 128 GB machine", "التعادل: جهاز 128 GB"),
      items: [
        T("Monthly cost = $7,900 / 36 + $93 = $219.44 + $93 = $312.44.", "الكلفة الشهرية = 7,900 / 36 + 93 = 219.44 + 93 = 312.44 دولاراً."),
        T("Break-even = 312.44 / 0.0743 = about 4.2 billion tokens a month at the DeepInfra price.", "التعادل = 312.44 / 0.0743 = نحو 4.2 مليار رمز شهرياً بسعر DeepInfra."),
        T("At the cheapest price: 312.44 / 0.0297 = about 10.5 billion. The $93 running cost alone equals 1.25 billion tokens of API.", "بأرخص سعر: 312.44 / 0.0297 = نحو 10.5 مليار. وكلفة التشغيل وحدها (93 دولاراً) تساوي 1.25 مليار رمز من الواجهة."),
        T("Reading it: ten people would need billions of tokens a month for own hardware to pay for itself. Our real usage is not measured.", "القراءة: على عشرة أشخاص استعمال مليارات الرموز شهرياً ليسدد العتاد الخاص ثمنه. واستعمالنا الفعلي غير مقيس."),
      ],
    },
    {
      head: T("Our advice", "نصيحتنا"),
      items: [
        T("Now: (a) a hosted API through a kun gateway with a monthly cap, for non-private work only. A proposal until the owner decides.", "الآن: (أ) واجهة مستضافة عبر بوابة kun بسقف شهري، للأعمال غير الخاصة فقط. مقترح إلى أن يقرر المالك."),
        T("Reason: at today's prices the API costs far less than any machine until volume is in the billions of tokens a month.", "السبب: بأسعار اليوم تكلّف الواجهة أقل بكثير من أي جهاز ما لم يبلغ الحجم مليارات الرموز شهرياً."),
        T("Later: if you buy, buy one big unified-memory machine (d) for privacy and control, not to save money.", "لاحقاً: إن اشتريت فاشترِ جهازاً كبيراً واحداً بذاكرة موحّدة (د) من أجل الخصوصية والتحكم والعمل دون إنترنت، لا لتوفير المال. واستعمل (ز) الحواسيب للمهام المتوازية. ولا تبنِ على (و) قبل قياسه."),
        T("Use (g) the laptops for parallel jobs, and do not build on (f) before it is measured.", "استعمل (ز) الحواسيب للمهام المتوازية، ولا تبنِ على (و) قبل قياسه."),
        T("What would change it: a measured monthly token count above the break-even, or a rule that the work must be private.", "ما يغيّرها: عدد رموز شهري مقيس فوق نقطة التعادل، أو قاعدة توجب أن يكون العمل خاصاً."),
      ],
    },
    {
      head: T("Open questions", "أسئلة مفتوحة"),
      items: [
        T("How many tokens a month will the team really use? Nothing measures it yet.", "كم رمزاً شهرياً سيستعمل الفريق فعلاً؟ لا شيء يقيسه الآن."),
        T("What do the data-center machines cost, how many are there, is the 16 GB GPU memory or RAM, and on what network?", "كم تكلّف أجهزة مركز البيانات، وكم عددها، وهل الـ 16 GB ذاكرة بطاقة أم ذاكرة عادية، وعلى أي شبكة؟"),
        T("Is the $10 monthly hosted limit right? Proposed, not decided.", "هل سقف 10 دولارات شهرياً مناسب؟ مقترح لا قرار."),
        T("Not checked: Mac mini and MacBook Pro high-memory prices, Strix Halo December prices, RunPod Community Cloud, Replicate, used RTX 3090/4090.", "لم يُفحص: أسعار Mac mini وMacBook Pro بذاكرة كبيرة، وأسعار Strix Halo في ديسمبر، وRunPod Community Cloud، وReplicate، وRTX 3090/4090 المستعملة."),
      ],
    },
    {
      head: T("Sources", "المصادر"),
      items: [
        T("OpenRouter Qwen4-35B-A3B endpoints: https://openrouter.ai/api/v1/models/qwen/qwen4-35b-a3b/endpoints (checked 2026-12-15)", "نقاط OpenRouter لـQwen4-35B-A3B: https://openrouter.ai/api/v1/models/qwen/qwen4-35b-a3b/endpoints (فُحصت 2026-12-15)"),
        T("RunPod pricing: https://www.runpod.io/pricing (checked 2026-12-15)", "أسعار RunPod: https://www.runpod.io/pricing (فُحصت 2026-12-15)"),
        T("Modal pricing: https://modal.com/pricing (checked 2026-12-15)", "أسعار Modal: https://modal.com/pricing (فُحصت 2026-12-15)"),
        T("The Register on DGX Spark: https://www.theregister.com/a/5300622 (checked 2026-12-15)", "The Register عن DGX Spark: https://www.theregister.com/a/5300622 (فُحص 2026-12-15)"),
        T("llama.cpp RPC: https://github.com/ggml-org/llama.cpp/blob/master/tools/rpc/README.md (checked 2026-12-15)", "llama.cpp RPC: https://github.com/ggml-org/llama.cpp/blob/master/tools/rpc/README.md (فُحص 2026-12-15)"),
        T("kun hardware.mdx and machine/pool.mdx (local files, read 2026-12-15)", "hardware.mdx وmachine/pool.mdx في kun (ملفات محلية، قُرئت 2026-12-15)"),
      ],
    },
    {
      head: T("Where it stands", "أين وصلنا"),
      track: [
        R("Private work is limited to the person's own Claude", "العمل الخاص مقيَّد بـ Claude الخاص بالشخص", "chat/class.rs private_allowed", "works"),
        R("An idle-compute pool for fixed jobs exists", "يوجد مجمّع طاقة خاملة للمهام الثابتة", "pool/mod.rs plugin", "works"),
        R("A hosted Qwen4 route with a monthly cap is not built", "مسار Qwen4 مستضاف بسقف شهري غير مبني", "machine#235", "planned"),
        R("Splitting the 35B across laptops is not measured", "تقسيم 35B على الحواسيب غير مقيس", "machine#235", "gap"),
      ],
    },
    { discuss: true },
  ],
}
