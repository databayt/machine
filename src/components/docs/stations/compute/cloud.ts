// docs/stations/compute/cloud — cloud power to use: hosted APIs, serverless and rented GPUs, credits, calculated costs and privacy (databayt/machine#235).
// Every price is from compute-facts (checked 2026-12-15); a figure we compute shows its formula and inputs and is labelled calculated.
import type { Page } from "../../config.ts"
import { B, Q, R, S, T } from "../helpers.ts"

const P = "machine#235"

export const CLOUD: Page = {
  id: "compute-cloud",
  parent: "compute",
  title: T("Cloud", "سحابة"),
  lead: T(
    "Run the model on someone else's machines: by the token, by the second, by the hour, or on credits. Prices checked 2026-12-15, in US dollars.",
    "شغّل النموذج على أجهزة غيرنا: بالرمز أو بالثانية أو بالساعة أو بالرصيد المجاني. الأسعار فُحصت بتاريخ 2026-12-15 بالدولار الأمريكي.",
  ),
  blocks: [
    {
      head: T("Which cloud option?", "أي خيار سحابي؟"),
      flow: [
        S("start", "Which cloud option?", "أي خيار سحابي؟", P, "planned"),
        Q("Is the data private (client data, a private department)?", "هل البيانات خاصة (بيانات عملاء أو قسم خاص)؟", [
          B("Yes", "نعم", [S("fail", "Not hosted: keep it on the person's own Claude or our own machines", "ليست للاستضافة: تبقى على Claude الخاص بالشخص أو أجهزتنا", P, "planned")]),
          B("No", "لا", [
            Q("Many users beyond our 10 people?", "مستخدمون كثيرون فوق فريقنا العشرة؟", [
              B("Yes", "نعم", [S("end", "Measure real use first, then price a rented GPU or serverless GPU", "قِس الاستعمال الفعلي أولاً ثم سعّر بطاقة مستأجرة أو بلا خادم", P, "planned")]),
              B("No", "لا", [
                Q("Steady all day, or in bursts?", "استعمال ثابت طوال اليوم، أم على دفعات؟", [
                  B("Bursts", "دفعات", [S("end", "Hosted API per token through a kun gateway with a cap (about $2.64 to $6.60 a month at our guessed mix)", "واجهة مستضافة بالرمز عبر بوابة kun بسقف (نحو 2.64 إلى 6.60 دولار شهرياً بمزيجنا المخمَّن)", P, "planned")]),
                  B("Steady", "ثابت", [S("end", "Still the hosted API unless volume nears 3.9 billion tokens a month, the break-even below", "الواجهة المستضافة أيضاً ما لم يقترب الحجم من 3.9 مليار رمز شهرياً، وهو التعادل أدناه", P, "planned")]),
                ]),
              ]),
            ]),
          ]),
        ]),
      ],
    },
    {
      head: T("The options", "الخيارات"),
      lines: [T("Pick one to see its prices. Qwen4-35B-A3B is Apache-2.0, so any host may serve it.", "اختر خياراً لترى أسعاره. Qwen4-35B-A3B بترخيص Apache-2.0، فيحق لأي مضيف تقديمه.")],
      picker: [
        {
          id: "api",
          title: T("Hosted model APIs", "واجهات النماذج المستضافة"),
          lead: T("You pay per million tokens (M), input and output separately. No machine to manage.", "تدفع عن كل مليون رمز (M)، للدخل والخرج على حدة. ولا جهاز تديره."),
          blocks: [
            {
              head: T("Qwen4-35B-A3B on OpenRouter, per M tokens in / out", "Qwen4-35B-A3B على OpenRouter، لكل M رمز دخلاً / خرجاً"),
              items: [
                T("Darkbloom int4 $0.024 / $0.144 (cheapest; context 1,048,576). Chutes fp4 $0.029 / $0.175.", "Darkbloom int4 بـ0.024 / 0.144 (الأرخص؛ والسياق 1,048,576). وChutes fp4 بـ0.029 / 0.175."),
                T("PrimeIntellect: flex fp8 $0.03 / $0.18; standard fp8 $0.06 / $0.36; fast $0.12 / $0.72.", "PrimeIntellect: المرن fp8 بـ0.03 / 0.18؛ والعادي fp8 بـ0.06 / 0.36؛ والسريع بـ0.12 / 0.72."),
                T("Venice fp8 $0.04 / $0.30 (context 500,000). Io Net fp8 $0.048 / $0.288 (context 262,144).", "Venice fp8 بـ0.04 / 0.30 (السياق 500,000). وIo Net fp8 بـ0.048 / 0.288 (السياق 262,144)."),
                T("Makora fp4 $0.06 / $0.35; DeepInfra fp4 $0.06 / $0.36; Modal, Featherless, Morph, AkashML each $0.06 / $0.36.", "Makora fp4 بـ0.06 / 0.35؛ وDeepInfra fp4 بـ0.06 / 0.36؛ وModal وFeatherless وMorph وAkashML كل منها 0.06 / 0.36."),
                T("Alibaba, through OpenRouter, $0.06 / $0.36 (context 1,000,000). Alibaba Model Studio direct: no price on its docs page, not checked.", "Alibaba عبر OpenRouter بـ0.06 / 0.36 (السياق 1,000,000). وAlibaba Model Studio مباشرة: لا سعر في صفحة وثائقه، لم نتحقق."),
              ],
            },
            {
              head: T("Cloudflare Workers AI", "خدمة Cloudflare Workers AI"),
              items: [
                T("Workers AI does NOT offer Qwen4. Per M tokens in / out it offers qwen3.8-27b $0.45 / $3.20 and qwen3-30b-a3b-fp8 $0.051 / $0.335.", "Workers AI لا يقدّم Qwen4. ولكل M رمز دخلاً / خرجاً يقدّم qwen3.8-27b بـ0.45 / 3.20 وqwen3-30b-a3b-fp8 بـ0.051 / 0.335."),
                T("Also gpt-oss-120b $0.35 / $0.75, gpt-oss-20b $0.20 / $0.30 and glm-4.7-flash $0.06 / $0.40.", "ويقدّم أيضاً gpt-oss-120b بـ0.35 / 0.75 وgpt-oss-20b بـ0.20 / 0.30 وglm-4.7-flash بـ0.06 / 0.40."),
                T("It is billed at $0.011 per 1,000 neurons, with 10,000 free a day.", "ويُحاسب بـ0.011 دولار لكل 1,000 نيورون مع 10,000 مجانية يومياً."),
                T("A warning: about $25 was spent on it between 24 Nov and 8 Dec 2026 and nobody expected it (pool.mdx). Cap anything metered.", "تحذير: أُنفق نحو 25 دولاراً عليه بين 24 نوفمبر و8 ديسمبر 2026 ولم يتوقعه أحد (pool.mdx). ضع سقفاً لكل ما يُحاسب بالاستهلاك."),
              ],
            },
          ],
        },
        {
          id: "serverless",
          title: T("Serverless GPUs", "بطاقات بلا خادم"),
          lead: T("You bring the model; the GPU runs only while a request runs and you pay per second.", "تجلب أنت النموذج؛ وتعمل البطاقة أثناء الطلب فقط وتدفع بالثانية."),
          blocks: [
            {
              head: T("Modal", "خدمة Modal"),
              items: [
                T("Per second: L40S 48 GB $0.000553, A100 80 GB $0.000747, RTX PRO 6000 96 GB $0.000942, H100 $0.001192.", "بالثانية: L40S بذاكرة 48 GB بـ0.000553، وA100 80 GB بـ0.000747، وRTX PRO 6000 96 GB بـ0.000942، وH100 بـ0.001192."),
                T("Per hour (calculated, per second x 3,600): L40S about $1.99, A100 80 GB about $2.69, RTX PRO 6000 about $3.39, H100 about $4.29.", "بالساعة (محسوب، بالثانية x 3,600): L40S نحو 1.99، وA100 80 GB نحو 2.69، وRTX PRO 6000 نحو 3.39، وH100 نحو 4.29."),
                T("Plans: Starter $0 a month with $30 a month of credits; Team $250 a month with $100 of credits.", "الخطط: Starter بلا رسوم مع رصيد 30 دولاراً شهرياً؛ وTeam بـ250 دولاراً شهرياً مع رصيد 100."),
                T("$30 buys about 15 hours of an L40S (calculated: 30 / 1.99).", "30 دولاراً تشتري نحو 15 ساعة من L40S (محسوب: 30 / 1.99)."),
              ],
            },
            {
              head: T("RunPod serverless", "RunPod بلا خادم"),
              items: [
                T("Flex, per hour equivalent: RTX 4090 24 GB $1.34; A6000 or A40 48 GB $1.22; L40 or L40S 48 GB $1.89.", "مرن، مكافئ الساعة: RTX 4090 24 GB بـ1.34؛ وA6000 أو A40 بذاكرة 48 GB بـ1.22؛ وL40 أو L40S بذاكرة 48 GB بـ1.89."),
                T("A100 80 GB $2.99; H100 $5.89; RTX 6000 Pro 96 GB $3.69.", "A100 80 GB بـ2.99؛ وH100 بـ5.89؛ وRTX 6000 Pro 96 GB بـ3.69."),
                T("Cold starts and model-load time per request: not checked.", "البدء البارد وزمن تحميل النموذج لكل طلب: لم نتحقق."),
              ],
            },
          ],
        },
        {
          id: "rent",
          title: T("Hourly rented GPUs", "بطاقات مستأجرة بالساعة"),
          lead: T("You rent a GPU or a server and run the model on it yourself, billed whether anyone asks or not.", "تستأجر بطاقة أو خادماً وتشغّل النموذج عليه بنفسك، ويُحاسب سواء سأل أحد أم لا."),
          blocks: [
            {
              head: T("RunPod Secure Cloud, per hour", "RunPod Secure Cloud، بالساعة"),
              items: [
                T("RTX 4090 24 GB $0.89; A40 48 GB $0.59; RTX A6000 48 GB $0.69; L40S 48 GB $1.09.", "RTX 4090 24 GB بـ0.89؛ وA40 48 GB بـ0.59؛ وRTX A6000 48 GB بـ0.69؛ وL40S 48 GB بـ1.09."),
                T("A100 PCIe 80 GB $2.09; H100 PCIe $2.89; H100 SXM $4.39; RTX PRO 6000 96 GB $2.69.", "A100 PCIe 80 GB بـ2.09؛ وH100 PCIe بـ2.89؛ وH100 SXM بـ4.39؛ وRTX PRO 6000 96 GB بـ2.69."),
                T("Community Cloud prices: not checked.", "أسعار Community Cloud: لم نتحقق."),
              ],
            },
            {
              head: T("Lambda, Hetzner, Vast.ai", "Lambda وHetzner وVast.ai"),
              items: [
                T("Lambda per GPU hour: A10 24 GB $1.29; A6000 48 GB $1.09; A100 40 GB $1.99; GH200 96 GB $2.59; H100 PCIe $3.79.", "Lambda لكل ساعة بطاقة: A10 24 GB بـ1.29؛ وA6000 48 GB بـ1.09؛ وA100 40 GB بـ1.99؛ وGH200 96 GB بـ2.59؛ وH100 PCIe بـ3.79."),
                T("Hetzner dedicated GEX45: RTX PRO 4000 Blackwell SFF 24 GB, EUR 214 a month excluding VAT, setup EUR 209.", "Hetzner مخصّص GEX45: RTX PRO 4000 Blackwell SFF بذاكرة 24 GB، بـ214 يورو شهرياً دون الضريبة، ورسوم إعداد 209 يورو."),
                T("Its 24 GB is too small for the 4-bit file.", "وذاكرته 24 GB أصغر من ملف الأربع بتات."),
                T("Vast.ai: live per-GPU prices were not on the page we read, so not checked.", "Vast.ai: لم تكن الأسعار الحية للبطاقات في الصفحة التي قرأناها، فلم نتحقق."),
              ],
            },
          ],
        },
        {
          id: "credits",
          title: T("Credit programs", "برامج الرصيد المجاني"),
          lead: T("Free cloud credit for startups. Each has conditions; none is promised to us.", "رصيد سحابي مجاني للشركات الناشئة. ولكل برنامج شروط، ولا شيء مضمون لنا."),
          blocks: [
            {
              head: T("Cloudflare for Startups", "برنامج Cloudflare for Startups"),
              items: [
                T("Tier 3 $10,000 (raised under $1M, bootstrapped); Tier 2 $100,000; Tier 1 $350,000 (both through a partner).", "الفئة 3 بـ10,000 دولار (جمعت أقل من مليون، ذاتية التمويل)؛ والفئة 2 بـ100,000؛ والفئة 1 بـ350,000 (كلتاهما عبر شريك)."),
                T("Valid one year or until used.", "صالحة سنة أو حتى النفاد."),
                T("From 1 December, credits no longer cover Workers AI for new startups, and AI Gateway is not covered.", "ومنذ 1 ديسمبر لا يغطي الرصيد Workers AI للشركات الجديدة، ولا يغطي AI Gateway."),
              ],
            },
            {
              head: T("AWS, NVIDIA, Google, Alibaba", "AWS وNVIDIA وGoogle وAlibaba"),
              items: [
                T("AWS Activate: Founders up to $5,000 (self-funded); Portfolio up to $200,000 (backed, before Series B). Duration not stated.", "AWS Activate: Founders حتى 5,000 دولار (ذاتية التمويل)؛ وPortfolio حتى 200,000 (مدعومة، قبل Series B). المدة غير مذكورة."),
                T("NVIDIA Inception: free, no equity. Cloud credits come “from NVIDIA and partners”, no amount stated. Consultancies are excluded.", "NVIDIA Inception: مجاني دون حصص. والرصيد السحابي يأتي «من NVIDIA وشركائها» دون مبلغ معلن. ويُستثنى مقدمو الاستشارات."),
                T("Google for Startups Cloud and Alibaba: not checked.", "Google for Startups Cloud وAlibaba: لم نتحقق."),
                T("To check: read cloud.google.com/startup and Alibaba Cloud's startup page for the amount, eligibility and whether credits cover AI models.", "للتحقق: اقرأ cloud.google.com/startup وصفحة الشركات الناشئة في Alibaba Cloud لمعرفة المبلغ والأهلية وهل يغطي الرصيد نماذج الذكاء الاصطناعي."),
                T("Eligibility rules (incorporation, funding, a live site) need a person to read them against our company: not checked.", "شروط الأهلية (التأسيس والتمويل وموقع يعمل) يلزم أن يقرأها شخص على شركتنا: لم نتحقق."),
              ],
            },
          ],
        },
      ],
    },
    {
      head: T("Which GPU holds the model", "أي بطاقة تحمل النموذج"),
      lines: [T("By file size alone: Q4_K_M is 35.2 GB, Q8_0 is 60 GB, BF16 is 113 GB. Memory for context is not checked, so a thin margin is tight.", "بحجم الملف وحده: Q4_K_M حجمه 35.2 GB وQ8_0 حجمه 60 GB وBF16 حجمه 113 GB. وذاكرة السياق لم نتحقق منها، فالهامش الضيق ضيق.")],
      items: [
        T("24 GB (RTX 4090, A10, GEX45): Q4_K_M does not fit. Only IQ1_S (21.3 GB) fits.", "24 GB (RTX 4090 وA10 وGEX45): لا يتسع Q4_K_M. ولا يتسع إلا IQ1_S (21.3 GB)."),
        T("48 GB (A40, A6000, L40S): Q4_K_M fits with 12.8 GB left (tight); Q5_K_M (42.4 GB) leaves 5.6 GB; Q8_0 does not fit.", "48 GB (A40 وA6000 وL40S): يتسع Q4_K_M ويبقى 12.8 GB (ضيق)؛ وQ5_K_M (42.4 GB) يترك 5.6 GB؛ ولا يتسع Q8_0."),
        T("80 GB (A100, H100): Q8_0 fits with 20 GB left; BF16 does not.", "80 GB (A100 وH100): يتسع Q8_0 ويبقى 20 GB؛ ولا يتسع BF16."),
        T("96 GB (RTX PRO 6000, GH200): Q8_K_XL (62.3 GB) fits with room; BF16 (113 GB) needs two cards.", "96 GB (RTX PRO 6000 وGH200): يتسع Q8_K_XL (62.3 GB) بمجال؛ ويحتاج BF16 (113 GB) إلى بطاقتين."),
      ],
    },
    {
      head: T("Monthly cost (calculated)", "التكلفة الشهرية (محسوبة)"),
      lines: [T("Change an input and redo the formula. All figures are calculated from the prices above, not quotes.", "غيّر مدخلاً وأعد الحساب. كل الأرقام محسوبة من الأسعار أعلاه وليست عروضاً.")],
      items: [
        T("A 48 GB GPU all month. Formula: hourly price x 730 hours.", "بطاقة 48 GB طوال الشهر. المعادلة: سعر الساعة x 730 ساعة."),
        T("RunPod A40 $0.59 x 730 = $430.70; A6000 $0.69 x 730 = $503.70; L40S $1.09 x 730 = $795.70.", "RunPod A40 بـ0.59 x 730 = 430.70 دولار؛ وA6000 بـ0.69 x 730 = 503.70؛ وL40S بـ1.09 x 730 = 795.70."),
        T("The same GPU 8 hours a day on weekdays. Formula: hourly price x 8 x 22 days = x 176 hours (22 days is our input).", "البطاقة نفسها 8 ساعات يومياً في أيام العمل. المعادلة: سعر الساعة x 8 x 22 يوماً = x 176 ساعة (22 يوماً مدخل منا)."),
        T("A40 $0.59 x 176 = $103.84; A6000 $0.69 x 176 = $121.44; L40S $1.09 x 176 = $191.84. This assumes start and stop by schedule, which we have not built.", "A40 بـ0.59 x 176 = 103.84 دولار؛ وA6000 بـ0.69 x 176 = 121.44؛ وL40S بـ1.09 x 176 = 191.84. وهذا يفترض تشغيلاً وإيقافاً بجدول لم نبنه."),
      ],
    },
    {
      head: T("Monthly cost, part 2: the API", "التكلفة الشهرية، الجزء 2: الواجهة"),
      items: [
        T("The mix: 50M input and 10M output tokens a month. It is our input, a guess, not our measured use.", "المزيج: 50M رمز دخلاً و10M خرجاً شهرياً. هو مدخل منا وتخمين لا استعمالنا المقيس."),
        T("Formula: input M x input price + output M x output price.", "المعادلة: M الدخل x سعر الدخل + M الخرج x سعر الخرج."),
        T("Cheapest (Darkbloom): 50 x 0.024 + 10 x 0.144 = $2.64. Alibaba or DeepInfra: 50 x 0.06 + 10 x 0.36 = $6.60.", "الأرخص (Darkbloom): 50 x 0.024 + 10 x 0.144 = 2.64 دولار. وAlibaba أو DeepInfra: 50 x 0.06 + 10 x 0.36 = 6.60."),
        T("Workers AI qwen3-30b-a3b: 50 x 0.051 + 10 x 0.335 = $5.90.", "Workers AI qwen3-30b-a3b: 50 x 0.051 + 10 x 0.335 = 5.90 دولار."),
        T("Break-even, the A40 all month against the Alibaba price: $430.70 / $6.60 = 65.3 mixes of 60M tokens, about 3.9 billion tokens a month.", "التعادل، A40 طوال الشهر مقابل سعر Alibaba: 430.70 / 6.60 = 65.3 مزيجاً من 60M رمز، أي نحو 3.9 مليار رمز شهرياً."),
        T("Against the cheapest price the figure is about 9.8 billion. Below that, the API is cheaper.", "ومع أرخص سعر يكون الرقم نحو 9.8 مليار. وتحت ذلك تكون الواجهة أرخص."),
      ],
    },
    {
      head: T("Privacy of each", "خصوصية كل خيار"),
      items: [
        T("OpenRouter does not log prompts unless the account opts in to prompt logging (openrouter.ai/docs, read 2026-12-15).", "لا تسجّل OpenRouter الطلبات ما لم يفعّل الحساب تسجيلها (openrouter.ai/docs، قُرئت 2026-12-15)."),
        T("The company running the model behind it has its own terms: not checked per provider.", "وللشركة التي تشغّل النموذج خلفها شروطها: لم نتحقق لكل مزوّد."),
        T("Free tiers may log prompts (pool.mdx). Do not use them for anything private.", "قد تسجّل الطبقات المجانية الطلبات (pool.mdx). فلا تستعملها لأي شيء خاص."),
        T("Hosted means the prompt leaves our machines. It is not for client data.", "الاستضافة تعني أن الطلب يغادر أجهزتنا. فهي ليست لبيانات العملاء."),
        T("Machine already keeps private departments (Tech, Business, Sales, Support) and chats with client data on the person's own Claude.", "وMachine تُبقي الأقسام الخاصة (التقنية والأعمال والمبيعات والدعم) والمحادثات ببيانات العملاء على Claude الخاص بالشخص أصلاً."),
        T("A GPU rented by the hour runs our software, but the host owns the hardware. What each host promises about disks and memory: not checked.", "البطاقة المستأجرة بالساعة تشغّل برمجياتنا لكن المضيف يملك العتاد. وما يعد به كل مضيف عن الأقراص والذاكرة: لم نتحقق."),
      ],
    },
    {
      head: T("Our advice", "نصيحتنا"),
      items: [
        T("Start with a hosted API through a kun gateway, with a monthly cap, for non-private work only.", "ابدأ بواجهة مستضافة عبر بوابة kun بسقف شهري، للعمل غير الخاص فقط."),
        T("Rent a GPU only when volume or privacy requires it. The $10 a month cap is a proposal until the owner decides.", "واستأجر بطاقة فقط حين يوجب ذلك الحجم أو الخصوصية. وسقف 10 دولارات شهرياً اقتراح إلى أن يقرر المالك."),
        T("Reason one: at the mix above the API costs about $2.64 to $6.60 a month; the cheapest rented 48 GB GPU costs $103.84 even on weekdays only.", "السبب الأول: بالمزيج أعلاه تكلّف الواجهة نحو 2.64 إلى 6.60 دولار شهرياً؛ وأرخص بطاقة 48 GB مستأجرة 103.84 حتى في أيام العمل فقط."),
        T("Reason two: the owner chose hosted now, own servers later.", "السبب الثاني: اختار المالك الاستضافة الآن والخوادم الخاصة لاحقاً."),
        T("Put the cap in the gateway, not in a promise: Workers AI already cost $25 nobody expected.", "ضع السقف في البوابة لا في وعد: فقد كلّف Workers AI 25 دولاراً لم يتوقعها أحد."),
        T("What would change it: volume near the break-even above; a rule that work must not leave our machines; or credits that cover a GPU.", "ما يغيّرها: حجم قريب من التعادل أعلاه؛ أو قاعدة تمنع خروج العمل من أجهزتنا؛ أو رصيد يغطي بطاقة."),
      ],
    },
    {
      head: T("Open questions", "أسئلة مفتوحة"),
      items: [
        T("Who pays, and from which account? Any paid spend other than Claude needs an explicit owner decision.", "من يدفع ومن أي حساب؟ أي إنفاق مدفوع غير Claude يحتاج قراراً صريحاً من المالك."),
        T("What monthly cap: $10 is only proposed.", "ما السقف الشهري: 10 دولارات مجرد اقتراح."),
        T("Do we apply for credits (Cloudflare, AWS Activate, NVIDIA Inception), and who reads the eligibility rules?", "هل نتقدم للحصول على رصيد (Cloudflare وAWS Activate وNVIDIA Inception)، ومن يقرأ شروط الأهلية؟"),
        T("What is our real monthly token use? The 50M and 10M mix is a guess.", "ما استهلاكنا الشهري الحقيقي من الرموز؟ مزيج 50M و10M تخمين."),
      ],
    },
    {
      head: T("Where it stands", "أين وصلنا"),
      track: [
        R("Prices checked on 2026-12-15 (OpenRouter, RunPod, Modal, Lambda)", "الأسعار فُحصت في 2026-12-15 (OpenRouter وRunPod وModal وLambda)", P, "works"),
        R("A kun gateway to a hosted model, with a cap", "بوابة kun إلى نموذج مستضاف بسقف", P, "planned"),
        R("Machines that lend idle time for heavy jobs, a different thing from a hosted model", "أجهزة تعير وقتها الفارغ للمهام الثقيلة، وهي غير النموذج المستضاف", "pool/mod.rs plugin", "works"),
        R("Alibaba direct price, Google credits, Vast.ai, Community Cloud, Replicate", "سعر Alibaba المباشر ورصيد Google وVast.ai وCommunity Cloud وReplicate", P, "gap"),
      ],
    },
    {
      head: T("Sources", "المصادر"),
      items: [
        T("OpenRouter endpoints: https://openrouter.ai/api/v1/models/qwen/qwen4-35b-a3b/endpoints (2026-12-15)", "نقاط OpenRouter: https://openrouter.ai/api/v1/models/qwen/qwen4-35b-a3b/endpoints (2026-12-15)"),
        T("Cloudflare Workers AI pricing: https://developers.cloudflare.com/workers-ai/platform/pricing/ (2026-12-15)", "أسعار Cloudflare Workers AI: https://developers.cloudflare.com/workers-ai/platform/pricing/ (2026-12-15)"),
        T("RunPod: https://www.runpod.io/pricing ; Modal: https://modal.com/pricing ; Lambda: https://lambda.com/pricing (2026-12-15)", "أسعار RunPod: https://www.runpod.io/pricing ؛ وModal: https://modal.com/pricing ؛ وLambda: https://lambda.com/pricing (2026-12-15)"),
        T("Hetzner GEX44: https://www.hetzner.com/dedicated-rootserver/gex44/ (2026-12-15)", "خادم Hetzner GEX44: https://www.hetzner.com/dedicated-rootserver/gex44/ (2026-12-15)"),
        T("Credits: https://www.cloudflare.com/forstartups/ , https://aws.amazon.com/startups/credits , https://www.nvidia.com/en-us/startups/ (2026-12-15)", "الرصيد: https://www.cloudflare.com/forstartups/ و https://aws.amazon.com/startups/credits و https://www.nvidia.com/en-us/startups/ (2026-12-15)"),
        T("Model files: https://huggingface.co/unsloth/Qwen4-35B-A3B-GGUF ; OpenRouter logging: https://openrouter.ai/docs (2026-12-15)", "ملفات النموذج: https://huggingface.co/unsloth/Qwen4-35B-A3B-GGUF ؛ وتسجيل OpenRouter: https://openrouter.ai/docs (2026-12-15)"),
        T("Pool notes and the $25 Workers AI spend: kun/content/docs/machine/pool.mdx", "ملاحظات المجمّع وإنفاق 25 دولاراً على Workers AI: kun/content/docs/machine/pool.mdx"),
      ],
    },
    { discuss: true },
  ],
}
