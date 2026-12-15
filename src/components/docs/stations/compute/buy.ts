// docs/stations/compute/buy — hardware to buy: the options, what fits, what else the room needs, and our advice (databayt/machine#235).
// Prices are from compute-facts (checked 2026-12-15) or kun/content/docs/hardware.mdx; a price not confirmed on a primary page says "not checked".
import type { Block, Page, Text } from "../../config.ts"
import { B, Q, R, S, T } from "../helpers.ts"

const NOTE = T("File sizes: unsloth Qwen4-35B-A3B GGUF page, 2026-12-15. Memory for context and macOS is not checked, so a thin margin is tight.", "أحجام الملفات من صفحة unsloth لنموذج Qwen4-35B-A3B بصيغة GGUF، بتاريخ 2026-12-15. وذاكرة السياق وmacOS لم نتحقق منها، فالهامش الضيق ضيق.")
/** What fits in a choice, by file size alone: the shared note and the lines of this choice. */
const FIT = (...lines: Text[]): Block => ({ head: T("What fits (file size alone)", "ما الذي يتسع (بحجم الملف فقط)"), items: [...lines, NOTE] })
/** One pro and one con. */
const PC = (pro: Text, con: Text): Block => ({ head: T("Pro and con", "ميزة وعيب"), items: [pro, con] })
const P = "machine#235"

