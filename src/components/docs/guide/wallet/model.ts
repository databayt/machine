// docs/guide/wallet/model — the first page: the model is in progress, whom we will ask one day, and the whole model as one chain.
// Every line about Dr. Khedr is from his own page (ratteb.com) and channel. He has not been asked yet, and the page says so.
import type { ChainData, Page, Station } from "../../config.ts"
import { T } from "../../stations/helpers.ts"

const st = (id: string, page: string, name: Station["name"], note: Station["note"], ...points: Station["points"]): Station => ({ id, page, name, note, points })

const CHAIN: ChainData = {
  stations: [
    st("work", "wallet-work", T("Work", "العمل"), T("Every work is recorded.", "كل عمل يُسجَّل."), T("Technical or not", "تقني أو غير تقني"), T("One GitHub issue each", "قضية واحدة على GitHub لكل عمل"), T("Points set before it starts", "النقاط تُحدَّد قبل البدء")),
    st("ledger", "wallet-ledger", T("Ledger", "السجل"), T("Keeps the proof.", "يحفظ الدليل."), T("One line per accepted task", "سطر لكل مهمة مقبولة"), T("Each line locks the one before", "كل سطر يقفل الذي قبله"), T("Anyone can check it", "يستطيع أي شخص فحصه")),
    st("coin", "wallet-coin", T("KunCoin", "كن كوين"), T("Counts what you deserve.", "تعدّ ما تستحقه."), T("One point is one coin", "النقطة الواحدة عملة واحدة"), T("Earned, never bought or sold", "تُكتسب ولا تُباع ولا تُشترى"), T("A share, not a price", "حصة وليست سعراً")),
    st("compassion", "wallet-compassion", T("Compassion", "التراحم"), T("Shares the first money.", "يقسم أول المال."), T("Equal parts for everyone", "أنصبة متساوية للجميع"), T("The lowest salary is met first", "أدنى راتب يكتمل أولاً"), T("The CEO's salary is met last", "راتب المدير التنفيذي يكتمل أخيراً")),
    st("contract", "wallet-contract", T("Contract", "العقد"), T("Shares what is left.", "يقسم ما تبقّى."), T("Starts when every salary is met", "يبدأ حين تكتمل كل الرواتب"), T("Pays by KunCoin", "يدفع حسب كن كوين"), T("Written as code, not running yet", "مكتوب كبرنامج ولم يعمل بعد")),
  ],
  feedback: { name: T("In the open", "في العلن"), note: T("What each month teaches changes the points of later work, never of past work.", "ما يعلّمه كل شهر يغيّر نقاط العمل اللاحق، لا العمل السابق."), from: 4, to: 0 },
}

export const MODEL: Page = {
  id: "wallet-model",
  parent: "wallet",
  title: T("Model", "النموذج"),
  heading: T("The model is in progress", "النموذج قيد الإعداد"),
  lead: T(
    "This is how we plan to share what we earn. It is not final. At the right time we will consult Dr. Mohamed Hossam Khedr. For now we follow the idea of compassionate contracts, العقود التراحمية, after Dr. Abdelwahab Elmessiri.",
    "هكذا نخطط لقسمة ما نكسبه. وهو ليس نهائياً. في الوقت المناسب سنستشير د. محمد حسام خضر. وإلى ذلك الحين نتبنّى فلسفة العقود التراحمية، أخذاً عن د. عبد الوهاب المسيري.",
  ),
  blocks: [
    {
      head: T("Whom we will consult", "من سنستشيره"),
      person: {
        photo: "/people/khedr.jpg",
        name: T("Dr. Mohamed Hossam Khedr", "د. محمد حسام خضر"),
        role: T("Consultant in management, governance and partnerships", "مستشار في الإدارة والحوكمة والشراكات"),
        lines: [
          T("He hosts Khedr W Business on YouTube and wrote the book رائد الأعمال Inside Out.", "يقدّم «خضر و بزنس» على يوتيوب، ومؤلف كتاب «رائد الأعمال Inside Out»."),
          T("He works on how partners divide a company, in agreement with Islamic law.", "يعمل على طرق تقسيم الحصص بين الشركاء بما يوافق الشريعة الإسلامية."),
          T("We have not consulted him yet. He has not seen or approved this model.", "لم نستشره بعد. ولم يطّلع على هذا النموذج ولم يوافق عليه."),
        ],
        links: [
          { text: T("Khedr W Business", "خضر و بزنس"), by: T("His YouTube channel", "قناته على يوتيوب"), url: "https://www.youtube.com/@khedrwb" },
          { text: T("About him", "عنه"), by: T("His own site", "موقعه"), url: "https://ratteb.com/mohamed-hossam-khedr-2" },
        ],
        credit: T("Photo: his YouTube channel", "الصورة: قناته على يوتيوب"),
      },
    },
    { head: T("The model as one chain", "النموذج كسلسلة واحدة"), chain: CHAIN },
    {
      head: T("Where it stands", "أين وصلنا"),
      items: [
        T("Works today: issues carry points, and the ledger can be checked by anyone.", "يعمل اليوم: القضايا تحمل نقاطها، والسجلّ يستطيع أي شخص فحصه."),
        T("Written and tested, not running: the smart contracts and KunCoin. They hold no money.", "مكتوب ومختبَر ولا يعمل بعد: العقود الذكية وكن كوين. وليس فيها أي مال."),
        T("Not yet: no money has been shared. The equal rounds start with the first money.", "ليس بعد: لم يُقسَم أي مال. وتبدأ الجولات المتساوية مع أول مال يصل."),
        T("Before anyone is paid by contract: the legal check for each country, and the team's own yes.", "قبل أن يُدفع لأحد بالعقد: المراجعة القانونية لكل بلد، وموافقة الفريق نفسه."),
      ],
    },
  ],
}
