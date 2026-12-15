// docs/stations/compute/laptops — spreading the company's work across team laptops: what the pool does today and what it does not (databayt/machine#235).
// Every `works` row was read in src/components/pool/ and kun's src/lib/machine/pool.ts on 2026-12-15; `planned` is not built.
import type { Page } from "../../config.ts"
import { B, R, S, T } from "../helpers.ts"

/** One job, from the request to the result, as the code does it. Kun's side (pool.ts) is named in the text. */
const JOB = [
  S("start", "A person sends a job: a kind, a few settings and up to 10 files", "يرسل شخص مهمة: نوعاً وبعض الإعدادات وحتى 10 ملفات", "pool/submit.rs submit_with", "works"),
  S("step", "The app checks the kind and settings, then asks kun to create the job", "يفحص التطبيق النوع والإعدادات ثم يطلب من kun إنشاء المهمة", "pool/params.rs validate", "works"),
  S("step", "Each input file goes up to storage by a link kun gave. Any failure cancels the job", "يُرفع كل ملف إدخال إلى التخزين برابط من kun. وأي فشل يلغي المهمة", "pool/submit.rs cancel_quietly", "works"),
  S("step", "Kun moves the job from uploading to queued. An upload not finished in 24 hours is cancelled (pool.ts markReady)", "ينقل kun المهمة من الرفع إلى الانتظار. والرفع غير المكتمل خلال 24 ساعة يُلغى (pool.ts ‏markReady)", "machine#235", "works"),
  S("ask", "Is a lending machine eligible right now?", "هل يوجد جهاز مُعير مؤهل الآن؟", "pool/donor_rules.rs gate", undefined, [
    B("no", "لا", [S("end", "The job waits in the queue", "تنتظر المهمة في الطابور", "machine#235", "works")]),
    B("yes", "نعم", [
      S("step", "The machine claims the job. Kun allows at most 2 claims per job (POOL_MAX_CLAIMS)", "يطالب الجهاز بالمهمة. ويسمح kun بمطالبتين على الأكثر لكل مهمة (POOL_MAX_CLAIMS)", "pool/donor_protocol.rs claim", "works"),
      S("step", "It downloads the inputs and runs a fixed template (whisper, Blender or ffmpeg) with no shell", "ينزّل المدخلات ويشغّل قالباً ثابتاً (whisper أو Blender أو ffmpeg) بلا صدفة أوامر", "pool/donor_template.rs run_template", "works"),
      S("ask", "Does it go silent for 15 minutes?", "هل يصمت 15 دقيقة؟", "pool/donor_protocol.rs report", undefined, [
        B("yes", "نعم", [
          S("step", "Kun puts the job back in the queue for another machine (pool.ts requeueStale)", "يعيد kun المهمة إلى الطابور لجهاز آخر (pool.ts ‏requeueStale)", "machine#235", "works"),
          S("end", "Another machine claims it, within the 2-claim cap", "يطالب بها جهاز آخر ضمن حد المطالبتين", "machine#235", "works"),
        ]),
        B("no", "لا", [
          S("step", "It uploads the outputs and finishes the job", "يرفع المخرجات وينهي المهمة", "pool/donor_protocol.rs run_claimed", "works"),
          S("end", "The requester gets a note that the job is done (pool.ts finishJob)", "يصل مرسل المهمة إشعار بانتهائها (pool.ts ‏finishJob)", "machine#235", "works"),
        ]),
      ]),
    ]),
  ]),
]

