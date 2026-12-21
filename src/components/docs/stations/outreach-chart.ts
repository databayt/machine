// docs/stations/outreach-chart — the Outreach line as long charts, four pages: the order and the stock, the draw and the line, the opener and
// the chat funnel, Twenty and the digest. Every card cites the code that does it (pure.test.ts checks that it is there); a card of kun's
// scripts cites its issue (kun#338 the auto-reach, kun#376 the loops, hogwarts#596 the line). Its dialogs are in outreach-detail.ts and its
// live controls in loop-switches-pure.ts. A card marked `planned` is not built yet, and `gap` is known broken.
import type { FlowStep, Phase, Status } from "../config.ts"
import { B, K, Q, T } from "./helpers.ts"

const mark = (step: FlowStep, status: Status): FlowStep => ({ ...step, status })

// ---- 1 and 2. The order, and the stock ----
const ORDER: Phase[] = [
  {
    head: T("1. An order comes in", "1. يصل الطلب"),
    steps: [
      K("An order is given", "يُعطى أمر", ["Two doors give it: you, in the home chat, and the clock.", "بابان يعطيانه: أنت في محادثة البداية، والساعة."], "kun#338", "none", "start"),
      Q("Where does it come from?", "من أين جاء؟", [
        B("home chat", "المحادثة", [K("You say it in the home chat", "تقولها في محادثة البداية", ["“Follow up Al-Noor”, “pause the line”, “what is stalled?” are enough.", "تكفي «تابع النور» و«أوقف الخط» و«ما المتأخر؟»."], "sales/line-pure.ts toggleOf")]),
        B("sprint job", "مهمة السبرنت", [K("The sprint job takes the next outreach task", "مهمة السبرنت تأخذ مهمة التواصل التالية", ["When the Mac is free it takes the next open outreach task, writes its prompt, and the issue door runs it.", "حين يتفرغ الجهاز تأخذ مهمة التواصل المفتوحة التالية وتكتب أمرها، وباب القضايا يشغّلها."], "kun#376")]),
      ]),
      K("Each brand has its own workspace", "لكل علامة مساحة عملها", ["Hogwarts, Mkan and Kun each keep their own leads and their own Twenty workspace.", "لكل من هوغورتس ومكان وكُن عملاؤها ومساحة Twenty الخاصة بها."], "kun#338"),
    ],
  },
  {
    head: T("2. The stock floor", "2. حد المخزون"),
    steps: [
      K("The stock is counted", "يُعدّ المخزون", ["How many leads are ready to be written to, per brand.", "كم عميلاً جاهزاً للمراسلة، لكل علامة."], "kun#338", "none", "start"),
      K("Scraped substitutes fill the gap", "بدائل مسحوبة تسدّ النقص", ["Below the floor, Sales asks Leads for more, and Leads scrapes and sorts them.", "تحت الحد يطلب قسم المبيعات المزيد من قسم العملاء المحتملين، فيسحبهم ويرتّبهم."], "kun#338"),
      K("A new lead is enriched", "يُثرى العميل الجديد", ["A name alone is not enough. The contact, the size and the fit are filled in.", "الاسم وحده لا يكفي. تُملأ جهة الاتصال والحجم والملاءمة."], "kun#338"),
      K("Enriched leads join the stock", "العملاء المثرون ينضمون إلى المخزون", ["Now they can be drawn.", "صار بالإمكان سحبهم."], "kun#338", "none", "end"),
    ],
  },
]

// ---- 3 and 4. The draw, and the line ----
const DRAW: Phase[] = [
  {
    head: T("3. Draw from the fit ranking", "3. السحب من ترتيب الملاءمة"),
    steps: [
      K("The fit ranking is read", "يُقرأ ترتيب الملاءمة", ["Every lead has a fit score. The list is sorted by it.", "لكل عميل درجة ملاءمة. وتُرتَّب القائمة بها."], "kun#338", "none", "start"),
      K("The bottom of the ranking goes first", "الأدنى ترتيباً يخرج أولاً", ["The first sends go to the leads that matter least, to learn the opener before it reaches the best ones.", "أولى الرسائل تذهب إلى الأقل أهمية، لنتعلم الافتتاحية قبل أن تصل إلى الأفضل."], "kun#338"),
      K("Someone who asked to stop is never drawn", "من طلب التوقف لا يُسحب أبداً", ["A stop is permanent. It holds for every brand.", "التوقف دائم. ويسري في كل العلامات."], "sales/line-pure.ts canTakeOver"),
    ],
  },
  {
    head: T("4. Caps, quiet hours, the line", "4. السقف وساعات الهدوء والخط"),
    steps: [
      K("The cap is one number a day", "السقف رقم واحد في اليوم", ["It limits how many go out in a day, across the line.", "يحدّ كم يخرج في اليوم عبر الخط."], "sales/line-pure.ts parseCap", "none", "start"),
      K("Quiet hours hold the line still", "ساعات الهدوء تُسكن الخط", ["Nothing is sent before 09:00 or after 20:00 in Khartoum.", "لا يُرسل شيء قبل 09:00 أو بعد 20:00 بتوقيت الخرطوم."], "sales/line-pure.ts quietText"),
      K("The line can be paused", "يمكن إيقاف الخط", ["One tap or one sentence holds every send. It resumes by itself after the set time, or when you say so.", "نقرة أو جملة تحبس كل إرسال. ويستأنف وحده بعد المدة المحددة أو حين تقول."], "sales/line-pure.ts toggleOf"),
      K("Evolution carries the message", "جسر Evolution يحمل الرسالة", ["The WhatsApp bridge sends and receives. It is the only road out.", "جسر واتساب يرسل ويستقبل. وهو الطريق الوحيد للخارج."], "hogwarts#596"),
      mark(K("A person links the number: number and QR", "شخص يربط الرقم: الرقم ورمز QR", ["A person gives the number and scans the QR once. No agent can do this step.", "شخص يعطي الرقم ويمسح الرمز مرة. ولا يستطيع وكيل هذه الخطوة."], "hogwarts#596", "none", "end"), "gap"),
    ],
  },
]

