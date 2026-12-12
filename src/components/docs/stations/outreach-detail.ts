// docs/stations/outreach-detail — what the dialog of each card of the Outreach line tells (outreach-chart.ts), one record per page.
// Keyed by the card's English text; pure.test.ts checks that every card has an entry and none is left over.
import { d, type StepDetail } from "./support-detail-d.ts"

export const OUTREACH_ORDER_DETAIL: Record<string, StepDetail> = {
  "An order is given": d(
    ["Two doors are enough: a person says what to do, or the clock notices what is missing.", "بابان يكفيان: شخص يقول ما يُفعل، أو الساعة تلاحظ ما ينقص."],
    ["An order that names no lead or brand is asked back once. It never picks one at random.", "الأمر الذي لا يسمّي عميلاً أو علامة يُسأل عنه مرة. ولا يختار عشوائياً."],
    { issues: ["kun#338", "kun#376"] },
  ),
  "Where does it come from?": d(
    ["A spoken order may be a pause or a question. The clock's order is always a count.", "الأمر المنطوق قد يكون إيقافاً أو سؤالاً. وأمر الساعة عدٌّ دائماً."],
    ["If the chat cannot be read, the clock still runs.", "إن تعذرت قراءة المحادثة تعمل الساعة مع ذلك."],
    { issues: ["kun#338"] },
    ["It tells a sentence you said from the morning count.", "يفرّق بين جملة قلتها والعدّ الصباحي."],
  ),
  "You say it in the home chat": d(
    ["You already talk there. “Follow up X”, “pause the line” and “what is stalled” need no screen to learn.", "أنت تتحدث هناك أصلاً. و«تابع X» و«أوقف الخط» و«ما المتأخر» لا تحتاج شاشة تُتعلَّم."],
    ["A pause said in the chat holds at once. A follow-up that names two schools is asked about.", "الإيقاف المنطوق يسري فوراً. والمتابعة التي تسمّي مدرستين يُسأل عنها."],
    { code: ["sales/line-pure.ts toggleOf"] },
  ),
  "The sprint job takes the next outreach task": d(
    ["The line's own work (the funnel, the scrape, the CRM) is built one task at a time without anyone asking. Its first run wrote funnel v1 for hogwarts (kun#378).", "عمل الخط نفسه (القمع والسحب والـ CRM) يُبنى مهمة بعد مهمة دون أن يسأل أحد. وأول تشغيل كتب القمع v1 لهوغورتس (kun#378)."],
    ["If it does not run, nothing breaks: the line keeps what it has. The Jobs tab shows why it waited.", "إن لم تعمل لا ينكسر شيء: يبقى للخط ما عنده. وتُظهر تبويبة المهام سبب انتظارها."],
    { issues: ["kun#376", "kun#378", "D-20261212-loops-on-the-clock"] },
  ),
  "Each brand has its own workspace": d(
    ["A school asked about Hogwarts must never see Mkan's tenants. Separate workspaces make that impossible.", "المدرسة التي تُسأل عن هوغورتس يجب ألا ترى مستأجري مكان. والمساحات المنفصلة تمنع ذلك."],
    ["A lead found in two workspaces is two leads, and each keeps its own stop.", "العميل الموجود في مساحتين عميلان، ولكل توقفه."],
    { issues: ["kun#338"] },
  ),
  "The stock is counted": d(
    ["Without a count, the line either runs dry quietly or sends to the same few.", "بلا عدّ يجف الخط بصمت أو يرسل للقلة نفسها."],
    ["A count that fails counts as zero stock, so the next card asks for more. It never counts as plenty.", "العدّ الفاشل يُعدّ مخزوناً صفراً فتطلب البطاقة التالية المزيد. ولا يُعدّ وفرة."],
    { issues: ["kun#338", "kun#376"] },
  ),
  "Scraped substitutes fill the gap": d(
    ["Sales does not scrape. Leads does, and Sales only says how many it needs.", "المبيعات لا تسحب. والعملاء المحتملون يسحبون، والمبيعات تقول كم تحتاج فقط."],
    ["If scraping finds nobody new, the shortage is shown as it is. Old leads are not reused.", "إن لم يجد السحب أحداً جديداً يظهر النقص كما هو. ولا يُعاد استعمال القدامى."],
    { issues: ["kun#338"] },
  ),
  "A new lead is enriched": d(
    ["A lead with no reachable contact would eat a send for nothing.", "العميل بلا جهة اتصال ممكنة سيأكل إرسالاً بلا فائدة."],
    ["A lead that cannot be enriched stays out of the stock and is listed as such.", "العميل الذي لا يُثرى يبقى خارج المخزون ويُذكر كذلك."],
    { issues: ["kun#338"] },
  ),
  "Enriched leads join the stock": d(
    ["Only a lead with a verified way to reach it can be drawn.", "العميل الذي له طريق موثّق وحده يمكن سحبه."],
    ["A number that is not a verified mobile does not join.", "الرقم الذي ليس جوالاً موثّقاً لا ينضم."],
    { issues: ["kun#338"] },
  ),
}