export const LAPTOPS: Page = {
  id: "compute-laptops",
  parent: "compute",
  title: T("Laptops", "الحواسيب"),
  lead: T(
    "Can the company's laptops share the work? Today they can share heavy file jobs (transcribe, render, encode). They cannot share a big model. This page says what is built, what would suit laptops next, and what must never go to one.",
    "هل تستطيع حواسيب الشركة تقاسم العمل؟ اليوم تتقاسم مهام الملفات الثقيلة (التفريغ والتصيير والترميز). ولا تستطيع تقاسم نموذج كبير. تبيّن الصفحة ما بُني وما يناسب الحواسيب لاحقاً وما لا يذهب إليها أبداً.",
  ),
  blocks: [
    { head: T("One job, from request to result", "مهمة واحدة من الطلب إلى النتيجة"), flow: JOB },
    {
      head: T("Two things called “pool”", "شيئان باسم «pool»"),
      items: [
        T("In Machine's code, `pool` means idle-compute sharing between laptops (this page).", "في شيفرة Machine، `pool` تعني تقاسم وقت الحواسيب الخامل بين الحواسيب (هذه الصفحة)."),
        T("In kun's pool.mdx, “Pool” means the free-model gateway, a different thing (see the free pool on the Safe page).", "وفي pool.mdx عند kun، «Pool» تعني بوابة النماذج المجانية، وهي شيء مختلف (انظر المسار المجاني في صفحة الأمان)."),
      ],
    },
    {
      head: T("What the pool does today", "ما يفعله التجميع اليوم"),
      items: [
        T("Three job kinds: transcribe (whisper), render (Blender: eevee or cycles, png or mp4) and encode (ffmpeg: h264-web, hevc or proxy).", "ثلاثة أنواع: تفريغ صوت (whisper) وتصيير (Blender: ‏eevee أو cycles، png أو mp4) وترميز (ffmpeg: ‏h264-web أو hevc أو proxy)."),
        T("Kun's own list in src/lib/machine/contract.ts has a fourth kind, stt.vibevoice, that this app's templates do not run (pool/params.rs KINDS has three).", "في قائمة kun نفسها (src/lib/machine/contract.ts) نوع رابع هو stt.vibevoice لا تشغّله قوالب هذا التطبيق (في pool/params.rs ‏KINDS ثلاثة)."),
        T("A machine offers a kind only if its tool is installed.", "ولا يعرض الجهاز نوعاً إلا إذا كانت أداته مثبّتة."),
        T("It is opt-in. A person turns sharing on, chooses the kinds to lend and how many idle minutes must pass first.", "الاشتراك اختياري. يشغّل الشخص المشاركة ويختار الأنواع التي يعيرها وعدد دقائق الخمول المطلوبة."),
        T("The default is 10 idle minutes, and the allowed range is 1 to 1440.", "الافتراضي 10 دقائق خمول، والمدى المسموح من 1 إلى 1440."),
        T("Fixed templates only. A lender never runs what a requester sends: kun hands over a kind and a few settings, and the machine validates them again.", "قوالب ثابتة فقط. لا يشغّل المُعير ما يرسله الطالب: يسلّم kun نوعاً وبعض الإعدادات، فيعيد الجهاز فحصها."),
        T("The command is built with no shell, and it is never a Claude run. Every call goes through kun; machines never talk to each other.", "ويُبنى الأمر بلا صدفة أوامر وليس تشغيل Claude أبداً. وكل نداء يمر عبر kun، ولا تتحدث الأجهزة مع بعضها."),
      ],
    },
    {
      head: T("What a machine must pass to claim", "ما يجتازه الجهاز ليطالب بمهمة"),
      items: [
        T("Sharing is on, at least one kind is chosen and its tool is installed.", "المشاركة مفعّلة ونوع واحد على الأقل مختار وأداته مثبّتة."),
        T("The setup doctor is not red.", "فحص الإعداد ليس أحمر."),
        T("It is on mains power. An unknown power reading counts as not eligible.", "الجهاز موصول بالكهرباء. والقراءة المجهولة للطاقة تعني غير مؤهل."),
        T("It has been idle for the chosen minutes. An unknown idle reading also counts as not eligible.", "وقد خمل المدة المختارة. والقراءة المجهولة للخمول تعني غير مؤهل أيضاً."),
      ],
    },
    {
      head: T("What a machine checks per job", "ما يفحصه الجهاز لكل مهمة"),
      items: [
        T("The job is queued, its kind is accepted here, and its settings are valid. Transcribe also needs a whisper model file.", "المهمة في الانتظار ونوعها مقبول هنا وإعداداتها صحيحة. والتفريغ يحتاج أيضاً ملف نموذج whisper."),
        T("Enough free disk: the job's stated need, or three times its input size.", "قرص فارغ كافٍ: حاجة المهمة المعلنة أو ثلاثة أضعاف حجم مدخلاتها."),
        T("Enough free memory for what the job states. The app asks for 4 GB for render, 2 GB for transcribe and 1 GB for encode.", "ذاكرة فارغة كافية لما تذكره المهمة. يطلب التطبيق 4 GB للتصيير و2 GB للتفريغ و1 GB للترميز."),
        T("A GPU only if the job says it needs one.", "ومعالج رسوميات فقط إن طلبته المهمة."),
        T("Not checked today: a battery level. A laptop on mains lends even at a low charge.", "غير مفحوص اليوم: مستوى البطارية. فالحاسوب الموصول بالكهرباء يُعير ولو كان شحنه منخفضاً."),
        T("A GPU is not detected either: its reading is always “unknown”, which never blocks a job.", "ولا يُكشف معالج الرسوميات أيضاً: قراءته دائماً «مجهول» ولا تمنع مهمة."),
      ],
    },
    {
      head: T("What the fleet looks like", "كيف يبدو الأسطول"),
      items: [
        T("Kun records each machine's cpu, ram, gpu, disk, internet and power in a heartbeat the app sends (kun src/lib/machine/contract.ts, `resources`).", "يسجّل kun معالج كل جهاز وذاكرته ومعالج رسوميات وقرصه وإنترنته وطاقته في نبضة يرسلها التطبيق (kun src/lib/machine/contract.ts، `resources`)."),
        T("Only three machines are registered in kun today: an Apple M4 and two Intel laptops.", "اليوم ثلاثة أجهزة فقط مسجّلة في kun: Apple M4 وحاسوبان بمعالج Intel."),
        T("One Intel laptop has a 4 GB GPU and one has none that helps.", "أحد حاسوبي Intel بمعالج رسوميات 4 GB والآخر بلا معالج رسوميات مفيد."),
        T("Their records show measured download speeds of 3.8 to 17 Mbps, and no memory figure yet.", "وتُظهر سجلاتها سرعات تنزيل مقيسة من 3.8 إلى 17 Mbps، ولا رقم للذاكرة بعد."),
        T("The owner says the team has about 10 laptops of 8 or 16 GB. The other seven are not registered, so nothing here is measured for them.", "ويقول المالك إن للفريق نحو 10 حواسيب محمولة بذاكرة 8 أو 16 GB؛ والسبعة الباقية غير مسجّلة، فلا قياس لها هنا."),
        T("What that means: a laptop cannot hold a 35B model, and a link of a few Mbps makes moving big files slow.", "ومعنى ذلك: لا يتسع الحاسوب لنموذج 35B، ورابط بضعة Mbps يبطّئ نقل الملفات الكبيرة."),
        T("Small jobs on small files suit it.", "وتناسبه المهام الصغيرة على ملفات صغيرة."),
      ],
    },
    {
      head: T("What suits laptops", "ما يناسب الحواسيب"),
      picker: [
        { id: "transcribe", title: T("Transcribe, render, encode", "تفريغ وتصيير وترميز"), lead: T("Exists. Independent file jobs, each on one machine.", "موجود. مهام ملفات مستقلة، كل واحدة على جهاز."), blocks: [{ items: [T("Why it suits: a job is one machine's work, so slow links and small memory cost time, not correctness.", "لماذا يناسب: المهمة عمل جهاز واحد، فالروابط البطيئة والذاكرة الصغيرة تكلّف وقتاً لا صحة."), T("Many jobs run in parallel on many laptops. Status: works (pool/params.rs KINDS).", "وتعمل مهام كثيرة بالتوازي على حواسيب كثيرة. الحالة: يعمل (pool/params.rs ‏KINDS).")] }] },
        { id: "embed", title: T("Embeddings and classification", "تمثيلات وتصنيف"), lead: T("Planned, not built. Small models on many short inputs.", "مخطط ولم يُبنَ. نماذج صغيرة على مدخلات قصيرة كثيرة."), blocks: [{ items: [T("Why it would suit: a small model fits in 8 GB, and each input is independent.", "لماذا سيناسب: النموذج الصغير يتسع في 8 GB وكل مدخل مستقل."), T("Not built: the pool has no such kind. Adding one means a new fixed template on both sides (kun and the app).", "لم يُبنَ: لا يملك التجميع هذا النوع. وإضافته قالب ثابت جديد في الطرفين (kun والتطبيق)."), T("Which small model to use is not checked: no Qwen4 small model was found on 2026-12-15.", "أي نموذج صغير يُستخدم غير مفحوص: لم يوجد نموذج Qwen4 صغير في 2026-12-15.")] }] },
        { id: "drafts", title: T("Drafts with a small model", "مسودات بنموذج صغير"), lead: T("Planned, not built. Non-private text only.", "مخطط ولم يُبنَ. نص غير خاص فقط."), blocks: [{ items: [T("Why it might suit: short drafts do not need a 35B model.", "لماذا قد يناسب: المسودات القصيرة لا تحتاج نموذج 35B."), T("Why to be careful: a small model writes worse, and the draft must be non-private work.", "ولماذا الحذر: النموذج الصغير يكتب أسوأ، ويجب أن تكون المسودة عملاً غير خاص.")] }] },
        { id: "coding", title: T("Interactive coding with a big model", "برمجة تفاعلية بنموذج كبير"), lead: T("Does not suit.", "لا تناسب."), blocks: [{ items: [T("Why not: the model does not fit on one laptop. Splitting it makes each token pass through every machine in turn.", "لماذا لا: لا يتسع النموذج في حاسوب واحد، وتقسيمه يجعل كل رمز يمر بكل جهاز بالتتابع."), T("A coding agent needs many fast steps over slow links. Expected to be too slow; an estimate until measured.", "ووكيل البرمجة يحتاج خطوات كثيرة سريعة عبر روابط بطيئة. المتوقع بطء شديد؛ وهذا تقدير حتى يُقاس.")] }] },
      ],
    },
    {
      head: T("Splitting one big model across laptops", "تقسيم نموذج كبير على الحواسيب"),
      items: [
        T("This is a different idea from the pool. The pool gives each laptop a whole job.", "هذه فكرة مختلفة عن التجميع. التجميع يعطي كل حاسوب مهمة كاملة."),
        T("Splitting cuts one model into pieces, one per laptop, so every word the model writes must travel through all of them.", "أما التقسيم فيقطّع نموذجاً واحداً إلى أجزاء، جزء لكل حاسوب، فتمر كل كلمة يكتبها النموذج بها كلها."),
        T("Whether it is usable is not known. The owner chose on 2026-12-15 to test it before building anything.", "هل هو قابل للاستخدام غير معروف. قرر المالك في 2026-12-15 اختباره قبل بناء أي شيء."),
        T("The test is on the compute-build page: 16 GB laptops on one wired switch. Nothing is built for it in Machine.", "الاختبار في صفحة compute-build: حواسيب 16 GB على مبدّل واحد سلكي. ولا شيء مبني له في Machine."),
      ],
    },
    {
      head: T("Rules we would add", "قواعد نقترح إضافتها"),
      track: [
        R("Lend only when idle for the chosen minutes", "الإعارة عند الخمول للمدة المختارة فقط", "pool/donor_rules.rs gate", "works"),
        R("Lend only on mains power", "الإعارة عند الكهرباء فقط", "pool/donor_rules.rs Battery", "works"),
        R("A battery floor: no lending below a charge level", "حدّ أدنى للبطارية: لا إعارة تحت مستوى شحن", "machine#235", "planned"),
        R("Detect a GPU, so a job that needs one is not sent to a machine without", "كشف معالج الرسوميات حتى لا تصل مهمة تحتاجه إلى جهاز بدونه", "pool/queries.rs snapshot", "planned"),
        R("Fair share between lenders", "عدالة التوزيع بين المُعيرين", "machine#235", "planned"),
        R("Points for lenders (src/components/points reads closed issues only)", "نقاط للمُعيرين (src/components/points يقرأ القضايا المغلقة فقط)", "machine#235", "planned"),
      ],
    },
    {
      head: T("What never goes to a laptop", "ما لا يذهب إلى حاسوب أبداً"),
      items: [
        T("Client data. A lending machine belongs to another person; a job's files sit on their disk while it runs.", "بيانات العملاء. الجهاز المُعير ملك لشخص آخر، وتبقى ملفات المهمة على قرصه أثناء العمل."),
        T("Secrets and keys.", "الأسرار والمفاتيح."),
        T("Claude runs. The pool refuses them by design: its kinds are file jobs only.", "تشغيلات Claude. يرفضها التجميع بالتصميم: أنواعه مهام ملفات فقط."),
      ],
    },
    {
      head: T("Our advice", "نصيحتنا"),
      items: [
        T("Keep the pool for what it does: many independent file jobs.", "أبقوا التجميع لما يفعله: مهام ملفات مستقلة كثيرة."),
        T("Add small-model jobs (embeddings, classification) only after the owner picks which jobs matter.", "وأضيفوا مهام النماذج الصغيرة (تمثيلات، تصنيف) بعد أن يحدد المالك أي المهام تهم."),
        T("Reason: a laptop's strength is being many machines at once, not one big one. 8 or 16 GB and a few Mbps cannot hold or feed a big model.", "السبب: قوة الحاسوب أنه أجهزة كثيرة معاً لا جهاز كبير واحد. و8 أو 16 GB مع بضعة Mbps لا تحمل نموذجاً كبيراً ولا تغذّيه."),
        T("Do not build on a split model until the test passes. Expect it to fail the coding-agent bar; that is an estimate until measured.", "لا تبنوا على نموذج مقسّم قبل نجاح الاختبار. المتوقع أن يفشل أمام معيار وكيل البرمجة؛ وهذا تقدير حتى يُقاس."),
        T("What would change it: a measured test that passes, or a wired room of laptops with fast links.", "ما قد يغيّرها: اختبار مقيس ينجح، أو غرفة حواسيب بروابط سلكية سريعة."),
      ],
    },
    {
      head: T("Open questions", "أسئلة مفتوحة"),
      items: [
        T("Which laptops lend time, and who agrees to it?", "أي الحواسيب تعير وقتها، ومن يوافق؟"),
        T("Which jobs should be added to the pool, if any?", "أي المهام تُضاف إلى التجميع، إن وُجدت؟"),
        T("Should lenders get points or another reward, and who pays for it?", "هل ينال المُعيرون نقاطاً أو مكافأة أخرى، ومن يدفع؟"),
        T("Do we add a battery floor before more people turn sharing on?", "هل نضيف حدّاً أدنى للبطارية قبل أن يشغّل مزيد من الناس المشاركة؟"),
      ],
    },
    {
      head: T("Where it stands", "أين وصلنا"),
      track: [
        R("Opt-in sharing with idle minutes, kinds and eligibility checks", "مشاركة اختيارية بدقائق خمول وأنواع وفحوص أهلية", "pool/donor_rules.rs job_fits", "works"),
        R("Fixed templates for transcribe, render and encode, no shell", "قوالب ثابتة للتفريغ والتصيير والترميز بلا صدفة أوامر", "pool/params.rs validate", "works"),
        R("Requester side: create, upload, ready, cancel", "جهة الطالب: إنشاء ورفع وجاهزية وإلغاء", "pool/submit.rs submit_with", "works"),
        R("Job table with claim limit, stale requeue and done note (kun src/lib/machine/pool.ts)", "جدول المهام مع حد المطالبة وإعادة الطابور وإشعار الإنجاز (kun src/lib/machine/pool.ts)", "machine#235", "works"),
        R("Battery floor, GPU detection, fair share, points for lenders", "حد البطارية وكشف معالج الرسوميات وعدالة التوزيع ونقاط المُعيرين", "machine#235", "planned"),
        R("Small-model jobs (embeddings, classification, drafts)", "مهام النماذج الصغيرة (تمثيلات وتصنيف ومسودات)", "machine#235", "planned"),
        R("A split big model across laptops (the test is on the compute-build page)", "نموذج كبير مقسّم على الحواسيب (الاختبار في صفحة compute-build)", "machine#235", "planned"),
      ],
    },
    { discuss: true },
  ],
}