// ---- 5 and 6. The opener, and the chat funnel ----
const FUNNEL: Phase[] = [
  {
    head: T("5. The opener", "5. الافتتاحية"),
    steps: [
      K("The opener is written", "تُكتب الافتتاحية", ["Short, in the school's language, value first. A new version is written when the digest asks.", "قصيرة، بلغة المدرسة، والقيمة أولاً. وتُكتب نسخة جديدة حين يطلب الملخص."], "kun#338", "none", "start"),
      K("The opener carries a version", "تحمل الافتتاحية رقم نسخة", ["Opener vN. Every reply is counted against the version that got it.", "الافتتاحية vN. وكل رد يُنسب إلى النسخة التي جلبته."], "kun#376"),
      K("It goes out through the line", "تخرج عبر الخط", ["Only inside the cap and the quiet hours.", "في حدود السقف وساعات الهدوء فقط."], "hogwarts#596"),
    ],
  },
  {
    head: T("6. The reply and the funnel", "6. الرد والقمع"),
    steps: [
      K("A school replies", "مدرسة ترد", ["The reply is read in the school's own language.", "يُقرأ الرد بلغة المدرسة نفسها."], "hogwarts#597", "none", "start"),
      K("The agent answers", "الوكيل يجيب", ["Short and human, honest if asked what it is, and never inventing a price.", "قصير وإنساني، وصادق إن سُئل عمّا هو، ولا يخترع سعراً."], "hogwarts#598"),
      Q("Does a person need to take it?", "هل يلزم أن يتولاها شخص؟", [
        B("yes", "نعم", [K("A person takes the chat", "شخص يتولى المحادثة", ["Price exceptions, discounts, contracts and anger go to a person.", "استثناءات السعر والخصومات والعقود والغضب تذهب إلى شخص."], "sales/line-pure.ts waitsForPerson", "none", "end")]),
        B("no", "لا", [
          K("Qualify: who they are and what they need", "التأهيل: من هم وماذا يحتاجون", ["Students, the system they use now, who decides.", "عدد الطلاب والنظام الحالي ومن يقرر."], "hogwarts#599"),
          K("Value and demo before a price", "القيمة والعرض قبل السعر", ["Show what changes for them, with a demo.", "يُرى ما يتغير لهم، بعرض تجريبي."], "hogwarts#599"),
          K("Price from the approved list", "السعر من القائمة المعتمدة", ["The yearly total and the instalments, as approved. There is no minimum. No other number.", "الإجمالي السنوي والأقساط كما اعتُمدت. ولا حد أدنى. ولا رقم غيرها."], "kun#338"),
          K("An objection is answered once", "الاعتراض يُجاب مرة", ["Honestly, with the real answer. A second objection goes to a person.", "بصدق وبالجواب الحقيقي. والاعتراض الثاني يذهب إلى شخص."], "hogwarts#599"),
          K("The close agrees the next step", "الإغلاق يتفق على الخطوة التالية", ["A date, a start, a name to send the papers to.", "موعد وبداية واسم يُرسل إليه الأوراق."], "hogwarts#599"),
          K("Payments are sent as instalments", "الدفعات تُرسل أقساطاً", ["The first instalment and the days of the next ones.", "القسط الأول وأيام الأقساط التالية."], "kun#338", "none", "end"),
        ]),
      ]),
    ],
  },
]

// ---- 7 and 8. Twenty, and the digest ----
const DIGEST: Phase[] = [
  {
    head: T("7. Twenty writes and workflows run", "7. Twenty يكتب والسير يعمل"),
    steps: [
      K("Every move is written to Twenty", "كل حركة تُكتب في Twenty", ["The send, the reply and the stage, in the brand's own workspace.", "الإرسال والرد والمرحلة، في مساحة العلامة نفسها."], "kun#338", "none", "start"),
      K("Workflows move the lead on", "سير العمل يمضي بالعميل", ["A stage change sets the next follow-up date and the next task.", "تغيّر المرحلة يحدد موعد المتابعة التالي والمهمة التالية."], "kun#338"),
    ],
  },
  {
    head: T("8. A digest every 10 sends", "8. ملخص كل 10 إرسالات"),
    steps: [
      K("Ten sends are counted", "تُعدّ عشرة إرسالات", ["The count is per brand and per opener version.", "العدّ لكل علامة ولكل نسخة افتتاحية."], "kun#376", "none", "start"),
      K("The digest reads the replies", "الملخص يقرأ الردود", ["Who answered, who stopped, who went quiet, and what the opener said.", "من ردّ ومن توقف ومن صمت وماذا قالت الافتتاحية."], "kun#376"),
      K("The funnel gets a new version", "القمع يأخذ نسخة جديدة", ["Funnel v plus one: the opener and the answers are adjusted, and the old version is kept.", "القمع v زائد واحد: تُعدّل الافتتاحية والأجوبة ويبقى القديم محفوظاً."], "kun#376"),
      K("The next sends use it", "الإرسالات التالية تستخدمه", ["And the line goes back to its first card.", "ويعود الخط إلى بطاقته الأولى."], "kun#376", "none", "end"),
    ],
  },
]

export const OUTREACH_CHARTS: Record<"order" | "draw" | "funnel" | "digest", Phase[]> = { order: ORDER, draw: DRAW, funnel: FUNNEL, digest: DIGEST }
