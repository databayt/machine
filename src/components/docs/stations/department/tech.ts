// docs/stations/department/tech — the Tech folder: its five parts and their ready requests.
// Written from kun/departments/tech/pack.json and its formulas.
import type { Page } from "../../config.ts"
import { B, C, ready, S, T } from "../helpers.ts"

const ID = "order-department-tech"

export const TECH: Page[] = [
  {
    id: ID,
    parent: "order-department",
    title: T("Tech", "التقنية"),
    lead: T("Tech builds the products, checks them, ships them and watches them live.", "التقنية تبني المنتجات وتفحصها وتنشرها وتراقبها وهي تعمل."),
    blocks: [
      {
        head: T("Inside Tech", "داخل التقنية"),
        cards: [
          C(`${ID}-web`, "Globe", "Pages and flows on the web products.", "صفحات منتجات الويب ومساراتها."),
          C(`${ID}-mobile`, "Smartphone", "The Android and iOS apps.", "تطبيقات أندرويد وiOS."),
          C(`${ID}-desktop`, "Monitor", "The Kun desktop app and its releases.", "تطبيق كن لسطح المكتب وإصداراته."),
          C(`${ID}-infra`, "Server", "Hosting, deploys and health.", "الاستضافة والنشر والسلامة."),
          C(`${ID}-quality`, "BadgeCheck", "The quality pass before a block ships.", "فحص الجودة قبل نشر البلوك."),
          C(`${ID}-plan`, "Wrench", "Plan any new engineering work.", "خطّط لأي عمل هندسي جديد."),
          C(`${ID}-pickup`, "Inbox", "Do a work order given to you.", "نفّذ أمر عمل أُسند إليك."),
        ],
      },
      {
        head: T("Always true here", "ما يسري هنا دائماً"),
        items: [
          T("Work goes straight to main, after a green check.", "يذهب العمل مباشرة إلى main بعد فحص ناجح."),
          T("Nobody force-pushes main or resets a database.", "لا أحد يدفع بالقوة إلى main ولا يمسح قاعدة بيانات."),
          T("A deploy counts only once it is seen working live.", "لا يُحسب النشر إلا بعد رؤيته يعمل فعلياً."),
          T("Secrets stay in the Keychain. They are never printed or committed.", "تبقى الأسرار في Keychain. لا تُطبع ولا تُودَع أبداً."),
        ],
      },
      {
        head: T("Where it works", "أين يعمل"),
        items: [
          T("Repos: kun, hogwarts, codebase and mkan.", "المستودعات: kun وhogwarts وcodebase وmkan."),
          T("Its data is private: only Claude, with your own sign-in.", "بياناته خاصة: Claude وحده، وبتسجيل دخولك أنت."),
        ],
      },
    ],
  },
  {
    id: `${ID}-web`,
    parent: ID,
    title: T("Web", "الويب"),
    lead: T("Web takes care of what people open in a browser. Tech opens on this part.", "الويب يعتني بما يفتحه الناس في المتصفح. وتفتح التقنية على هذا الجزء."),
    blocks: [
      {
        head: T("Ready requests", "طلبات جاهزة"),
        cards: [
          C(`${ID}-web-fix`, "Bug", "Something on a page does not work.", "شيء في صفحة لا يعمل."),
          C(`${ID}-web-build`, "LayoutTemplate", "A new page, form or table.", "صفحة أو نموذج أو جدول جديد."),
        ],
      },
      { head: T("Where it works", "أين يعمل"), items: [T("Repos: hogwarts, codebase and mkan.", "المستودعات: hogwarts وcodebase وmkan.")] },
    ],
  },
  ready(`${ID}-web`, "fix", T("Fix a broken page", "أصلح صفحة معطلة"), T("For a page or a flow that is broken on a web product.", "لصفحة أو مسار معطل في منتج ويب."), {
    flow: [
      S("start", "You name the page and what fails", "تسمّي الصفحة وما يفشل فيها"),
      S("step", "It makes the problem happen again", "يعيد إحداث المشكلة"),
      S("step", "It finds the root cause", "يجد السبب الجذري"),
      S("step", "It makes the smallest fix that removes the cause", "يجري أصغر إصلاح يزيل السبب"),
      S("step", "It commits the fix and checks the page live", "يودع الإصلاح ويفحص الصفحة وهي تعمل"),
      S("end", "You get the cause in one line, with the proof", "تصلك العلة في سطر واحد، مع الدليل"),
    ],
    say: [T("“Fix the page”", "«أصلح الصفحة»"), T("“The page is not loading”", "«الصفحة لا تفتح»")],
    needs: [T("The page: a link or a path.", "الصفحة: رابط أو مسار."), T("What fails: the error, the steps, who saw it.", "ما يفشل: الخطأ والخطوات ومن رآه."), T("The repo, hogwarts if you do not choose.", "المستودع، وهو hogwarts إن لم تختر.")],
    rules: [T("No fix before the cause is known.", "لا إصلاح قبل معرفة السبب."), T("It does not rewrite the page.", "لا يعيد كتابة الصفحة."), T("Each school's data stays separate.", "تبقى بيانات كل مدرسة منفصلة.")],
  }),
  ready(`${ID}-web`, "build", T("Build a page", "ابنِ صفحة"), T("For a new page, form or table on a web product.", "لصفحة أو نموذج أو جدول جديد في منتج ويب."), {
    flow: [
      S("start", "You say what the page is for", "تقول ما الغرض من الصفحة"),
      S("ask", "Is there a page to copy the pattern from?", "هل توجد صفحة يُنقل عنها النمط؟", undefined, undefined, [
        B("no", "لا", [S("step", "It looks in codebase, our reference repo", "يبحث في codebase، مستودعنا المرجعي")]),
        B("yes", "نعم", [S("step", "It follows that page", "يتبع تلك الصفحة")]),
      ]),
      S("step", "It builds the page in Arabic and English", "يبني الصفحة بالعربية والإنجليزية"),
      S("end", "The page is on main, with screenshots of both languages", "الصفحة على main، مع لقطات باللغتين"),
    ],
    say: [T("“Build a page”", "«ابنِ صفحة»"), T("“Add a form”", "«أضف نموذجاً»")],
    needs: [T("The page, and what a person does on it.", "الصفحة، وما يفعله الشخص فيها."), T("A page to copy, if there is one.", "صفحة يُنقل عنها، إن وُجدت."), T("The repo, hogwarts if you do not choose.", "المستودع، وهو hogwarts إن لم تختر.")],
    rules: [T("It uses the components we already have.", "يستخدم المكونات الموجودة لدينا."), T("Text comes from the dictionaries, never typed into the page.", "النص من القواميس، ولا يُكتب داخل الصفحة."), T("It is shown at desktop and phone width.", "يُعرض بعرض الحاسوب والهاتف.")],
  }),
  {
    id: `${ID}-mobile`,
    parent: ID,
    title: T("Mobile", "الجوال"),
    lead: T("Mobile takes care of the apps. They show the web pages, so a fix often belongs on the web side.", "الجوال يعتني بالتطبيقات. وهي تعرض صفحات الويب، فكثيراً ما يكون الإصلاح في جهة الويب."),
    blocks: [
      {
        head: T("Ready requests", "طلبات جاهزة"),
        cards: [
          C(`${ID}-mobile-fix`, "Smartphone", "The app crashes or misbehaves.", "التطبيق يتوقف أو يتصرف بشكل خاطئ."),
          C(`${ID}-mobile-release`, "PackageCheck", "A new build, up to the store's door.", "نسخة جديدة، حتى باب المتجر."),
        ],
      },
      { head: T("Where it works", "أين يعمل"), items: [T("Repos: hogwarts and mkan.", "المستودعات: hogwarts وmkan.")] },
    ],
  },
  ready(`${ID}-mobile`, "fix", T("Fix the mobile app", "أصلح تطبيق الجوال"), T("For an Android or iOS app, or an installed web app, that misbehaves.", "لتطبيق أندرويد أو iOS أو تطبيق ويب مثبّت لا يعمل كما يجب."), {
    flow: [
      S("start", "You say what fails, and on which device", "تقول ما يفشل، وعلى أي جهاز"),
      S("step", "It makes the problem happen on that platform", "يعيد إحداث المشكلة على تلك المنصة"),
      S("ask", "Is the cause in the web page?", "هل السبب في صفحة الويب؟", undefined, undefined, [
        B("no", "لا", [S("step", "It fixes the app itself", "يصلح التطبيق نفسه")]),
        B("yes", "نعم", [S("step", "It fixes the web page", "يصلح صفحة الويب")]),
      ]),
      S("end", "You see it working, in a screenshot or a short recording", "تراه يعمل، في لقطة أو تسجيل قصير"),
    ],
    say: [T("“The app crashes”", "«التطبيق يتوقف»"), T("“Fix the mobile app”", "«أصلح التطبيق»")],
    needs: [T("What fails, the device and the app version.", "ما يفشل، والجهاز، وإصدار التطبيق."), T("The platform: Android, iOS or the installed web app.", "المنصة: أندرويد أو iOS أو تطبيق الويب المثبّت.")],
    rules: [T("It tests on the platform you named first.", "يختبر أولاً على المنصة التي سمّيتها."), T("It releases nothing. A new build in a store waits for the owner's yes.", "لا ينشر شيئاً. فالنسخة الجديدة في المتجر تنتظر موافقة المالك.")],
  }),
  ready(`${ID}-mobile`, "release", T("Release an app", "أصدر تطبيقاً"), T("For when a new build of the mobile app is due.", "حين يحين موعد نسخة جديدة من تطبيق الجوال."), {
    flow: [
      S("start", "You name the platform and the version", "تسمّي المنصة والإصدار"),
      S("step", "It raises the version and the build number", "يرفع رقم الإصدار ورقم البناء"),
      S("step", "It builds the app from main and signs it", "يبني التطبيق من main ويوقّعه"),
      S("step", "It checks the build", "يفحص النسخة"),
      S("end", "It stops before the store, and the owner decides", "يتوقف قبل المتجر، ويقرر المالك"),
    ],
    say: [T("“Release the app”", "«إصدار التطبيق»"), T("“New app version”", "«نسخة جديدة من التطبيق»")],
    needs: [T("The platform: Android or iOS.", "المنصة: أندرويد أو iOS."), T("The version, or just “next”.", "الإصدار، أو «التالي» فقط.")],
    rules: [T("It never publishes to a store by itself.", "لا ينشر في متجر من تلقاء نفسه أبداً."), T("The signing keys stay in the Keychain.", "تبقى مفاتيح التوقيع في Keychain.")],
  }),
  {
    id: `${ID}-desktop`,
    parent: ID,
    title: T("Desktop", "تطبيق سطح المكتب"),
    lead: T("Desktop takes care of the Kun app on the Mac, Windows and Linux.", "تطبيق سطح المكتب يعتني بتطبيق كن على ماك وويندوز ولينكس."),
    blocks: [
      {
        head: T("Ready requests", "طلبات جاهزة"),
        cards: [C(`${ID}-desktop-release`, "PackageCheck", "A new build of the Kun app.", "نسخة جديدة من تطبيق كن.")],
      },
      { head: T("Where it works", "أين يعمل"), items: [T("Repo: machine.", "المستودع: machine.")] },
    ],
  },
  ready(`${ID}-desktop`, "release", T("Release the Kun app", "أصدر تطبيق كن"), T("For when a new build of the Kun desktop app is due.", "حين يحين موعد نسخة جديدة من تطبيق كن لسطح المكتب."), {
    flow: [
      S("start", "You give the version, or just “next”", "تعطي الإصدار، أو «التالي» فقط"),
      S("step", "It runs the Rust tests and the front-end checks", "يشغّل اختبارات Rust وفحوص الواجهة"),
      S("ask", "Is every check green?", "هل كل الفحوص سليمة؟", undefined, undefined, [
        B("no", "لا", [S("fail", "Blocked, with the first check that failed", "محجوب، مع أول فحص فشل")]),
        B("yes", "نعم", [S("step", "It builds each platform and writes the release notes", "يبني كل منصة ويكتب ملاحظات الإصدار")]),
      ]),
      S("end", "You get the one line to publish, and the release is watched after it goes out", "يصلك السطر الواحد للنشر، ويُراقَب الإصدار بعد خروجه"),
    ],
    say: [T("“Release the Kun app”", "«أصدر تطبيق كن»"), T("“New desktop version”", "«نسخة جديدة لسطح المكتب»")],
    needs: [T("The version, or just “next”.", "الإصدار، أو «التالي» فقط."), T("The repo, machine if you do not choose.", "المستودع، وهو machine إن لم تختر.")],
    rules: [
      T("A red check blocks the release.", "الفحص الأحمر يحجب الإصدار."),
      T("It keeps the stable signing certificate and never makes a new one.", "يحتفظ بشهادة التوقيع الثابتة ولا ينشئ شهادة جديدة."),
      T("Publishing, and any update that reaches teammates, waits for the owner's yes.", "النشر وأي تحديث يصل إلى الزملاء ينتظران موافقة المالك."),
    ],
  }),
  {
    id: `${ID}-infra`,
    parent: ID,
    title: T("Infrastructure", "البنية التحتية"),
    lead: T("Infrastructure keeps the products online: Cloudflare, domains and deploys.", "البنية التحتية تُبقي المنتجات متاحة: Cloudflare والنطاقات والنشر."),
    blocks: [
      { head: T("Ready requests", "طلبات جاهزة"), cards: [C(`${ID}-infra-check`, "ShieldCheck", "Is a repo ready to ship?", "هل المستودع جاهز للنشر؟")] },
      { head: T("Where it works", "أين يعمل"), items: [T("Repo: kun.", "المستودع: kun."), T("Its skills: ship, watch, deploy and cloudflare.", "مهاراته: ship وwatch وdeploy وcloudflare.")] },
    ],
  },
  ready(`${ID}-infra`, "check", T("Is it green?", "هل هو سليم؟"), T("The last check before a repo ships.", "آخر فحص قبل نشر المستودع."), {
    flow: [
      S("start", "You name the repo", "تسمّي المستودع"),
      S("step", "It checks the types, builds it and runs the tests", "يفحص الأنواع ويبنيه ويشغّل الاختبارات"),
      S("ask", "Did everything pass?", "هل نجح كل شيء؟", undefined, undefined, [
        B("no", "لا", [S("fail", "Blocked, with the first command that failed", "محجوب، مع أول أمر فشل")]),
        B("yes", "نعم", [S("end", "Ready to ship", "جاهز للنشر")]),
      ]),
    ],
    say: [T("“Is it green?”", "«هل هو سليم؟»"), T("“Ready to ship?”", "«افحص قبل الشحن»")],
    needs: [T("The repo, hogwarts if you do not choose.", "المستودع، وهو hogwarts إن لم تختر.")],
    rules: [T("It fixes only small mechanical errors. Anything larger becomes an issue.", "يصلح الأخطاء الآلية الصغيرة فقط. وما هو أكبر يصبح قضية."), T("It never commits.", "لا يودع شيئاً أبداً.")],
  }),
  {
    id: `${ID}-quality`,
    parent: ID,
    title: T("Quality", "ضمان الجودة"),
    lead: T("Quality checks a block or a page before it ships, and says ready or blocked.", "ضمان الجودة يفحص بلوكاً أو صفحة قبل نشرها، ويقول جاهز أو محجوب."),
    blocks: [
      { head: T("Ready requests", "طلبات جاهزة"), cards: [C(`${ID}-quality-run`, "BadgeCheck", "A quality pass on a block or a page.", "فحص جودة لبلوك أو صفحة.")] },
      { head: T("Where it works", "أين يعمل"), items: [T("Repos: hogwarts, codebase and mkan.", "المستودعات: hogwarts وcodebase وmkan.")] },
    ],
  },
  ready(`${ID}-quality`, "run", T("Run the quality pass", "شغّل فحص الجودة"), T("For a block or a page that needs checking before it ships.", "لبلوك أو صفحة تحتاج فحصاً قبل النشر."), {
    flow: [
      S("start", "You name the block, or a page path", "تسمّي البلوك أو مسار الصفحة"),
      S("step", "It finds the problems and verifies each one", "يجد المشاكل ويتحقق من كل واحدة"),
      S("step", "It fixes only the safe ones and runs the checks and tests", "يصلح الآمن منها فقط ويشغّل الفحوص والاختبارات"),
      S("step", "It scans for security problems", "يفحص المشاكل الأمنية"),
      S("end", "Ready or blocked, with the proof, and one issue for what a person must sign off", "جاهز أو محجوب، مع الدليل، وقضية واحدة لما يلزم أن يوقّعه شخص"),
    ],
    say: [T("“Run the quality pass”", "«شغّل فحص الجودة»"), T("“Is this block ready?”", "«هل هذا البلوك جاهز؟»")],
    needs: [T("The block name, or a page path starting with /.", "اسم البلوك، أو مسار صفحة يبدأ بـ /."), T("The repo, hogwarts if you do not choose.", "المستودع، وهو hogwarts إن لم تختر.")],
    rules: [
      T("It verifies a problem before it fixes it.", "يتحقق من المشكلة قبل أن يصلحها."),
      T("The pass never approves its own result: what is left waits for a person.", "الفحص لا يعتمد نتيجته بنفسه: وما بقي ينتظر شخصاً."),
      T("It never touches production data.", "لا يمسّ بيانات الإنتاج أبداً."),
    ],
  }),
  ready(ID, "plan", T("Plan a job", "خطّط لمهمة"), T("For new work in any part of Tech. You get a plan first, and nothing changes until you agree.", "لعمل جديد في أي جزء من التقنية. تصلك خطة أولاً، ولا يتغير شيء حتى توافق."), {
    flow: [
      S("start", "You pick the kind: bug, feature, QA, deploy, speed or security", "تختار النوع: خطأ أو ميزة أو جودة أو نشر أو سرعة أو أمان"),
      S("step", "It reads the repo and changes nothing", "يقرأ المستودع ولا يغيّر شيئاً"),
      S("step", "It asks you three questions at most", "يسألك ثلاثة أسئلة على الأكثر"),
      S("step", "It writes a short plan, with every action that needs your yes", "يكتب خطة قصيرة، فيها كل فعل يحتاج موافقتك"),
      S("end", "It asks whether to start, and waits", "يسأل هل يبدأ، وينتظر"),
    ],
    say: [T("“Build a feature”", "«ابنِ ميزة»"), T("“Fix a bug”", "«أصلح خطأ»")],
    needs: [T("The kind of job.", "نوع المهمة."), T("What it is about, if you like.", "موضوعها، إن أردت."), T("For a deploy: preview or production.", "للنشر: معاينة أو إنتاج.")],
    rules: [T("Plan only: no edit, no commit, no deploy.", "خطة فقط: لا تعديل ولا إيداع ولا نشر.")],
  }),
  ready(ID, "pickup", T("My work order", "أمر عملي"), T("For a work order on GitHub that is assigned to you.", "لأمر عمل على GitHub أُسند إليك."), {
    flow: [
      S("start", "You give the link of the order", "تعطي رابط الأمر"),
      S("step", "It reads the order and claims it", "يقرأ الأمر ويستلمه"),
      S("step", "It does the work and checks it", "ينجز العمل ويفحصه"),
      S("end", "It replies on the issue: what is done, and what is left", "يرد على القضية: ما تم وما بقي"),
    ],
    say: [T("“Start the tech order”", "«ابدأ طلب التقنية»")],
    needs: [T("The link of the issue.", "رابط القضية.")],
    rules: [T("It does only what the order says.", "ينفّذ ما يقوله الأمر فقط."), T("If it is blocked, it says so on the issue.", "إن تعذّر العمل، يقول ذلك على القضية.")],
  }),
]
