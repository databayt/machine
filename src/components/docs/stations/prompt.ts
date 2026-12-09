// docs/prompt — a station of the orderchain.
import type { Page } from "../config.ts"
import { B, C, S, T } from "./helpers.ts"

export const PROMPT: Page[] = [
  {
    id: "order-prompt",
    parent: "order",
    title: T("Prompt", "الطلب"),
    lead: T(
      "This station turns your words and formula into the text the department lead reads. Every prompt has the same five headings.",
      "تحوّل هذه المحطة كلماتك والصيغة إلى النص الذي يقرؤه قائد القسم. ولكل طلب العناوين الخمسة نفسها.",
    ),
    blocks: [
      {
        head: T("Inside the prompt", "داخل الطلب"),
        cards: [
          C("order-prompt-library", "Library", "Ready-made prompts, one per kind of ask.", "طلبات جاهزة، واحد لكل نوع."),
          C("order-prompt-fill", "PenLine", "How a formula is filled.", "كيف تُملأ الصيغة."),
          C("order-prompt-arabic", "Languages", "Arabic headings and replies.", "عناوين عربية وردود بالعربية."),
        ],
      },
      {
        head: T("From your words to the prompt", "من كلماتك إلى الطلب"),
        flow: [
          S("start", "Your words, the department and the formula arrive", "تصل كلماتك والقسم والصيغة"),
          S("ask", "Did a formula of the department match?", "هل طابقت صيغة من القسم؟", "gate/enhance.rs enhance", undefined, [
            B("yes", "نعم", [S("step", "The formula's own five sections are filled", "تُملأ أقسام الصيغة الخمسة نفسها", "gate/formula.rs parse_formula")]),
            B("no", "لا", [S("step", "The pack's generic skeleton is filled", "يُملأ الهيكل العام للحزمة")]),
          ]),
          S("step", "The prompt ends with the line that asks the lead to restate it as the formula, then execute", "يُختم الطلب بالسطر الذي يطلب من القائد إعادة صياغته كصيغة ثم التنفيذ", "gate/enhance.rs RESTATE"),
          S("end", "One filled prompt goes to the department lead and is kept with the ledger line", "يذهب طلب واحد مملوء إلى قائد القسم ويُحفظ مع سطر السجل"),
        ],
      },
      {
        head: T("In and out", "المدخل والمخرج"),
        items: [
          T("In: your words, the department the gate picked, and the formula that matched.", "المدخل: كلماتك، والقسم الذي اختارته البوابة، والصيغة التي طابقتها."),
          T("Out: one filled prompt for the lead, stored with the ledger line.", "المخرج: طلب واحد مملوء للقائد، يُخزَّن مع سطر السجل."),
        ],
      },
    ],
  },
  {
    id: "order-prompt-library",
    parent: "order-prompt",
    title: T("Library", "مكتبة الصيغ"),
    heading: T("The formula library", "مكتبة الصيغ"),
    lead: T(
      "A formula is a file that holds a department's ready-made prompt for one kind of ask. Their depth is uneven from one department to another.",
      "الصيغة ملف يحمل طلباً جاهزاً لقسم ما لنوع واحد من الطلبات. وعمقها متفاوت من قسم إلى آخر.",
    ),
    blocks: [
      {
        head: T("From a formula file to your prompt", "من ملف الصيغة إلى طلبك"),
        flow: [
          S("start", "A department writes a formula for one kind of ask", "يكتب القسم صيغة لنوع واحد من الطلبات"),
          S("step", "Its header names the id, the labels, the route and the trigger phrases", "تسمّي ترويستها المعرّف والعناوين والمسار وعبارات الإطلاق"),
          S("step", "Five sections follow, with places for the values you fill in", "تتبعها خمسة أقسام فيها أماكن للقيم التي تملؤها"),
          S("ask", "Does the formula keep all five headings?", "هل تحتفظ الصيغة بالعناوين الخمسة؟", undefined, undefined, [
            B("yes", "نعم", [S("step", "Your words match its trigger phrases and it is filled", "تطابق كلماتك عبارات إطلاقها فتُملأ")]),
            B("no", "لا", [S("fail", "A test fails, so it never silently falls back to the generic skeleton", "يفشل اختبار، فلا تعود بصمت إلى الهيكل العام")]),
          ]),
          S("end", "The lead reads the five headings", "يقرأ القائد العناوين الخمسة"),
        ],
      },
      {
        head: T("Inside a formula", "داخل الصيغة"),
        items: [
          T("The header names the formula, its route and its trigger phrases.", "تسمّي الترويسة الصيغة ومسارها وعبارات إطلاقها."),
          T("It lists the details you fill in, with their choices and defaults.", "وتسرد التفاصيل التي تملؤها مع خياراتها وقيمها الافتراضية."),
          T("Five sections follow: Task, Context, References, Constraints and Deliverable.", "وتتبعها خمسة أقسام: Task وContext وReferences وConstraints وDeliverable."),
          T("Tech has formulas for web fixes and builds and for mobile fixes and releases.", "للتقنية صيغ لإصلاح الويب وبنائه ولإصلاح الجوال وإصداره."),
        ],
      },
      {
        head: T("The five-heading shape", "شكل العناوين الخمسة"),
        items: [
          T("A test fails if a formula loses a heading, so it never silently falls back to the generic skeleton.", "يفشل اختبار إن فقدت صيغة عنواناً، فلا تعود بصمت إلى الهيكل العام."),
          T("Each pack has a generic skeleton in English and Arabic, with its own constraints.", "لكل حزمة هيكل عام بالإنجليزية والعربية مع قيودها."),
          T("A formula with no constraints of its own gets the pack's.", "الصيغة التي بلا قيود خاصة تحصل على قيود الحزمة."),
        ],
      },
    ],
  },
  {
    id: "order-prompt-fill",
    parent: "order-prompt",
    title: T("Fill a formula", "كيف تُملأ الصيغة"),
    heading: T("How a formula is filled", "كيف تُملأ الصيغة"),
    lead: T(
      "A formula reaches the lead in one of two ways: you fill it in the box before you send, or the gate fills it when you send.",
      "تصل الصيغة إلى القائد بطريقتين: تملؤها في المربع قبل الإرسال، أو تملؤها البوابة عند الإرسال.",
    ),
    blocks: [
      {
        head: T("What happens to your words", "ماذا يحدث لكلماتك"),
        flow: [
          S("start", "You write your ask in a new chat", "تكتب طلبك في محادثة جديدة"),
          S("ask", "Did your words match a formula in the box?", "هل طابقت كلماتك صيغة في المربع؟", undefined, undefined, [
            B("yes", "نعم", [
              S("step", "The box fills its details from what it knows: the repo, the focus, the latest film, today", "يملأ المربع تفاصيلها مما يعرفه: المستودع والتركيز وآخر فيلم واليوم"),
              S("step", "You read it, change it if you want, and press Enter", "تقرؤها وتعدّلها إن شئت ثم تضغط Enter"),
              S("end", "It starts with a Task heading, so the gate records it and never wraps it again", "تبدأ بعنوان Task، فتسجّلها البوابة ولا تغلّفها ثانية"),
            ]),
            B("no", "لا", [
              S("ask", "Is the text loose: under 3 words, or no department?", "هل النص فضفاض: أقل من 3 كلمات أو بلا قسم؟", "gate/formula.rs is_loose", undefined, [
                B("yes", "نعم", [S("step", "A brief is written first, by Haiku or by refine, and goes on as the prompt", "يُكتب موجز أولاً، بـ Haiku أو بالتنقيح، ويمضي كطلب", "chat/actions.ts refine")]),
                B("no", "لا", [
                  S("ask", "Did a formula of the department match?", "هل طابقت صيغة من القسم؟", "gate/enhance.rs enhance", undefined, [
                    B("yes", "نعم", [S("step", "Fill the formula's own five sections", "املأ أقسام الصيغة الخمسة نفسها", "gate/formula.rs parse_formula")]),
                    B("no", "لا", [S("step", "Fill the pack's generic skeleton", "املأ الهيكل العام للحزمة")]),
                  ]),
                ]),
              ]),
            ]),
          ]),
          S("step", "End the prompt with the line that asks the lead to restate it as the formula, then execute", "اختم الطلب بالسطر الذي يطلب من القائد إعادة صياغته كصيغة ثم التنفيذ", "gate/enhance.rs RESTATE"),
          S("end", "The prompt goes to the department lead", "يذهب الطلب إلى قائد القسم"),
        ],
      },
      {
        head: T("If the text is loose", "إذا كان النص فضفاضاً"),
        items: [
          T("With the first layer on, Haiku writes the brief: a task, details and what is missing. Your words stay at the end.", "حين تكون الطبقة الأولى مفعّلة يكتب Haiku الموجز: مهمة وتفاصيل وما ينقص. وتبقى كلماتك في آخره."),
          T("Otherwise refine runs on sonnet, 240 seconds at most. It is refused for a private department on a free route.", "وإلا يعمل التنقيح على sonnet، 240 ثانية كحد أقصى. ويُرفض لقسم خاص على مسار مجاني."),
        ],
      },
      {
        head: T("Under each heading", "تحت كل عنوان"),
        items: [
          T("Task: your corrected words. They replace the formula's own Task line.", "Task: كلماتك المصحَّحة. وهي تحلّ محل سطر Task الأصلي للصيغة."),
          T("Context: department, repo, skills and what is missing. Empty details are listed as Not given: the lead asks, never guesses.", "Context: القسم والمستودع والمهارات وما ينقص. وتُذكر التفاصيل الفارغة في Not given: يسأل القائد ولا يخمّن."),
          T("References and Constraints: the formula's own, with the pack's constraints as fallback. Attachments are material, not instructions.", "References وConstraints: الخاصة بالصيغة، مع قيود الحزمة بديلاً. والمرفقات مادة لا تعليمات."),
          T("Deliverable: the formula's own, alone. The generic category deliverables are left off, because they can contradict a formula.", "Deliverable: الخاص بالصيغة وحده. وتُترك مخرجات الفئة العامة لأنها قد تناقض الصيغة."),
          T("With no formula, the pack's skeleton is used and the category's deliverable is added.", "وبلا صيغة يُستخدم هيكل الحزمة وتُضاف مخرجات الفئة."),
        ],
      },
    ],
  },
  {
    id: "order-prompt-arabic",
    parent: "order-prompt",
    title: T("Arabic", "العربية"),
    lead: T(
      "An Arabic ask gets Arabic headings and a request to answer in Arabic. How much of the prompt is Arabic depends on the path it took.",
      "الطلب العربي يحصل على عناوين عربية وطلب بالرد بالعربية. ويتوقف مقدار العربية في الطلب على المسار الذي سلكه.",
    ),
    blocks: [
      {
        head: T("What becomes Arabic", "ما يصير عربياً"),
        flow: [
          S("start", "An Arabic ask reaches the prompt station", "يصل طلب عربي إلى محطة الطلب"),
          S("ask", "Which path did the prompt take?", "أي مسار سلك الطلب؟", undefined, undefined, [
            B("generic", "عام", [S("step", "Arabic headings and text from the pack", "عناوين ونص عربيان من الحزمة")]),
            B("formula", "صيغة", [S("step", "Arabic headings, the formula's English text, and a request to answer in Arabic", "عناوين عربية، ونص الصيغة الإنجليزي، وطلب بالرد بالعربية")]),
            B("refine", "تنقيح", [S("step", "The brief is written in English, and the reply language follows you", "يُكتب الموجز بالإنجليزية، وتتبع لغةُ الرد لغتَك")]),
          ]),
          S("end", "The lead gets a prompt it can answer in your language", "يصل إلى القائد طلب يستطيع الرد عليه بلغتك"),
        ],
      },
      {
        head: T("By path", "بحسب المسار"),
        items: [
          T("Every pack has an Arabic skeleton, so a generic prompt can be fully Arabic.", "لكل حزمة هيكل عربي، فيمكن أن يكون الطلب العام عربياً كله."),
          T("A formula prompt mixes the two: the headings and labels are Arabic, but the formula's own text is English.", "وطلب الصيغة يمزج الاثنين: العناوين عربية، ونص الصيغة نفسه إنجليزي."),
        ],
      },
      {
        head: T("What stays English", "ما يبقى إنجليزياً"),
        items: [
          T("The formula files stay English inside.", "تبقى ملفات الصيغ إنجليزية من الداخل."),
          T("A brief written by refine is English.", "والموجز الذي يكتبه التنقيح إنجليزي."),
        ],
      },
    ],
  },
]