export const OUTREACH_DRAW_DETAIL: Record<string, StepDetail> = {
  "The fit ranking is read": d(
    ["The ranking is the line's judgment of who is worth a person's time.", "الترتيب هو حكم الخط على من يستحق وقت شخص."],
    ["A lead with no score sorts last, not first.", "العميل بلا درجة يأتي أخيراً لا أولاً."],
    { issues: ["kun#338"] },
  ),
  "The bottom of the ranking goes first": d(
    ["An opener that is weak should be found out on leads we can afford to lose.", "الافتتاحية الضعيفة يجب أن تنكشف على عملاء نحتمل خسارتهم."],
    ["Once an opener has replies, the draw moves up the ranking. A first batch of silence is a result too.", "حين تجلب الافتتاحية ردوداً يصعد السحب في الترتيب. والصمت في الدفعة الأولى نتيجة أيضاً."],
    { issues: ["kun#338"] },
  ),
  "Someone who asked to stop is never drawn": d(
    ["A stop is a promise. Breaking it costs more than any send earns.", "التوقف وعد. وكسره يكلّف أكثر مما يكسب أي إرسال."],
    ["A chat that cannot be read as stopped or not is treated as stopped.", "المحادثة التي لا يُعرف أموقوفة هي أم لا تُعامل موقوفة."],
    { code: ["sales/line-pure.ts waitsForPerson"] },
  ),
  "The cap is one number a day": d(
    ["A new number that sends too much gets blocked. A cap protects the line itself.", "الرقم الجديد الذي يرسل كثيراً يُحظر. والسقف يحمي الخط نفسه."],
    ["A cap over five hundred is refused. A cap of zero stops sends without pausing.", "السقف فوق خمسمئة يُرفض. والسقف صفر يوقف الإرسال دون إيقاف الخط."],
    { code: ["sales/line-pure.ts parseCap"] },
  ),
  "Quiet hours hold the line still": d(
    ["Nobody wants a message at night. Quiet hours are also what makes it look human.", "لا أحد يريد رسالة ليلاً. وساعات الهدوء هي ما يجعل الأمر يبدو إنسانياً."],
    ["A send that would land outside the hours waits for the next opening. It is never sent early.", "الإرسال الذي سيقع خارج الساعات ينتظر الفتح التالي. ولا يُرسل مبكراً."],
    { code: ["sales/line-pure.ts quietText"] },
  ),
  "The line can be paused": d(
    ["A pause is the brake anyone can pull, at any time, with one sentence.", "الإيقاف فرملة يسحبها أي شخص في أي وقت بجملة واحدة."],
    ["A pause with no end time holds until someone resumes it. The line shows that it is paused.", "الإيقاف بلا وقت انتهاء يدوم حتى يستأنفه أحد. ويُظهر الخط أنه موقوف."],
    { code: ["sales/line-pure.ts toggleOf"], issues: ["kun#338"] },
  ),
  "Evolution carries the message": d(
    ["One bridge means one place to watch and one number to protect.", "جسر واحد يعني مكاناً واحداً للمراقبة ورقماً واحداً للحماية."],
    ["If the bridge is down, sends wait in the line and nothing is dropped.", "إن تعطل الجسر تنتظر الإرسالات في الخط ولا يضيع شيء."],
    { issues: ["hogwarts#596"] },
  ),
  "A person links the number: number and QR": d(
    ["The number belongs to a person and the QR proves it. It is the one step no agent should do.", "الرقم يخص شخصاً والرمز يثبت ذلك. وهي الخطوة الوحيدة التي لا ينبغي لوكيل أن يفعلها."],
    ["Until it is linked, the line cannot send. This is the gap that blocks the line today.", "ما لم يُربط لا يستطيع الخط الإرسال. وهذه الفجوة التي تعطّل الخط اليوم."],
    { issues: ["hogwarts#596"] },
  ),
}

