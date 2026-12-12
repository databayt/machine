// docs/stations/department/marketing-brand — the Brand part of the Marketing folder: its card and its ready requests.
// Written from kun/departments/marketing/pack.json (subs.brand) and its formulas.
import type { Page } from "../../config.ts"
import { B, C, part, ready, S, T } from "../helpers.ts"

const ID = "order-department-marketing"
const P = `${ID}-brand`

export const MARKETING_BRAND: Page[] = [
  {
    id: P,
    parent: ID,
    title: T("Brand", "الهوية"),
    lead: T(
      "Brand keeps each brand's kit, voice and accounts in place on every platform, and keeps each Facebook Page connected with a live token. Social only posts to what Brand has wired.",
      "الهوية تُبقي لكل علامة أدواتها ونبرتها وحساباتها في مكانها على كل منصة، وتُبقي كل صفحة فيسبوك موصولة بتوكن حي. والسوشيال ميديا تنشر فقط على ما وصلته الهوية.",
    ),
    blocks: [
      {
        head: T("Ready requests", "طلبات جاهزة"),
        cards: [
          C(`${P}-connect`, "Link", "Connect or repair a brand's Page.", "اربط صفحة علامة أو أصلح ربطها."),
          C(`${P}-account`, "Globe", "Create or repair a brand's account on one platform.", "أنشئ حساب علامة على منصة، أو أصلحه."),
          C(`${P}-review`, "ChartColumn", "Which channels are wired, which tokens expire soon.", "أي القنوات موصولة، وأي التوكنات تنتهي قريباً."),
        ],
      },
      ...part({
        owns: [
          T("The brand kit and voice.", "هوية العلامة ونبرتها."),
          T("The account map and the handles of every brand.", "خريطة الحسابات وأسماء المستخدمين لكل علامة."),
          T("The Page tokens and the platform connections.", "توكنات الصفحات وربط المنصات."),
        ],
        not: [
          T("Posting to a connected account is Social's.", "النشر على حساب موصول للسوشيال ميديا."),
          T("Writing a post in the brand's voice is Content's.", "كتابة منشور بنبرة العلامة للمحتوى."),
        ],
        numbers: [
          T("The result: brands with every channel wired.", "النتيجة: العلامات الموصولة كل قنواتها."),
          T("The lead: tokens that expire within 30 days.", "المؤشر السابق: التوكنات التي تنتهي خلال 30 يوماً."),
        ],
        runs: [
          T("Twice a day: the token canary probes every wired Page and warns before a token or its grant expires.", "مرتين في اليوم: يفحص كاشف التوكنات كل صفحة موصولة وينبّه قبل أن ينتهي توكن أو إذنه."),
          T("Every Friday: the brand line of the marketing review.", "كل جمعة: سطر الهوية في مراجعة التسويق."),
        ],
        menu: [
          T("New: start a request for one brand.", "جديد: ابدأ طلباً لعلامة واحدة."),
          T("Jobs: the token canary, with a button to run it now.", "المهام: كاشف التوكنات، مع زر لتشغيله الآن."),
        ],
      }),
      {
        head: T("Gates", "البوابات"),
        items: [
          T("A CAPTCHA, a phone code or a selfie check goes to a person.", "اختبار CAPTCHA أو رمز الهاتف أو التحقق بصورة شخصية يذهب إلى شخص."),
          T("A test post to prove a connection waits for the owner's yes.", "منشور الاختبار لإثبات الربط ينتظر موافقة المالك."),
          T("Tokens and recovery codes stay in the Keychain, never in a message or a file.", "التوكنات ورموز الاسترداد تبقى في Keychain، لا في رسالة ولا في ملف."),
        ],
      },
    ],
  },
  ready(P, "connect", T("Connect a Page", "اربط صفحة فيسبوك"), T("For a brand's Facebook Page that is new, or whose connection is broken.", "لصفحة فيسبوك جديدة لعلامة، أو انقطع ربطها."), {
    flow: [
      S("start", "You choose the brand", "تختار العلامة"),
      S("step", "It checks the Page, the token and the permissions", "يفحص الصفحة والتوكن والصلاحيات"),
      S("ask", "Does a person need to sign in or approve a dialog?", "هل على شخص تسجيل الدخول أو الموافقة على نافذة؟", undefined, undefined, [
        B("no", "لا", [S("step", "It repairs what it can", "يصلح ما يستطيع")]),
        B("yes", "نعم", [S("step", "It stops and tells you exactly what to do, then checks again", "يتوقف ويخبرك بما تفعله بالضبط، ثم يفحص ثانية")]),
      ]),
      S("end", "You get the state: connected, expired or missing a permission, and the date the token runs out", "تصلك الحالة: متصل أو منتهٍ أو ناقص صلاحية، وتاريخ انتهاء التوكن"),
    ],
    say: [T("“Connect a Facebook Page”", "«اربط صفحة فيسبوك»"), T("“Facebook token expired”", "«انتهى توكن فيسبوك»")],
    needs: [T("The brand: Balqalam, Mkan or Databayt. Balqalam if you do not choose.", "العلامة: Balqalam أو Mkan أو Databayt. وBalqalam إن لم تختر.")],
    rules: [
      T("It is connection work, not content.", "هو عمل ربط، لا محتوى."),
      T("A token or a key is never printed. They stay in the Keychain.", "لا يُطبع توكن ولا مفتاح أبداً. تبقى في Keychain."),
      T("It posts nothing to test the connection unless you say yes.", "لا ينشر شيئاً لاختبار الربط ما لم توافق."),
    ],
  }),
  ready(P, "account", T("Brand account", "حساب العلامة"), T("For creating or repairing a brand's account on one platform.", "لإنشاء حساب علامة على منصة واحدة أو إصلاحه."), {
    flow: [
      S("start", "You choose the brand and the platform", "تختار العلامة والمنصة"),
      S("step", "It checks whether the account exists and is in the brand's voice", "يفحص هل الحساب موجود وبنبرة العلامة"),
      S("ask", "Does a person need to solve a CAPTCHA or enter a code?", "هل على شخص حل اختبار CAPTCHA أو إدخال رمز؟", undefined, undefined, [
        B("no", "لا", [S("step", "It creates or repairs the account and fills the profile from the brand kit", "ينشئ الحساب أو يصلحه ويملأ الملف من هوية العلامة")]),
        B("yes", "نعم", [S("step", "It stops and tells you exactly what to do, then checks again", "يتوقف ويخبرك بما تفعله بالضبط، ثم يفحص ثانية")]),
      ]),
      S("end", "You get the state of the account on that platform", "تصلك حالة الحساب على تلك المنصة"),
    ],
    say: [T("“Create the brand's account”", "«أنشئ حساب العلامة»"), T("“Fix the brand profile”", "«أصلح ملف العلامة»")],
    needs: [
      T("The brand: Balqalam, Mkan or Databayt. Balqalam if you do not choose.", "العلامة: Balqalam أو Mkan أو Databayt. وBalqalam إن لم تختر."),
      T(
        "The platform, one at a time: Instagram, LinkedIn, TikTok, X, YouTube, Snapchat or WhatsApp Business. Instagram if you do not choose.",
        "المنصة، واحدة في كل مرة: Instagram أو LinkedIn أو TikTok أو X أو YouTube أو Snapchat أو WhatsApp Business. وInstagram إن لم تختر.",
      ),
    ],
    rules: [
      T("One platform per brand per day.", "منصة واحدة لكل علامة في اليوم."),
      T("A CAPTCHA or a code goes to a person. It is never worked around.", "الـCAPTCHA والرمز يذهبان إلى شخص. ولا يُلتفّ عليهما."),
      T("A password or a key is never printed. They stay in the Keychain.", "لا تُطبع كلمة مرور ولا مفتاح أبداً. تبقى في Keychain."),
    ],
  }),
  ready(P, "review", T("Channels and tokens", "القنوات والتوكنات"), T("For the brand line of the Friday review: which brands have every channel wired, and which tokens expire within 30 days.", "لسطر الهوية في مراجعة الجمعة: أي العلامات موصولة كل قنواتها، وأي التوكنات تنتهي خلال 30 يوماً."), {
    flow: [
      S("start", "You ask, or Friday's review asks", "تسأل أنت، أو تسأل مراجعة الجمعة"),
      S("step", "It reads the latest run of the token canary", "يقرأ آخر تشغيل لكاشف التوكنات"),
      S("step", "It checks each brand's channels against the account map", "يطابق قنوات كل علامة مع خريطة الحسابات"),
      S("ask", "Does a token or its grant run out within 30 days?", "هل ينتهي توكن أو إذنه خلال 30 يوماً؟", undefined, undefined, [
        B("no", "لا", [S("step", "The channel counts as wired", "تُحسب القناة موصولة")]),
        B("yes", "نعم", [S("step", "It puts the channel on the list, with its date", "يضع القناة في القائمة مع تاريخها")]),
      ]),
      S("end", "Two numbers, a table of brand against channel, and the one connection to fix first", "رقمان، وجدول العلامات مقابل القنوات، والربط الواحد الذي يُصلح أولاً"),
    ],
    say: [T("“Are the brand pages connected?”", "«هل صفحات العلامات موصولة؟»"), T("“Which tokens expire soon?”", "«أي التوكنات تنتهي قريباً؟»")],
    needs: [T("Nothing. It reads the canary and the account map.", "لا شيء. يقرأ الكاشف وخريطة الحسابات.")],
    rules: [
      T("Read only: it connects nothing, renews nothing and posts nothing.", "قراءة فقط: لا يربط شيئاً ولا يجدّد شيئاً ولا ينشر شيئاً."),
      T("A token is never printed: only the brand, the channel and the dates.", "لا يُطبع توكن أبداً: العلامة والقناة والتواريخ فقط."),
      T("A repair goes to Connect a Page, a missing account to Brand account.", "الإصلاح يذهب إلى «اربط صفحة فيسبوك»، والحساب الناقص إلى «حساب العلامة»."),
    ],
  }),
]
