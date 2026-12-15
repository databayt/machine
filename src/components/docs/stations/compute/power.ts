// docs/stations/compute/power — what computing power means for a model: memory, speed, size, files (databayt/machine#235).
// Numbers are from the model pages checked 2026-12-15 (see Sources); speeds are estimates until measured.
import type { Block, Page } from "../../config.ts"
import { B, Q, R, S, T } from "../helpers.ts"

const NOT_COUNTED = T("Only the file size against the memory is compared. The context (the KV cache) and the system need more and are not counted; they must be measured.", "تُقارن هنا حجم الملف بالذاكرة فقط. والسياق (ذاكرة KV) والنظام يحتاجان أكثر ولم يُحسبا؛ ويجب قياسهما.")

const fit = (ok: boolean, size: string, mem: string, en: string, ar: string) => T(`${mem}: ${ok ? "file fits" : "does not fit"} (${size}). ${en}`, `${mem}: ${ok ? "الملف يتسع" : "لا يتسع"} (${size}). ${ar}`)

const model = (id: string, name: string, ar: string, lead: [string, string], facts: [string, string][], extra: Block[] = []) => ({
  id,
  title: T(name, `${name}، ${ar}`),
  lead: T(...lead),
  blocks: [{ head: T("Facts", "حقائق"), items: facts.map((x) => T(...x)) }, ...extra],
})