export const OUTREACH_FUNNEL_DETAIL: Record<string, StepDetail> = {
  "The opener is written": d(
    ["The first line decides whether a stranger answers. It is the part most worth testing.", "السطر الأول يحدد هل يجيب الغريب. وهو الجزء الأجدر بالاختبار."],
    ["An opener that promises something the product does not do is refused before it is sent.", "الافتتاحية التي تعد بما لا يفعله المنتج تُرفض قبل أن تُرسل."],
    { issues: ["kun#338"] },
  ),
  "The opener carries a version": d(
    ["Without a version number nobody can say which wording worked.", "بلا رقم نسخة لا يستطيع أحد أن يقول أي صياغة نجحت."],
    ["A reply that cannot be tied to a version is counted under none, and the digest says so.", "الرد الذي لا يُربط بنسخة يُحسب تحت لا شيء ويقول الملخص ذلك."],
    { issues: ["kun#376"] },
  ),
  "It goes out through the line": d(
    ["Every send obeys the same cap, the same quiet hours and the same pause.", "كل إرسال يخضع للسقف نفسه وساعات الهدوء نفسها والإيقاف نفسه."],
    ["A send blocked by any of the three waits and is not lost.", "الإرسال الذي يمنعه أي منها ينتظر ولا يضيع."],
    { issues: ["hogwarts#596"] },
  ),
  "A school replies": d(
    ["A reply is the only real signal in the whole line. It is read at once.", "الرد هو الإشارة الحقيقية الوحيدة في الخط كله. ويُقرأ فوراً."],
    ["A reply in a language the agent does not read is passed to a person.", "الرد بلغة لا يقرؤها الوكيل يُمرَّر إلى شخص."],
    { issues: ["hogwarts#597"] },
  ),
  "The agent answers": d(
    ["Speed matters in the first minutes of a chat, and a person is not always there.", "السرعة مهمة في أول دقائق المحادثة، والشخص ليس موجوداً دائماً."],
    ["If the agent cannot answer well it says a person will write, and the chat goes to the person.", "إن لم يحسن الوكيل الجواب قال إن شخصاً سيكتب، وانتقلت المحادثة إلى الشخص."],
    { issues: ["hogwarts#597", "hogwarts#598", "hogwarts#599"] },
  ),
  "Does a person need to take it?": d(
    ["Some things are too costly to get wrong: a discount, a contract, an angry parent.", "بعض الأمور أغلى من أن تُخطأ: خصم أو عقد أو ولي أمر غاضب."],
    ["When unsure, it asks for a person. A wrong handover costs minutes, a wrong promise costs a school.", "عند الشك يطلب شخصاً. والتسليم الخاطئ يكلّف دقائق، والوعد الخاطئ يكلّف مدرسة."],
    { code: ["sales/line-pure.ts canTakeOver"] },
    ["It decides whether the agent goes on or a person takes the chat.", "يقرر هل يمضي الوكيل أم يتولى شخص المحادثة."],
  ),
  "A person takes the chat": d(
    ["A person owns price exceptions, discounts, contracts and anger. The agent steps back and stays quiet.", "الشخص يملك استثناءات السعر والخصومات والعقود والغضب. ويتنحى الوكيل ويصمت."],
    ["A chat that waits on a person too long is listed first in the Chats tab.", "المحادثة التي تنتظر شخصاً طويلاً تُدرج أولاً في تبويب المحادثات."],
    { code: ["sales/line-pure.ts waitsForPerson"] },
  ),
  "Qualify: who they are and what they need": d(
    ["A price said to the wrong person is wasted. Three questions are enough to know.", "السعر المقول للشخص الخطأ ضائع. وثلاثة أسئلة تكفي لمعرفة ذلك."],
    ["A school that is not a fit is thanked and let go, not pushed.", "المدرسة غير الملائمة تُشكر وتُترك لا تُلاحق."],
    { issues: ["hogwarts#599"] },
  ),
  "Value and demo before a price": d(
    ["A school pays for what it has seen work.", "المدرسة تدفع مقابل ما رأته يعمل."],
    ["No demo yet means the chat stays here. It does not skip to a price.", "غياب العرض يُبقي المحادثة هنا. ولا تقفز إلى السعر."],
    { issues: ["hogwarts#599"] },
  ),
  "Price from the approved list": d(
    ["Only one price exists, and it is written down. An invented number cannot be taken back.", "السعر واحد ومكتوب. والرقم المختلق لا يمكن سحبه."],
    ["A question the list does not answer goes to a person.", "السؤال الذي لا تجيب عنه القائمة يذهب إلى شخص."],
    { issues: ["kun#338"] },
  ),
  "An objection is answered once": d(
    ["One honest answer respects the school. Repeating it turns into pressure.", "جواب صادق واحد يحترم المدرسة. وتكراره يصير ضغطاً."],
    ["A second objection on the same point goes to a person.", "الاعتراض الثاني في النقطة نفسها يذهب إلى شخص."],
    { issues: ["hogwarts#599"] },
  ),
  "The close agrees the next step": d(
    ["A yes with no next step is not yet a yes.", "نعم بلا خطوة تالية ليست نعم بعد."],
    ["A close with no agreed step is not counted as won, and the chat shows in the follow-up list.", "الإغلاق بلا خطوة متفق عليها لا يُحسب كسباً، وتظهر المحادثة في قائمة المتابعة."],
    { issues: ["hogwarts#599"] },
  ),
  "Payments are sent as instalments": d(
    ["Four instalments on consecutive month ends make a yes easier to give.", "أربعة أقساط في نهايات أشهر متتالية تسهّل قول نعم."],
    ["A payment not received is a person's matter. The agent never chases it alone.", "الدفعة غير المستلمة شأن شخص. ولا يلاحقها الوكيل وحده."],
    { issues: ["kun#338"] },
  ),
}

