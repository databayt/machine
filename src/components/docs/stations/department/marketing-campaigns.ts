// docs/stations/department/marketing-campaigns — the Campaigns part of the Marketing folder: its card and its ready requests.
// Written from kun/departments/marketing/pack.json (subs.campaigns) and its formulas.
import type { Page } from "../../config.ts"
import { C, part, ready, S, T } from "../helpers.ts"

const ID = "order-department-marketing"
const P = `${ID}-campaigns`

export const MARKETING_CAMPAIGNS: Page[] = [
  {
    id: P,
    parent: ID,
    title: T("Campaigns", "الحملات"),
    lead: T(
      "Campaigns turn one idea into one push at a time: a message the team forwards, a school's story for outreach, and a press or partner note. It stages every kit for approval and sends none itself.",
      "الحملات تحوّل فكرة واحدة إلى دفعة واحدة في كل مرة: رسالة يعيد الفريق توجيهها، وقصة مدرسة للتواصل، وإعلان للصحافة أو الشركاء. وتجهّز كل حزمة للاعتماد ولا ترسل أياً منها بنفسها.",
    ),
    blocks: [
      {
        head: T("Ready requests", "طلبات جاهزة"),
        cards: [
          C(`${P}-kit`, "Share2", "One message and image to forward.", "رسالة وصورة واحدة لإعادة التوجيه."),
          C(`${P}-case`, "Award", "A school's story, for outreach.", "قصة مدرسة، للتواصل مع غيرها."),
          C(`${P}-note`, "Mail", "A press or partner announcement.", "إعلان للصحافة أو للشركاء."),
        ],
      },
      ...part({
        owns: [
          T("Share kits: the message, the image brief and the tracked link.", "حزم المشاركة: الرسالة ووصف الصورة والرابط المتتبَّع."),
          T("Case study kits.", "حزم قصص النجاح."),
          T("Press and partner notes.", "إعلانات الصحافة والشركاء."),
        ],
        not: [
          T("Sending a message to schools: Campaigns stages the kit, and Sales outreach sends it through the outreach loop.", "إرسال رسالة إلى المدارس: الحملات تجهّز الحزمة، وتواصل المبيعات يرسلها عبر حلقة التواصل."),
          T("A school's price, which a case study never states, belongs to Sales deals.", "سعر المدرسة، الذي لا تذكره قصة النجاح أبداً، لصفقات المبيعات."),
          T("A single brand post on a page is Social's.", "المنشور الواحد للعلامة على صفحة للسوشيال ميديا."),
        ],
        numbers: [
          T("The result: leads traced to a campaign.", "النتيجة: العملاء المحتملون الذين يعودون إلى حملة."),
          T("The lead: campaigns live.", "المؤشر السابق: الحملات الجارية."),
        ],
        runs: [T("Every Sunday: the week's share kit, useful to the reader even if they never buy.", "كل أحد: حزمة مشاركة الأسبوع، مفيدة للقارئ حتى لو لم يشترِ.")],
        menu: [
          T("Calendar and Ads: shared with Social, so a campaign's slots and paid boosts are in view.", "التقويم والإعلانات: مشتركتان مع السوشيال ميديا، لتظهر خانات الحملة وترويجها المدفوع."),
          T("New: start a kit or a note, picking the brand and the channel.", "جديد: ابدأ حزمة أو إعلاناً، باختيار العلامة والقناة."),
        ],
      }),
      {
        head: T("Gates", "البوابات"),
        items: [
          T("The school approves the wording of its own case study before any of it is used.", "توافق المدرسة على صياغة قصتها قبل أن يُستخدم أي جزء منها."),
          T("The owner approves a kit before the team forwards it.", "يعتمد المالك الحزمة قبل أن يعيد الفريق توجيهها."),
          T("A partner is named only with their approved wording.", "لا يُذكر شريك إلا بصياغة وافق عليها."),
        ],
      },
    ],
  },
  ready(P, "kit", T("Team share kit", "حزمة مشاركة"), T("For a short message and an image brief that the team forwards, because our brand pages have few followers.", "لرسالة قصيرة ووصف صورة يعيد الفريق توجيههما، لأن صفحات علاماتنا قليلة المتابعين."), {
    flow: [
      S("start", "You say what the message is about", "تقول موضوع الرسالة"),
      S("step", "It names the one person a teammate would send it to", "يسمّي الشخص الذي سيرسلها إليه الزميل"),
      S("step", "It writes the message, Arabic first, English mirrored", "يكتب الرسالة بالعربية أولاً ثم الإنجليزية"),
      S("step", "It adds an image brief and one link with tracking", "يضيف وصف صورة ورابطاً واحداً للتتبع"),
      S("end", "A draft kit that waits for the owner's yes", "حزمة مسودة تنتظر موافقة المالك"),
    ],
    say: [T("“Share kit”", "«حزمة مشاركة»"), T("“A message for the team to forward”", "«رسالة للفريق ينشرها»")],
    needs: [
      T("What the message is about, in a few words.", "موضوع الرسالة، في كلمات قليلة."),
      T("The brand. Balqalam if you do not choose.", "العلامة. وBalqalam إن لم تختر."),
      T("The repo, hogwarts if you do not choose.", "المستودع، وهو hogwarts إن لم تختر."),
    ],
    rules: [
      T("It must pass the forward test: useful the same day even if the reader never buys, and it cannot be retold without the product.", "يجب أن يجتاز اختبار إعادة التوجيه: مفيد في اليوم نفسه حتى لو لم يشترِ القارئ، ولا يمكن روايته دون المنتج."),
      T("It starts from something useful, like a checklist or a message to copy, not from a feature.", "يبدأ من شيء مفيد، كقائمة تحقق أو رسالة تُنسخ، لا من ميزة."),
      T("Under 60 words, one link with tracking tags, one call to action.", "أقل من 60 كلمة، ورابط واحد بعلامات تتبع، ودعوة واحدة."),
      T("It never posts into a group we do not run. Each teammate decides where to forward.", "لا ينشر أبداً في مجموعة لا ندير نحن. وكل زميل يقرر أين يعيد التوجيه."),
      T("No real names, faces or data of students or parents. No invented number, price or date.", "لا أسماء ولا وجوه ولا بيانات حقيقية للطلاب أو أولياء الأمور. ولا رقم ولا سعر ولا تاريخ مختلَق."),
    ],
  }),
  ready(P, "case", T("Case study", "قصة نجاح"), T("For turning a paying school into a kit to reach schools we have never messaged.", "لتحويل مدرسة مشتركة إلى حزمة نصل بها إلى مدارس لم نراسلها."), {
    flow: [
      S("start", "You pick the paying school and the channel", "تختار المدرسة المشتركة والقناة"),
      S("step", "It takes the facts from memory and production data", "يأخذ الوقائع من الذاكرة وبيانات الإنتاج"),
      S("step", "It tells the story from the school's side, answering one doubt", "يروي القصة من جهة المدرسة، ويجيب عن شك واحد"),
      S("step", "It writes one message, one post and a 5-slide outline", "يكتب رسالة ومنشوراً ومخططاً من خمس شرائح"),
      S("end", "Drafts only: first the owner's yes, then the school's own yes on the wording", "مسودات فقط: موافقة المالك أولاً، ثم موافقة المدرسة نفسها على الصياغة"),
    ],
    say: [T("“Case study”", "«قصة نجاح»"), T("“Success story”", "«دراسة حالة»")],
    needs: [
      T("The paying school the story is about, as its CRM record.", "المدرسة المشتركة التي تدور حولها القصة، برقم سجلها في الـ CRM."),
      T("The channel: WhatsApp, Facebook or LinkedIn. WhatsApp if you do not choose.", "القناة: WhatsApp أو Facebook أو LinkedIn. وWhatsApp إن لم تختر."),
    ],
    rules: [
      T("Only facts the school would confirm. No invented quote, number or result.", "وقائع تؤكدها المدرسة فقط. لا اقتباس ولا رقم ولا نتيجة مختلَقة."),
      T("The reader is a school owner or principal who has never heard of us. The call to action is a free one-month trial.", "القارئ مالك مدرسة أو مديرها لم يسمع بنا. والدعوة هي تجربة مجانية لشهر."),
      T("It uses the school-facing name Balqalam in the copy, never Hogwarts.", "يستخدم في النص اسم Balqalam الموجّه للمدارس، ولا يذكر Hogwarts."),
      T("No real names, faces or data of students or parents. Staff names only with consent on record.", "لا أسماء ولا وجوه ولا بيانات حقيقية للطلاب أو أولياء الأمور. وأسماء الموظفين بموافقتهم المسجّلة فقط."),
      T("Every piece stays marked draft until the owner records a yes. The kit goes to Sales outreach, which sends it.", "تبقى كل قطعة معلّمة مسودة حتى يسجّل المالك موافقته. وتذهب الحزمة إلى تواصل المبيعات الذي يرسلها."),
    ],
  }),
  ready(P, "note", T("Press or partner note", "إعلان للصحافة أو الشركاء"), T("For one announcement to the press, a partner or the community.", "لإعلان واحد إلى الصحافة أو شريك أو المجتمع."), {
    flow: [
      S("start", "You say what is announced and to whom", "تقول ما يُعلَن ولمن"),
      S("step", "It checks every claim against the code, docs or records", "يتحقق من كل ادعاء من الشيفرة أو الوثائق أو السجلات"),
      S("step", "It writes the note, Arabic first, English mirrored", "يكتب الإعلان بالعربية أولاً ثم الإنجليزية"),
      S("end", "A draft that waits for approval before it goes out", "مسودة تنتظر الاعتماد قبل أن تخرج"),
    ],
    say: [T("“A press note”", "«إعلان صحفي»"), T("“Announce to our partners”", "«أعلن لشركائنا»")],
    needs: [
      T("What is announced (a partner, a milestone, a launch), in a few words.", "ما يُعلَن (شريك أو إنجاز أو إطلاق)، في كلمات قليلة."),
      T("Who it is for: the press, partners or the community. The press if you do not choose.", "لمن هو: الصحافة أو الشركاء أو المجتمع. والصحافة إن لم تختر."),
      T("The brand. Balqalam if you do not choose.", "العلامة. وBalqalam إن لم تختر."),
    ],
    rules: [
      T("It drafts only and messages no one. Nothing goes out before a recorded yes in the approval queue.", "يصوغ المسودة فقط ولا يراسل أحداً. ولا يخرج شيء قبل موافقة مسجّلة في طابور الاعتماد."),
      T("A partner, a school or a person is named only with their approved wording.", "لا يُذكر شريك أو مدرسة أو شخص إلا بصياغة وافقوا عليها."),
      T("Nothing is invented: no feature, number, quote or date.", "لا يُختلق شيء: لا ميزة ولا رقم ولا اقتباس ولا تاريخ."),
      T("No real names, faces or data of students or parents.", "لا أسماء ولا وجوه ولا بيانات حقيقية للطلاب أو أولياء الأمور."),
    ],
  }),
]