export const POWER: Page = {
  id: "compute-power",
  parent: "compute",
  title: T("Power", "القدرة"),
  heading: T("What computing power means for a model", "ماذا تعني قوة الحوسبة للنموذج"),
  lead: T(
    "What a model asks of a machine, in plain words: memory to hold it, speed to answer, and why a long prompt is the hard part.",
    "ما يطلبه النموذج من الجهاز بكلمات بسيطة: ذاكرة تحمله، وسرعة تجيب بها، ولماذا يكون الطلب الطويل هو الجزء الصعب.",
  ),
  blocks: [
    {
      head: T("Does it fit?", "هل يتسع؟"),
      flow: [
        S("start", "You have a model file and a machine", "عندك ملف نموذج وجهاز"),
        Q("Is the file smaller than the machine's memory?", "هل الملف أصغر من ذاكرة الجهاز؟", [
          B("no", "لا", [S("fail", "It does not fit: pick a smaller file or a bigger machine", "لا يتسع: اختر ملفاً أصغر أو جهازاً أكبر")]),
          B("yes", "نعم", [
            Q("Is there room left for the context and the system?", "هل بقي مكان للسياق والنظام؟", [
              B("no", "لا", [S("fail", "It loads but cannot work with a long prompt", "يُحمَّل لكنه لا يعمل مع طلب طويل")]),
              B("yes, measured", "نعم، بعد القياس", [S("end", "It fits: now measure the speed", "يتسع: قِس السرعة الآن")]),
            ]),
          ]),
        ]),
      ],
    },
    {
      head: T("Memory", "الذاكرة"),
      items: [
        T("A model must fit. Its file is loaded whole into memory: RAM, unified memory or a GPU's own memory.", "يجب أن يتسع النموذج. يُحمَّل ملفه كاملاً في الذاكرة: رام أو ذاكرة موحّدة أو ذاكرة البطاقة."),
        T("If the file is bigger than the memory, it does not run, or it runs very slowly from disk.", "فإن زاد الملف عن الذاكرة فلا يعمل، أو يعمل ببطء شديد من القرص."),
      ],
    },
    {
      head: T("Speed", "السرعة"),
      items: [
        T("Memory bandwidth is how fast the machine reads its memory. Each word written reads the active part of the model once.", "عرض نطاق الذاكرة هو سرعة قراءة الجهاز لذاكرته. وكل كلمة تُكتب تقرأ الجزء النشط من النموذج مرة."),
        T("So bandwidth sets how fast it writes. Mac Studio M5 Max: 460 GB/s, or 614 GB/s with the 40-core GPU. M5 Ultra: 1.2 TB/s.", "فيحدد العرض سرعة الكتابة. في Mac Studio ‏M5 Max: ‏460 GB/s، أو 614 GB/s مع معالج رسومي 40 نواة. وفي M5 Ultra: ‏1.2 TB/s."),
        T("Active parameters: a mixture-of-experts model holds many parameters but uses only a few for each word.", "المعاملات النشطة: النموذج المكوَّن من خبراء يحمل معاملات كثيرة لكنه يستعمل قليلاً منها لكل كلمة."),
        T("Qwen4-35B-A3B has 35B parameters and 3B active: it writes fast like a 3B model, but all 35B must stay in memory.", "لدى Qwen4-35B-A3B ‏35B معاملاً منها 3B نشطة: يكتب بسرعة نموذج 3B، لكن 35B كلها يجب أن تبقى في الذاكرة."),
      ],
    },
    {
      head: T("Size and quantization", "الحجم والتكميم"),
      items: [
        T("Quantization stores each parameter in fewer bits to shrink the file. 4-bit is about a quarter of the 16-bit size.", "التكميم يخزّن كل معامل بعدد أقل من البتات لتصغير الملف. ودقة 4 بت نحو ربع حجم 16 بت."),
        T("It costs some quality. How much it costs on our work is not measured.", "وهو يكلّف شيئاً من الجودة. ولم نقِس مقدار ذلك في أعمالنا."),
      ],
    },
    {
      head: T("Reading the prompt, writing the answer", "قراءة الطلب وكتابة الجواب"),
      items: [
        T("The machine reads the whole prompt first, then writes. A coding agent sends a long prompt (files, history) every turn.", "يقرأ الجهاز الطلب كله أولاً ثم يكتب. ووكيل البرمجة يرسل طلباً طويلاً (ملفات وسجل) في كل دور."),
        T("So reading is the hard part: it needs compute, not only bandwidth. Any speed here is an estimate to measure; none is checked.", "فالقراءة هي الجزء الصعب: تحتاج حسابات لا عرض نطاق فقط. وأي سرعة هنا تقدير يجب قياسه؛ ولم نفحص أي رقم."),
      ],
    },
    {
      head: T("The context overhead", "كلفة السياق"),
      items: [
        T("Besides the file, a running model keeps a memory of the conversation (the KV cache) that grows with the context, plus runtime overhead.", "إلى جانب الملف، يحتفظ النموذج أثناء العمل بذاكرة للمحادثة (ذاكرة KV) تكبر مع السياق، إضافة إلى كلفة التشغيل."),
        T("The model pages do not give these figures and we have not checked them. Measure with a real long prompt before trusting any fit.", "ولا تذكر صفحات النماذج هذه الأرقام ولم نفحصها. قِس بطلب طويل حقيقي قبل أن تثق بأي ملاءمة."),
      ],
    },
    {
      head: T("The four models", "النماذج الأربعة"),
      picker: [
        model("qwen4", "Qwen4-35B-A3B", "نموذج 35B", ["The model the owner asked for. Apache-2.0.", "النموذج الذي طلبه المالك. ترخيصه Apache-2.0."], [
          ["Parameters: 35B with 3B active, plus about 20B in an n-gram embedding table and 2B in an MTP module. Safetensors shows 57B.", "المعاملات: 35B منها 3B نشطة، إضافة إلى نحو 20B في جدول تضمين n-gram و2B في وحدة MTP. وتُظهر Safetensors ‏57B."],
          ["License Apache-2.0. Context 1,048,576 tokens natively (huggingface.co/Qwen/Qwen4-35B-A3B, checked 2026-12-15).", "الترخيص Apache-2.0. السياق 1,048,576 رمزاً أصلاً (huggingface.co/Qwen/Qwen4-35B-A3B، فُحص 2026-12-15)."],
          ["1-bit: 21.3 to 22.3 GB. 2-bit: 23.4 to 27.7 GB. 3-bit: 28.7 to 30.9 GB (unsloth GGUF, checked 2026-12-15).", "1 بت: من 21.3 إلى 22.3 GB. 2 بت: من 23.4 إلى 27.7 GB. 3 بت: من 28.7 إلى 30.9 GB (unsloth GGUF، فُحص 2026-12-15)."],
          ["4-bit: IQ4_XS 32 GB, Q4_K_S 34.2, Q4_K_M 35.2, Q4_K_XL 36.2. 5-bit: 41.3 to 43.2 GB.", "4 بت: ‏IQ4_XS ‏32 GB، وQ4_K_S ‏34.2، وQ4_K_M ‏35.2، وQ4_K_XL ‏36.2. و5 بت: من 41.3 إلى 43.2 GB."],
          ["6-bit: 50.9 to 52.2 GB. 8-bit: 60 to 62.3 GB. 16-bit (BF16): 113 GB. Separate MTP files add 0.24 GB (Q4_K_M) up to 3.76 GB (BF16).", "6 بت: من 50.9 إلى 52.2 GB. و8 بت: من 60 إلى 62.3 GB. و16 بت (BF16): ‏113 GB. وملفات MTP المنفصلة تضيف من 0.24 GB (Q4_K_M) إلى 3.76 GB (BF16)."],
        ]),
        model("gpt20", "gpt-oss-20b", "النموذج الصغير", ["The small one. Apache-2.0.", "الصغير. ترخيصه Apache-2.0."], [
          ["21B total, 3.6B active. Apache-2.0.", "21B إجمالاً منها 3.6B نشطة. ترخيصه Apache-2.0."],
          ["GGUF files: Q4_K_M 11.6 GB, Q8_0 12.1 GB, F16 13.8 GB (unsloth, checked 2026-12-15).", "ملفات GGUF: ‏Q4_K_M ‏11.6 GB، وQ8_0 ‏12.1 GB، وF16 ‏13.8 GB (unsloth، فُحص 2026-12-15)."],
        ]),
        model("gpt120", "gpt-oss-120b", "النموذج الكبير", ["The big one. Apache-2.0; every file is near 63 GB.", "الكبير. ترخيصه Apache-2.0، وكل ملفاته قرابة 63 GB."], [
          ["117B total, 5.1B active. Apache-2.0.", "117B إجمالاً منها 5.1B نشطة. ترخيصه Apache-2.0."],
          ["GGUF files: Q4_K_M 62.8 GB, Q8_0 63.4 GB, F16 65.4 GB (unsloth, checked 2026-12-15). Quantizing saves almost nothing.", "ملفات GGUF: ‏Q4_K_M ‏62.8 GB، وQ8_0 ‏63.4 GB، وF16 ‏65.4 GB (unsloth، فُحص 2026-12-15). والتكميم لا يوفر شيئاً يُذكر."],
        ]),
        model("coder", "Qwen3-Coder-30B-A3B-Instruct", "نموذج برمجة", ["A coding model, one generation older. Apache-2.0.", "نموذج برمجة من جيل أقدم. ترخيصه Apache-2.0."], [
          ["30.5B total, 3.3B active. Apache-2.0. Context 262,144 tokens (1M with YaRN).", "30.5B إجمالاً منها 3.3B نشطة. ترخيصه Apache-2.0. السياق 262,144 رمزاً (مليون مع YaRN)."],
          ["GGUF files: Q4_K_M 18.6 GB, Q8_0 32.5 GB, BF16 61.1 GB (unsloth, checked 2026-12-15).", "ملفات GGUF: ‏Q4_K_M ‏18.6 GB، وQ8_0 ‏32.5 GB، وBF16 ‏61.1 GB (unsloth، فُحص 2026-12-15)."],
        ]),
      ],
    },
    {
      head: T("Does it fit? Four models", "هل يتسع؟ أربعة نماذج"),
      lines: [NOT_COUNTED],
      picker: [
        { id: "fit-qwen4", title: T("Qwen4-35B-A3B, Q4_K_M, 35.2 GB", "Qwen4-35B-A3B بدقة Q4_K_M ‏35.2 GB"), lead: T("Fits only the big machines.", "يتسع في الأجهزة الكبيرة فقط."), blocks: [{ items: [
          fit(false, "35.2 GB", "16 GB laptop", "Even the smallest 1-bit file (21.3 GB) is too big.", "حتى أصغر ملف 1 بت (21.3 GB) كبير عليه."),
          fit(true, "35.2 GB", "36 GB Mac", "Only 0.8 GB is left, so with context and the system it does not work in practice.", "يبقى 0.8 GB فقط، فمع السياق والنظام لا يصلح عملياً."),
          fit(true, "35.2 GB", "64 GB Mac", "About 28.8 GB is left over.", "يبقى نحو 28.8 GB."),
          fit(true, "35.2 GB", "128 GB machine", "About 92.8 GB is left over.", "يبقى نحو 92.8 GB."),
          fit(true, "35.2 GB", "48 GB GPU", "About 12.8 GB is left over.", "يبقى نحو 12.8 GB."),
        ] }] },
        { id: "fit-gpt20", title: T("gpt-oss-20b, Q4_K_M, 11.6 GB", "gpt-oss-20b بدقة Q4_K_M ‏11.6 GB"), lead: T("Fits everywhere, even a 16 GB laptop by file size.", "يتسع في كل مكان، حتى حاسوب 16 GB بحسب حجم الملف."), blocks: [{ items: [
          fit(true, "11.6 GB", "16 GB laptop", "About 4.4 GB is left; tight once the system and context are added.", "يبقى نحو 4.4 GB؛ ضيق حين يُضاف النظام والسياق."),
          fit(true, "11.6 GB", "36 GB Mac", "About 24.4 GB is left over.", "يبقى نحو 24.4 GB."),
          fit(true, "11.6 GB", "64 GB Mac", "About 52.4 GB is left over.", "يبقى نحو 52.4 GB."),
          fit(true, "11.6 GB", "128 GB machine", "About 116.4 GB is left over.", "يبقى نحو 116.4 GB."),
          fit(true, "11.6 GB", "48 GB GPU", "About 36.4 GB is left over.", "يبقى نحو 36.4 GB."),
        ] }] },
        { id: "fit-gpt120", title: T("gpt-oss-120b, Q4_K_M, 62.8 GB", "gpt-oss-120b بدقة Q4_K_M ‏62.8 GB"), lead: T("Only the 128 GB machine holds it with room.", "جهاز 128 GB وحده يحمله بسعة."), blocks: [{ items: [
          fit(false, "62.8 GB", "16 GB laptop", "Far too big.", "أكبر منه بكثير."),
          fit(false, "62.8 GB", "36 GB Mac", "Far too big.", "أكبر منه بكثير."),
          fit(true, "62.8 GB", "64 GB Mac", "Only 1.2 GB is left, so in practice it does not work.", "يبقى 1.2 GB فقط، فعملياً لا يصلح."),
          fit(true, "62.8 GB", "128 GB machine", "About 65.2 GB is left over.", "يبقى نحو 65.2 GB."),
          fit(false, "62.8 GB", "48 GB GPU", "Too big for one such GPU.", "أكبر من بطاقة واحدة كهذه."),
        ] }] },
        { id: "fit-coder", title: T("Qwen3-Coder-30B-A3B, Q4_K_M, 18.6 GB", "Qwen3-Coder-30B-A3B بدقة Q4_K_M ‏18.6 GB"), lead: T("Fits a 36 GB Mac and up, not a 16 GB laptop.", "يتسع في Mac بذاكرة 36 GB فأكثر، لا في حاسوب 16 GB."), blocks: [{ items: [
          fit(false, "18.6 GB", "16 GB laptop", "2.6 GB too big.", "أكبر منه بـ2.6 GB."),
          fit(true, "18.6 GB", "36 GB Mac", "About 17.4 GB is left over.", "يبقى نحو 17.4 GB."),
          fit(true, "18.6 GB", "64 GB Mac", "About 45.4 GB is left over.", "يبقى نحو 45.4 GB."),
          fit(true, "18.6 GB", "128 GB machine", "About 109.4 GB is left over.", "يبقى نحو 109.4 GB."),
          fit(true, "18.6 GB", "48 GB GPU", "About 29.4 GB is left over.", "يبقى نحو 29.4 GB."),
        ] }] },
      ],
    },
    {
      head: T("Our advice", "نصيحتنا"),
      items: [
        T("Judge a machine by memory first, then bandwidth. If the file does not fit with room to spare, nothing else matters.", "احكم على الجهاز بالذاكرة أولاً ثم بعرض النطاق. فإن لم يتسع الملف مع هامش، فلا قيمة لغير ذلك."),
        T("Reason: a mixture-of-experts model is fast to write but costs the full file in memory, so the cheap-looking 3B active figure does not make a small machine enough.", "السبب: النموذج المكوَّن من خبراء سريع الكتابة لكنه يكلّف الملف كاملاً من الذاكرة، فرقم 3B النشطة لا يجعل الجهاز الصغير كافياً."),
        T("What would change it: a measured run on the real machine, with a long coding prompt, showing the context overhead and the read speed.", "ما يغيّرها: تشغيل مقيس على الجهاز الحقيقي بطلب برمجة طويل يبيّن كلفة السياق وسرعة القراءة."),
      ],
    },
    {
      head: T("Open questions", "أسئلة مفتوحة"),
      items: [
        T("How much extra memory does a long coding context need on Qwen4-35B-A3B? Not on the model pages; measure it.", "كم ذاكرة إضافية يحتاجها سياق برمجة طويل على Qwen4-35B-A3B؟ ليس في صفحات النماذج؛ قِسه."),
        T("How fast does each machine read a long prompt, and how much quality does 4-bit lose on our work? Both unmeasured.", "ما سرعة قراءة كل جهاز لطلب طويل، وكم تخسر دقة 4 بت من الجودة في أعمالنا؟ كلاهما غير مقيس."),
        T("Is there a small Qwen4 model? None found in search; the small ones seen are Qwen3.5 (sizes unverified).", "هل يوجد نموذج Qwen4 صغير؟ لم نجد في البحث؛ والصغار الذين ظهروا من Qwen3.5 (أحجامهم لم تُتحقق)."),
      ],
    },
    {
      head: T("Sources", "المصادر"),
      items: [
        T("Qwen4-35B-A3B model card: https://huggingface.co/Qwen/Qwen4-35B-A3B (checked 2026-12-15)", "بطاقة Qwen4-35B-A3B: https://huggingface.co/Qwen/Qwen4-35B-A3B (فُحصت 2026-12-15)"),
        T("Qwen4-35B-A3B GGUF files: https://huggingface.co/unsloth/Qwen4-35B-A3B-GGUF (checked 2026-12-15)", "ملفات GGUF لـQwen4-35B-A3B: https://huggingface.co/unsloth/Qwen4-35B-A3B-GGUF (فُحصت 2026-12-15)"),
        T("gpt-oss-20b GGUF: https://huggingface.co/unsloth/gpt-oss-20b-GGUF (checked 2026-12-15)", "gpt-oss-20b GGUF: https://huggingface.co/unsloth/gpt-oss-20b-GGUF (فُحص 2026-12-15)"),
        T("gpt-oss-120b GGUF: https://huggingface.co/unsloth/gpt-oss-120b-GGUF (checked 2026-12-15)", "gpt-oss-120b GGUF: https://huggingface.co/unsloth/gpt-oss-120b-GGUF (فُحص 2026-12-15)"),
        T("Qwen3-Coder-30B-A3B GGUF: https://huggingface.co/unsloth/Qwen3-Coder-30B-A3B-Instruct-GGUF (checked 2026-12-15)", "Qwen3-Coder-30B-A3B GGUF: https://huggingface.co/unsloth/Qwen3-Coder-30B-A3B-Instruct-GGUF (فُحص 2026-12-15)"),
        T("Mac Studio bandwidth: https://www.apple.com/mac-studio/specs/ (checked 2026-12-15)", "عرض نطاق Mac Studio: https://www.apple.com/mac-studio/specs/ (فُحص 2026-12-15)"),
      ],
    },
    {
      head: T("Where it stands", "أين وصلنا"),
      track: [
        R("Model sizes are read from the model pages; nothing was run", "أحجام النماذج مقروءة من صفحاتها؛ ولم يُشغَّل شيء", "machine#235", "works"),
        R("Context (KV cache) overhead on Qwen4-35B-A3B is not known", "كلفة السياق (ذاكرة KV) على Qwen4-35B-A3B غير معروفة", "machine#235", "gap"),
        R("Read and write speeds of any machine on Qwen4-35B-A3B are not measured", "سرعتا القراءة والكتابة لأي جهاز على Qwen4-35B-A3B غير مقيستين", "machine#235", "gap"),
      ],
    },
    { discuss: true },
  ],
}