export const OUTREACH_DIGEST_DETAIL: Record<string, StepDetail> = {
  "Every move is written to Twenty": d(
    ["Twenty is the one ledger of who was written to and what happened. A move not written there did not happen.", "Twenty هو السجل الوحيد لمن كُتب إليه وما جرى. والحركة غير المكتوبة فيه كأنها لم تكن."],
    ["If the write fails, it is kept and retried. The send is not repeated.", "إن فشلت الكتابة تُحفظ وتُعاد. ولا يُكرَّر الإرسال."],
    { issues: ["kun#338"] },
  ),
  "Workflows move the lead on": d(
    ["A stage change should set the next date by itself, so nobody has to remember.", "تغيّر المرحلة يجب أن يحدد الموعد التالي بنفسه فلا يضطر أحد للتذكر."],
    ["A workflow that fails leaves the lead where it was and shows in the stalled list.", "سير العمل الفاشل يترك العميل مكانه ويظهر في قائمة المتأخرين."],
    { issues: ["kun#338"] },
  ),
  "Ten sends are counted": d(
    ["Ten is the smallest batch that says something, and the soonest we can change the opener.", "عشرة أصغر دفعة تقول شيئاً، وأقرب وقت نغيّر فيه الافتتاحية."],
    ["Fewer than ten waits. A digest from three is a guess.", "ما دون العشرة ينتظر. والملخص من ثلاثة تخمين."],
    { issues: ["kun#376"] },
  ),
  "The digest reads the replies": d(
    ["The replies say what the numbers cannot: why someone stopped.", "الردود تقول ما لا تقوله الأرقام: لماذا توقف أحد."],
    ["Private text is masked before any model reads it, and the digest keeps no school's words.", "يُقنَّع النص الخاص قبل أن يقرأه أي نموذج، ولا يحتفظ الملخص بكلمات أي مدرسة."],
    { issues: ["kun#376", "D-20261212-loops-on-the-clock"] },
  ),
  "The funnel gets a new version": d(
    ["The funnel is a plain document. A new version is a copy with a few changes and a reason.", "القمع وثيقة بسيطة. والنسخة الجديدة نسخة بتغييرات قليلة وسبب."],
    ["A version that does worse over the next ten is rolled back.", "النسخة التي تسوء في العشرة التالية يُرجع عنها."],
    { issues: ["kun#376"] },
  ),
  "The next sends use it": d(
    ["The lesson is only worth something when it reaches the next message.", "الدرس لا قيمة له إلا إن وصل إلى الرسالة التالية."],
    ["Chats already open keep the version they started with.", "المحادثات المفتوحة تبقى بالنسخة التي بدأت بها."],
    { issues: ["kun#376"] },
  ),
}

export const OUTREACH_DETAILS = { order: OUTREACH_ORDER_DETAIL, draw: OUTREACH_DRAW_DETAIL, funnel: OUTREACH_FUNNEL_DETAIL, digest: OUTREACH_DIGEST_DETAIL }