export const BUY: Page = {
  id: "compute-buy",
  parent: "compute",
  title: T("Buy", "شراء"),
  lead: T(
    "One machine that holds the whole model, or a GPU card. Prices checked 2026-12-15. Buying is for privacy, control and offline work, not for saving money.",
    "جهاز واحد يتسع للنموذج كاملاً، أو بطاقة رسوميات. الأسعار فُحصت بتاريخ 2026-12-15. الشراء للخصوصية والتحكم والعمل دون إنترنت، لا لتوفير المال.",
  ),
  blocks: [
    {
      head: T("Which machine?", "أي جهاز؟"),
      flow: [
        S("start", "Which machine to buy?", "أي جهاز نشتري؟", P, "planned"),
        Q("Must one machine hold Qwen4-35B-A3B alone at 4-bit (35.2 GB)?", "هل يجب أن يحمل جهاز واحد Qwen4-35B-A3B وحده بأربع بتات (35.2 GB)؟", [
          B("No", "لا", [S("end", "Mac Studio M5 Max 36 GB, $2,499 (the plan box); 30B-class models only", "Mac Studio M5 Max بذاكرة 36 GB بـ2,499 دولار (جهاز الخطة)؛ ونماذج بحجم 30B فقط", P, "planned")]),
          B("Yes", "نعم", [
            Q("Quiet on a desk, or a rack with CUDA?", "هادئ على مكتب، أم رف مع CUDA؟", [
              B("Quiet on a desk", "هادئ على مكتب", [
                Q("Is $5,000 or more available for the box?", "هل يتوفر 5,000 دولار أو أكثر للجهاز؟", [
                  B("Yes", "نعم", [S("end", "Mac Studio M5 Max 128 GB, $5,099 (hardware.mdx, not independently checked)", "Mac Studio M5 Max بذاكرة 128 GB بـ5,099 دولار (hardware.mdx، لم نتحقق باستقلال)", P, "planned")]),
                  B("No", "لا", [S("end", "Mac Studio M5 Max 64 GB: price not checked", "Mac Studio M5 Max بذاكرة 64 GB: السعر لم نتحقق منه", P, "planned")]),
                ]),
              ]),
              B("A rack with CUDA", "رف مع CUDA", [
                Q("Is $7,000 or more available?", "هل يتوفر 7,000 دولار أو أكثر؟", [
                  B("Yes", "نعم", [S("end", "NVIDIA DGX Spark 128 GB, $6,950 since 2026-10-02", "NVIDIA DGX Spark بذاكرة 128 GB بـ6,950 دولار منذ 2026-10-02", P, "planned")]),
                  B("No", "لا", [S("end", "AMD Ryzen AI Halo 128 GB, $3,999 at launch; third-party prices not checked", "AMD Ryzen AI Halo بذاكرة 128 GB بـ3,999 دولار عند الإطلاق؛ وأسعار غيره لم نتحقق منها", P, "planned")]),
                ]),
              ]),
            ]),
          ]),
        ]),
      ],
    },
    {
      head: T("The options", "الخيارات"),
      lines: [T("Pick one. The model is Qwen4-35B-A3B (Apache-2.0): Q4_K_M is 35.2 GB, Q8_0 is 60 GB, BF16 is 113 GB.", "اختر خياراً. النموذج Qwen4-35B-A3B (Apache-2.0): ملف Q4_K_M حجمه 35.2 GB وQ8_0 حجمه 60 GB وBF16 حجمه 113 GB.")],
      picker: [
        {
          id: "mac-36",
          title: T("Mac Studio M5 Max, 36 GB (the plan)", "Mac Studio M5 Max، ذاكرة 36 GB (الخطة)"),
          lead: T("$2,499 US list (Macworld, updated 2026-09-22), 460 GB/s. 480 W is the maximum rating; hardware.mdx estimates about 90 W under load.", "2,499 دولار قائمة أمريكا (Macworld، حُدّث 2026-09-22)، وعرض النطاق 460 GB/s. القدرة القصوى 480 W، وتقدّر hardware.mdx نحو 90 W تحت الحمل."),
          blocks: [
            FIT(T("Fits: Qwen3-Coder-30B-A3B Q4_K_M (18.6 GB) and gpt-oss-20b (11.6 GB).", "يتسع: Qwen3-Coder-30B-A3B بصيغة Q4_K_M (18.6 GB) وgpt-oss-20b (11.6 GB)."), T("Qwen4-35B-A3B only at 3-bit or lower: Q3_K_XL is 30.9 GB, tight. Q4_K_M (35.2 GB) does not fit.", "وQwen4-35B-A3B بثلاث بتات أو أقل فقط: Q3_K_XL حجمه 30.9 GB وهو ضيق. وQ4_K_M (35.2 GB) لا يتسع.")),
            PC(T("Pro: the cheapest Mac that is a real server; the plan costs it at about $5,300 all in, $93 a month.", "الميزة: أرخص ماك يصلح خادماً حقيقياً؛ والخطة تحسبه بنحو 5,300 دولار شاملة و93 دولاراً شهرياً."), T("Con: cannot run our target model at 4-bit, and memory cannot be added later.", "العيب: لا يشغّل نموذجنا المستهدف بأربع بتات، ولا تُضاف الذاكرة لاحقاً.")),
          ],
        },
        {
          id: "mac-64",
          title: T("Mac Studio M5 Max, 64 GB", "Mac Studio M5 Max، ذاكرة 64 GB"),
          lead: T("On Apple's buy page (18-core CPU, 40-core GPU, 1 TB) with no price shown: price not checked. With the 40-core GPU the bandwidth is 614 GB/s.", "في صفحة الشراء عند Apple (معالج 18 نواة ورسوميات 40 نواة وتخزين 1 TB) دون سعر معروض: السعر لم نتحقق منه. وعرض النطاق برسوميات 40 نواة هو 614 GB/s."),
          blocks: [
            FIT(T("Fits: Q4_K_M 35.2 GB, Q4_K_XL 36.2 GB, Q5_K_M 42.4 GB, Q6_K 50.9 GB.", "يتسع: Q4_K_M بحجم 35.2 GB وQ4_K_XL بحجم 36.2 GB وQ5_K_M بحجم 42.4 GB وQ6_K بحجم 50.9 GB."), T("Q8_0 at 60 GB leaves no room.", "وQ8_0 البالغ 60 GB لا يترك مجالاً.")),
            PC(T("Pro: the smallest Mac that holds our model at 4-bit with room for context.", "الميزة: أصغر ماك يتسع لنموذجنا بأربع بتات مع مجال للسياق."), T("Con: price not checked; hardware.mdx does not cover this size.", "العيب: السعر لم نتحقق منه، وhardware.mdx لا تغطي هذا الحجم.")),
          ],
        },
        {
          id: "mac-128",
          title: T("Mac Studio M5 Max, 128 GB", "Mac Studio M5 Max، ذاكرة 128 GB"),
          lead: T("$5,099 per hardware.mdx (+$2,600; Macworld gives no figure, so not independently checked). 614 GB/s, about 105 W measured there. The most memory an M5 Max has.", "5,099 دولارات بحسب hardware.mdx (بزيادة 2,600؛ ولا رقم عند Macworld فلم نتحقق باستقلال). عرض النطاق 614 GB/s ونحو 105 W مقيسة هناك. وهي أقصى ذاكرة لـM5 Max."),
          blocks: [
            FIT(T("Fits: every file up to Q8_K_XL (62.3 GB) with a wide margin.", "يتسع: كل الملفات حتى Q8_K_XL (62.3 GB) بهامش واسع."), T("BF16 (113 GB) fits on size but leaves about 15 GB: tight. gpt-oss-120b (62.8 GB) fits; hardware.mdx cites about 75 tok/s measured.", "وBF16 (113 GB) يتسع بالحجم لكنه يترك نحو 15 GB: ضيق. وgpt-oss-120b (62.8 GB) يتسع، وتذكر hardware.mdx نحو 75 tok/s مقيسة.")),
            PC(T("Pro: our model near full quality in one quiet, low-power box with no CUDA setup.", "الميزة: نموذجنا بجودة شبه كاملة في جهاز واحد هادئ قليل الاستهلاك دون إعداد CUDA."), T("Con: no CUDA or vLLM (macOS serves through MLX): it suits a few people or a queue, not dozens at once.", "العيب: لا CUDA ولا vLLM (يعمل macOS عبر MLX): يناسب أشخاصاً قلائل أو طابوراً، لا عشرات معاً.")),
          ],
        },
        {
          id: "mac-ultra",
          title: T("Mac Studio M5 Ultra، الأقوى", "Mac Studio M5 Ultra، الأقوى"),
          lead: T("From $5,499 for 96 GB (Macworld, 2026-12-15); up to 512 GB; 1.2 TB/s. hardware.mdx estimates about 220 W; 480 W is the maximum. Prices above 96 GB: not checked.", "من 5,499 دولاراً لذاكرة 96 GB (Macworld، 2026-12-15)؛ حتى 512 GB؛ وعرض النطاق 1.2 TB/s. وتقدّر hardware.mdx نحو 220 W والحد الأقصى 480 W. وأسعار ما فوق 96 GB لم نتحقق منها."),
          blocks: [
            FIT(T("At 96 GB: every file up to Q8_K_XL (62.3 GB) fits; BF16 (113 GB) does not.", "بذاكرة 96 GB: يتسع كل ملف حتى Q8_K_XL (62.3 GB)؛ ولا يتسع BF16 (113 GB)."), T("Larger memory sizes would hold BF16; their price is not checked.", "وتتسع الأحجام الأكبر لـBF16، وسعرها لم نتحقق منه.")),
            PC(T("Pro: 2.6 times the base Max's bandwidth, so faster writing and room for several models.", "الميزة: 2.6 ضعف عرض نطاق Max الأساسي، فالكتابة أسرع ويتسع لعدة نماذج."), T("Con: about $3,000 more than the plan box, bought before there is a queue to speed up.", "العيب: أغلى بنحو 3,000 دولار من جهاز الخطة، ونشتريه قبل أن يوجد طابور نسرّعه.")),
          ],
        },
        {
          id: "dgx",
          title: T("NVIDIA DGX Spark، ذاكرة 128 GB", "NVIDIA DGX Spark، ذاكرة 128 GB"),
          lead: T("$6,950 since 2026-10-02 (The Register); launch $3,999. 273 GB/s, 240 W power supply. No December price confirmed. A 64 GB version, about $4,999, comes via partners only.", "6,950 دولاراً منذ 2026-10-02 (The Register)؛ وسعر الإطلاق 3,999. وعرض النطاق 273 GB/s ومزوّد الطاقة 240 W. ولم يتأكد سعر ديسمبر. ونسخة 64 GB بنحو 4,999 عبر الشركاء فقط."),
          blocks: [
            FIT(T("At 128 GB: the same as the 128 GB Mac, with the same tight BF16.", "بذاكرة 128 GB: مثل ماك 128 GB، وBF16 ضيق فيه أيضاً.")),
            PC(T("Pro: CUDA and vLLM on Linux, a better shape for many users at once.", "الميزة: CUDA وvLLM على لينكس، وهو أنسب لمستخدمين كثيرين معاً."), T("Con: 273 GB/s is under two thirds of the Max's 460 GB/s, so slower writing, and it now costs more than a 128 GB Mac.", "العيب: 273 GB/s أقل من ثلثي 460 GB/s لدى Max فالكتابة أبطأ، وهو الآن أغلى من ماك 128 GB.")),
          ],
        },
        {
          id: "strix",
          title: T("AMD Ryzen AI Halo، حواسيب Strix Halo", "AMD Ryzen AI Halo، حواسيب Strix Halo"),
          lead: T("AMD's own box launched at $3,999 (Tom's Hardware). Third-party 128 GB mini PCs: $1,839 to $3,799 in snapshots of mixed dates, none from December 2026. Bandwidth and power: not checked.", "صندوق AMD أُطلق بـ3,999 دولار (Tom's Hardware). وحواسيب الشركات الأخرى بذاكرة 128 GB: بين 1,839 و3,799 في لقطات بتواريخ مختلفة، ولا واحدة من ديسمبر 2026. وعرض النطاق والقدرة: لم نتحقق."),
          blocks: [
            FIT(T("At 128 GB: the same file sizes as the other 128 GB machines.", "بذاكرة 128 GB: بأحجام الملفات نفسها في الأجهزة الأخرى ذات 128 GB.")),
            PC(T("Pro: the cheapest way to 128 GB in the snapshots we saw.", "الميزة: أرخص طريق إلى 128 GB في اللقطات التي رأيناها."), T("Con: prices are unconfirmed; speed and software support are not checked.", "العيب: الأسعار غير مؤكدة، والسرعة ودعم البرمجيات لم نتحقق منهما.")),
          ],
        },
        {
          id: "gpu",
          title: T("بطاقة رسوميات واحدة: RTX 5090 وRTX PRO 6000", "بطاقة رسوميات واحدة: RTX 5090 وRTX PRO 6000"),
          lead: T("5090, 32 GB: launch $1,999; cheapest US card $6,389 on 2026-09-14, often above $9,000. PRO 6000, 96 GB: launch $8,565, raised to $13,250. Power and bandwidth: not checked.", "5090 بذاكرة 32 GB: الإطلاق 1,999 دولار؛ وأرخص بطاقة أمريكية 6,389 في 2026-09-14، وغالباً فوق 9,000. وPRO 6000 بذاكرة 96 GB: الإطلاق 8,565 ورُفع إلى 13,250. القدرة وعرض النطاق: لم نتحقق."),
          blocks: [
            FIT(T("5090 (32 GB): IQ4_XS is 32 GB and does not fit; Q3_K_XL (30.9 GB) fits with no room for context.", "5090 (بذاكرة 32 GB): IQ4_XS حجمه 32 GB فلا يتسع؛ وQ3_K_XL (30.9 GB) يتسع دون مجال للسياق."), T("PRO 6000 (96 GB): every file up to Q8_K_XL (62.3 GB); BF16 does not fit.", "وPRO 6000 (بذاكرة 96 GB): كل الملفات حتى Q8_K_XL (62.3 GB)؛ ولا يتسع BF16.")),
            PC(T("Pro: the PRO 6000 holds the model alone on a server-grade card, with CUDA. A card also needs a PC around it.", "الميزة: PRO 6000 يحمل النموذج وحده على بطاقة للخوادم مع CUDA. والبطاقة تحتاج حاسوباً حولها."), T("Con: prices are several times launch price, and a 32 GB card is too small for our model.", "العيب: الأسعار أضعاف سعر الإطلاق، وبطاقة 32 GB أصغر من نموذجنا.")),
          ],
        },
        {
          id: "used",
          title: T("بطاقات 24 GB مستعملة: RTX 3090 وRTX 4090", "بطاقات 24 GB مستعملة: RTX 3090 وRTX 4090"),
          lead: T("No price found, so not checked: read live second-hand listings first. A rented RTX 4090 is $0.89 an hour on RunPod (Cloud page).", "لم نجد سعراً فهو غير مفحوص: اقرأ الإعلانات المستعملة الحية أولاً. وتُستأجر RTX 4090 بـ0.89 دولار للساعة عند RunPod (صفحة السحابة)."),
          blocks: [
            FIT(T("24 GB: Qwen4-35B-A3B at IQ1_S (21.3 GB) fits and nothing larger; the quality cost of 1-bit is not checked.", "ذاكرة 24 GB: يتسع Qwen4-35B-A3B بصيغة IQ1_S (21.3 GB) ولا يتسع ما هو أكبر؛ وأثر بت واحد في الجودة لم نتحقق منه."), T("Qwen3-Coder-30B-A3B Q4_K_M (18.6 GB) and gpt-oss-20b (11.6 GB) fit.", "ويتسع Qwen3-Coder-30B-A3B بصيغة Q4_K_M (18.6 GB) وgpt-oss-20b (11.6 GB).")),
            PC(T("Pro: the cheapest way to run a 30B-class model on a card.", "الميزة: أرخص طريق لتشغيل نموذج بحجم 30B على بطاقة."), T("Con: too small for Qwen4-35B-A3B at usable quality; no warranty; prices not checked.", "العيب: أصغر من أن تشغّل Qwen4-35B-A3B بجودة مقبولة؛ ولا ضمان؛ والأسعار غير مفحوصة.")),
          ],
        },
      ],
    },
    {
      head: T("Prices have moved", "الأسعار تغيّرت"),
      items: [
        T("The DGX Spark rose from $3,999 at launch to $6,950 on 2026-10-02; memory costs are cited.", "ارتفع DGX Spark من 3,999 دولار عند الإطلاق إلى 6,950 في 2026-10-02، مع ذكر تكاليف الذاكرة."),
        T("kun's hardware.mdx still says about $4,000 to $4,700 for it. That figure is stale; the owner can correct it there.", "ما زالت hardware.mdx في kun تذكر نحو 4,000 إلى 4,700 له. الرقم قديم، ويستطيع المالك تصحيحه هناك."),
        T("Mac Studio's starting price went from $1,999 to $2,499 in June 2026; Macworld blames RAM costs.", "ارتفع سعر بداية Mac Studio من 1,999 إلى 2,499 دولار في يونيو 2026؛ وتنسب Macworld ذلك لتكلفة الذاكرة."),
        T("GPUs cost several times launch price: RTX 5090 $6,389 to $9,000 against $1,999; RTX PRO 6000 $13,250 against $8,565.", "البطاقات بأضعاف سعر الإطلاق: RTX 5090 بين 6,389 و9,000 مقابل 1,999؛ وRTX PRO 6000 بـ13,250 مقابل 8,565."),
        T("These are US prices. Rwanda adds freight, duty and VAT: get a Kigali reseller quote and a Dubai quote first.", "هذه أسعار أمريكية. وتضيف رواندا الشحن والجمارك والضريبة: خذ عرضاً من وكيل في كيغالي وآخر من دبي أولاً."),
      ],
    },
    {
      head: T("What else you must buy", "ماذا يجب أن تشتري أيضاً"),
      items: [
        T("UPS: APC Back-UPS Pro 1500 (BR1500MI, 230 V), about $300; about 73 minutes at 143 W. Do not import the 120 V sibling.", "مصدر طاقة احتياطي: APC Back-UPS Pro 1500 (BR1500MI بجهد 230 V) بنحو 300 دولار؛ ونحو 73 دقيقة عند 143 W. ولا تستورد نسخة 120 V."),
        T("Fibre: about $50 install and about $60 a month, an estimate until a written quote.", "الألياف: نحو 50 دولاراً تركيب ونحو 60 شهرياً، تقدير إلى أن يصل عرض مكتوب."),
        T("LTE failover router on a second carrier: about $150, then about $20 a month.", "راوتر LTE احتياطي على مشغّل ثانٍ: نحو 150 دولاراً ثم نحو 20 شهرياً."),
        T("Backup: a 4 TB Thunderbolt 5 SSD for Time Machine (about $400) plus an off-site copy to S3.", "النسخ الاحتياطي: قرص Thunderbolt 5 بسعة 4 TB لـTime Machine (نحو 400 دولار) مع نسخة خارجية إلى S3."),
        T("Desk parts, only if a person sits at it: Studio Display $1,599, keyboard $149, trackpad $129.", "قطع المكتب، إن جلس عليه شخص فقط: شاشة Studio Display بـ1,599 ولوحة مفاتيح بـ149 ولوحة لمس بـ129."),
        T("Plan total: about $5,300 for the 36 GB box and about $7,900 with 128 GB, then about $93 a month.", "مجموع الخطة: نحو 5,300 دولار لجهاز 36 GB ونحو 7,900 مع 128 GB، ثم نحو 93 دولاراً شهرياً."),
      ],
    },
    {
      head: T("Buy once or wait", "نشتري الآن أم ننتظر"),
      items: [
        T("Apple memory is fixed at purchase and cannot be added later, so the size is the decision, not the model name.", "ذاكرة Apple ثابتة عند الشراء ولا تُضاف لاحقاً، فالحجم هو القرار لا اسم الطراز."),
        T("Buy the class, not the SKU: a Max-class chip with enough memory for the model we run on the day we order.", "اشتر الفئة لا الطراز: شريحة من فئة Max بذاكرة تكفي النموذج الذي نشغّله يوم الطلب."),
        T("Apple refreshes chips about yearly and each generation raises bandwidth (hardware.mdx).", "تحدّث Apple شرائحها نحو سنوياً وكل جيل يرفع عرض النطاق (hardware.mdx)."),
        T("Prices are rising on memory costs, which argues against waiting for a drop. Nothing we read promises either way: not checked.", "الأسعار ترتفع بسبب تكلفة الذاكرة، وهذا يضعف حجة انتظار الانخفاض. ولا شيء قرأناه يَعِد باتجاه: لم نتحقق."),
      ],
    },
    {
      head: T("Our advice", "نصيحتنا"),
      items: [
        T("If we buy: one Mac Studio M5 Max with 64 GB or more, not the 36 GB plan box.", "إن اشترينا: Mac Studio M5 Max واحد بذاكرة 64 GB أو أكثر، لا جهاز الخطة بـ36 GB."),
        T("Reason one: the 36 GB box cannot hold our model at 4-bit with context (35.2 GB file), and memory cannot be added later.", "السبب الأول: جهاز 36 GB لا يحمل نموذجنا بأربع بتات مع السياق (ملف 35.2 GB)، ولا تُضاف الذاكرة لاحقاً."),
        T("Reason two: GPUs and the DGX Spark now cost more than a Mac with the same memory, and the Mac needs no CUDA setup for 10 people.", "السبب الثاني: البطاقات وDGX Spark أغلى الآن من ماك بالذاكرة نفسها، والماك لا يحتاج إعداد CUDA لعشرة أشخاص."),
        T("Buy it for privacy, control and offline use, not savings. The Compare page has the break-even.", "اشتره للخصوصية والتحكم والعمل دون إنترنت، لا للتوفير. وصفحة المقارنة فيها نقطة التعادل."),
        T("Example (calculated): 50M input plus 10M output tokens a month at Alibaba's price is $6.60; the plan's running cost alone is about $93.", "مثال (محسوب): 50M رمز دخلاً و10M خرجاً شهرياً بسعر Alibaba تكلّف 6.60 دولار؛ وتكلفة تشغيل الخطة وحدها نحو 93."),
        T("What would change it: a Kigali quote far above US list; a measured need for many users at once (then CUDA); or private work that must run on our own metal.", "ما يغيّرها: عرض من كيغالي أعلى كثيراً من القائمة الأمريكية؛ أو حاجة مقيسة لمستخدمين كثيرين معاً (فعندها CUDA)؛ أو عمل خاص يجب أن يعمل على أجهزتنا."),
        T("Nothing here is a purchase order. The owner chose hosted now, own servers later.", "لا شيء هنا أمر شراء. اختار المالك الاستضافة الآن والخوادم الخاصة لاحقاً."),
      ],
    },
    {
      head: T("Open questions", "أسئلة مفتوحة"),
      items: [
        T("Which memory size: 64 GB or 128 GB? The 64 GB price is not checked; the 128 GB price rests on hardware.mdx.", "أي حجم ذاكرة: 64 GB أم 128 GB؟ سعر 64 GB لم نتحقق منه؛ وسعر 128 GB يستند إلى hardware.mdx."),
        T("Kigali reseller or Dubai, and the landed price with duty and VAT.", "وكيل في كيغالي أم دبي، والسعر الواصل بالجمارك والضريبة."),
        T("How much memory the context and macOS need on top of the file: measure it on a borrowed machine first.", "كم ذاكرة يحتاج السياق وmacOS فوق الملف: قِسه على جهاز مستعار أولاً."),
        T("Who owns the box, whose desk it sits on, and who has physical access.", "من يملك الجهاز، وعلى مكتب من يوضع، ومن له وصول مادي إليه."),
        T("Does the owner correct the stale DGX Spark figure in hardware.mdx?", "هل يصحّح المالك رقم DGX Spark القديم في hardware.mdx؟"),
      ],
    },
    {
      head: T("Where it stands", "أين وصلنا"),
      track: [
        R("The hardware plan (36 GB Mac Studio, UPS, link) is written, not bought", "خطة العتاد (ماك Studio بـ36 GB ومصدر الطاقة والاتصال) مكتوبة وليست مشتراة", P, "planned"),
        R("Prices of the options checked on 2026-12-15", "أسعار الخيارات فُحصت في 2026-12-15", P, "works"),
        R("Prices of the 64 GB Mac, Strix Halo mini PCs (December) and used GPUs", "أسعار ماك 64 GB وحواسيب Strix Halo (في ديسمبر) والبطاقات المستعملة", P, "gap"),
        R("The DGX Spark figure in hardware.mdx is stale", "رقم DGX Spark في hardware.mdx قديم", P, "gap"),
        R("No machine has been ordered", "لم يُطلب أي جهاز", P, "planned"),
      ],
    },
    {
      head: T("Sources", "المصادر"),
      items: [
        T("Macworld, 2026 Mac Studio M5: https://www.macworld.com/article/2973459/2026-mac-studio-m5-release-date-specs-price-rumors.html (2026-12-15)", "Macworld عن Mac Studio M5 لعام 2026: https://www.macworld.com/article/2973459/2026-mac-studio-m5-release-date-specs-price-rumors.html (2026-12-15)"),
        T("Apple Mac Studio specs: https://www.apple.com/mac-studio/specs/ and buy page https://www.apple.com/shop/buy-mac/mac-studio (2026-12-15)", "مواصفات Mac Studio عند Apple: https://www.apple.com/mac-studio/specs/ وصفحة الشراء https://www.apple.com/shop/buy-mac/mac-studio (2026-12-15)"),
        T("The Register, DGX Spark price: https://www.theregister.com/a/5300622 ; NVIDIA: https://www.nvidia.com/en-us/products/workstations/dgx-spark/ (2026-12-15)", "The Register عن سعر DGX Spark: https://www.theregister.com/a/5300622 ؛ وNVIDIA: https://www.nvidia.com/en-us/products/workstations/dgx-spark/ (2026-12-15)"),
        T("Tom's Hardware, Ryzen AI Halo $3,999 and RTX PRO 6000 $13,250 (article links in the facts file); TechRadar, RTX 5090 prices (2026-12-15)", "Tom's Hardware عن Ryzen AI Halo بـ3,999 وRTX PRO 6000 بـ13,250 (الروابط في ملف الحقائق)؛ وTechRadar عن أسعار RTX 5090 (2026-12-15)"),
        T("Model file sizes: https://huggingface.co/unsloth/Qwen4-35B-A3B-GGUF (2026-12-15)", "أحجام ملفات النموذج: https://huggingface.co/unsloth/Qwen4-35B-A3B-GGUF (2026-12-15)"),
        T("The hardware plan: kun/content/docs/hardware.mdx (UPS, link, backup, 128 GB price)", "خطة العتاد: kun/content/docs/hardware.mdx (مصدر الطاقة والاتصال والنسخ الاحتياطي وسعر 128 GB)"),
      ],
    },
    { discuss: true },
  ],
}
