// docs/stations/department/video-script - the Video folder's script part: the writing stages, their work orders and the script gate.
// Written from kun/departments/video/pack.json (sub `script`) and its formulas. Reached by address only: its name is an ordinary word.
import type { Page } from "../../config.ts"
import { C, ready, S, T } from "../helpers.ts"
import { ID, ONE_PIECE, ONE_STAGE, LOCKED, SUBMIT } from "./video-phrases.ts"

const SC = `${ID}-script`

export const VIDEO_SCRIPT: Page[] = [
  {
    id: SC,
    parent: ID,
    title: T("Script", "السكربت"),
    lead: T("Script writes the words of a film before any heavy stage runs: the research, the brief, the script and the shot list, and it walks you through the script gate.", "السكربت يكتب كلمات الفيلم قبل أن تعمل أي مرحلة ثقيلة: البحث والملخص والسكربت وقائمة اللقطات، ويرافقك في بوابة السكربت."),
    blocks: [
      {
        head: T("Ready requests", "طلبات جاهزة"),
        cards: [
          C(`${SC}-research`, "Search", "What the product really does, and which claims are safe.", "ما يفعله المنتج فعلاً، وأي الادعاءات آمنة."),
          C(`${SC}-brief`, "FileText", "The creative brief every later stage follows.", "الملخص الإبداعي الذي تتبعه كل مرحلة لاحقة."),
          C(`${SC}-write`, "ScrollText", "Write the film's script, ready for your sign-off.", "اكتب سكربت الفيلم، جاهزاً لتوقيعك."),
          C(`${SC}-storyboard`, "ListChecks", "Turn the signed script into the shot list.", "حوّل السكربت الموقَّع إلى قائمة اللقطات."),
          C(`${SC}-gate`, "BadgeCheck", "Be walked through the script gate.", "رافقني عبر بوابة السكربت."),
          C(`${SC}-only`, "PenLine", "Only a 60-second script, no film behind it.", "سكربت من ٦٠ ثانية فقط، دون فيلم خلفه."),
          C(`${SC}-order`, "Inbox", "Hand the script of a piece to one person.", "أسند سكربت قطعة إلى شخص واحد."),
          C(`${SC}-orderboard`, "Inbox", "Hand the shot list to one person.", "أسند قائمة اللقطات إلى شخص واحد."),
          C(`${SC}-waiting`, "Hourglass", "Which films wait for a script.", "أي الأفلام تنتظر سكربتاً."),
        ],
      },
      {
        head: T("How to reach it", "كيف تصل إليه"),
        items: [
          T("Script is an ordinary word, so it is reached by address only: “script” alone, or “script: the intro film”. Its own phrases, such as “video script”, work anywhere.", "السكربت كلمة عادية، فلا يُستدعى إلا بالعنوان: «السكربت» وحده، أو «السكربت، اكتب المقدمة». وعباراته الخاصة، مثل «سكربت فيديو»، تعمل من أي مكان."),
        ],
      },
      {
        head: T("Always true here", "ما يسري هنا دائماً"),
        items: [
          T("The script gate waits for your yes before any visual, audio, edit or render stage runs. The approve command is yours to run.", "بوابة السكربت تنتظر موافقتك قبل أن تعمل أي مرحلة للصورة أو الصوت أو المونتاج أو الإخراج. وأمر الاعتماد لك أنت."),
          T("The narration audio is Voiceover, the film's plan and the other gates are Production, and a social post's caption is Marketing.", "الصوت المسجَّل من شأن التعليق الصوتي، وخطة الفيلم والبوابات الأخرى من شأن الإنتاج، ونص المنشور الاجتماعي من شأن التسويق."),
        ],
      },
    ],
  },
  ready(SC, "research", T("Research stage", "مرحلة البحث"), T("For the product research of a film: what the product really does, what the viewer already believes and which claims are safe.", "لبحث المنتج في فيلم: ما يفعله المنتج فعلاً وما يعتقده المشاهد أصلاً وأي الادعاءات آمنة."), {
    flow: [
      S("start", "You ask for the research stage of an open film", "تطلب مرحلة البحث لفيلم مفتوح"),
      S("step", "It reads the film's request, the product docs and the real captures", "يقرأ طلب الفيلم ووثائق المنتج واللقطات الحقيقية"),
      S("step", "It writes the research, each claim with its source", "يكتب البحث، ولكل ادعاء مصدره"),
      S("end", "The research file, recorded on the film, and it stops", "ملف البحث، مسجَّلاً على الفيلم، ثم يتوقف"),
    ],
    say: [T("“Research stage”", "«مرحلة البحث»"), T("“Product research”", "«بحث المنتج»")],
    needs: [T("The film. If you have only one open, nothing.", "الفيلم. وإن كان لديك فيلم مفتوح واحد فلا شيء."), T("The brand and the audience, if the film does not say.", "العلامة والجمهور، إن لم يقلهما الفيلم.")],
    rules: [
      T("Claims come only from real captures or the product docs, each marked with its source.", "الادعاءات من لقطات حقيقية أو وثائق المنتج فقط، وكل ادعاء مُعلَّم بمصدره."),
      T("Competitor and reference material is read, never copied.", "مواد المنافسين والمراجع تُقرأ ولا تُنسخ."),
      ONE_STAGE,
      LOCKED,
    ],
  }),
  ready(SC, "brief", T("Creative brief", "الملخص الإبداعي"), T("For the brief that the script and every later stage follow.", "لملخص تتبعه كل مرحلة لاحقة بدءاً بالسكربت."), {
    flow: [
      S("start", "You ask for the brief stage of an open film", "تطلب مرحلة الملخص لفيلم مفتوح"),
      S("step", "It reads the research and the brand kit", "يقرأ البحث وهوية العلامة"),
      S("step", "It writes the one message, the viewer and what they do after, the structure and the tone", "يكتب الرسالة الواحدة والمشاهد وما يفعله بعدها والبنية والنبرة"),
      S("step", "It lists what must and must not be shown, and the versions with price and currency", "يسرد ما يجب إظهاره وما يُمنع، والنسخ مع السعر والعملة"),
      S("end", "The brief file, recorded on the film, and it stops", "ملف الملخص، مسجَّلاً على الفيلم، ثم يتوقف"),
    ],
    say: [T("“Brief stage”", "«مرحلة الملخص»"), T("“Creative brief”", "«الملخص الإبداعي»")],
    needs: [T("The film.", "الفيلم."), T("Who it is for, what the viewer should do after, where it goes and its length: asked only if the film does not say.", "لمن هو، وماذا يفعل المشاهد بعده، ووجهته، ومدته: وتُسأل فقط إن لم يقلها الفيلم.")],
    rules: [
      T("One message and one call to action. Anything that does not serve the goal is cut.", "رسالة واحدة ودعوة واحدة إلى الإجراء. وما لا يخدم الهدف يُحذف."),
      T("The tone comes from the brand kit, and the viewer sees the brand name exactly as written there.", "النبرة من هوية العلامة، ويرى المشاهد اسم العلامة كما كُتب فيها تماماً."),
      ONE_STAGE,
      LOCKED,
    ],
  }),
  ready(SC, "write", T("Film script", "سكربت الفيلم"), T("For the script of a film, written from the approved brief and ready for your sign-off.", "لسكربت فيلم يُكتب من الملخص المعتمد، جاهزاً لتوقيعك."), {
    flow: [
      S("start", "You ask for the script stage of an open film", "تطلب مرحلة السكربت لفيلم مفتوح"),
      S("step", "It reads the brief and the research", "يقرأ الملخص والبحث"),
      S("step", "It writes the script for the ear, in the version's language and dialect", "يكتب السكربت للأذن، بلغة النسخة ولهجتها"),
      S("step", "It makes the script a shared document, so the team can comment", "يجعل السكربت مستنداً مشتركاً ليعلّق الفريق"),
      S("end", "It tells you the script is ready and shows the command that signs it, then stops at the script gate", "يخبرك أن السكربت جاهز ويعرض الأمر الذي يوقّعه، ثم يتوقف عند بوابة السكربت"),
    ],
    say: [T("“Script stage”", "«مرحلة السكربت»"), T("“Write the film script”", "«اكتب سكربت الفيلم»")],
    needs: [T("The film.", "الفيلم."), T("The version: market, language and dialect, if the film does not say.", "النسخة: السوق واللغة واللهجة، إن لم يقلها الفيلم.")],
    rules: [
      T("Short sentences, in the market's dialect, with numbers and currency as the viewer says them.", "جمل قصيرة، بلهجة السوق، وبالأرقام والعملة كما ينطقها المشاهد."),
      T("Each scene says what is shown and whether it is a real capture or an illustrative generated scene.", "كل مشهد يقول ما يُعرض وهل هو لقطة حقيقية أم مشهد مولَّد توضيحي."),
      T("The cast is named before the first beat, and every person stays the same in every beat.", "يُسمّى الأشخاص قبل أول لحظة، ويبقى كل شخص كما هو في كل اللحظات."),
      T("It never signs the script gate: the sign-off is your command.", "لا يوقّع بوابة السكربت أبداً: فالتوقيع أمرك أنت."),
      ONE_STAGE,
      LOCKED,
    ],
  }),
  ready(SC, "storyboard", T("Storyboard", "القصة المصورة"), T("For the shot list of a film: every scene with its source, timing and words, made from the approved script.", "لقائمة لقطات الفيلم: كل مشهد بمصدره وتوقيته وكلماته، من السكربت المعتمد."), {
    flow: [
      S("start", "You ask for the storyboard stage of an open film", "تطلب مرحلة القصة المصورة لفيلم مفتوح"),
      S("step", "It checks that the script is signed", "يتحقق أن السكربت موقَّع"),
      S("step", "It writes the shot list: every scene with its source, timing and words", "يكتب قائمة اللقطات: كل مشهد بمصدره وتوقيته وكلماته"),
      S("step", "It validates the file and fixes every error", "يتحقق من الملف ويصلح كل خطأ"),
      S("end", "The shot list, recorded on the film, and it stops", "قائمة اللقطات، مسجَّلة على الفيلم، ثم يتوقف"),
    ],
    say: [T("“Storyboard stage”", "«مرحلة القصة المصورة»"), T("“Write the storyboard”", "«اكتب القصة المصورة»")],
    needs: [T("The film, with its script signed.", "الفيلم، وسكربته موقَّع.")],
    rules: [
      T("A scene that makes a product claim must be a real capture of the product.", "المشهد الذي يدّعي شيئاً عن المنتج يجب أن يكون لقطة حقيقية منه."),
      T("A generated or 3D scene is marked illustrative.", "المشهد المولَّد أو ثلاثي الأبعاد يُعلَّم بأنه توضيحي."),
      T("There is one shot list for every version of the film, never one per version.", "هناك قائمة لقطات واحدة لكل نسخ الفيلم، لا واحدة لكل نسخة."),
      ONE_STAGE,
      LOCKED,
    ],
  }),
  ready(SC, "gate", T("Review the script", "راجع السكربت"), T("For the script gate: you are walked through the script, and the decision is yours.", "لبوابة السكربت: يُعرض عليك السكربت، والقرار قرارك."),  {
    flow: [
      S("start", "You ask to review the script of a film", "تطلب مراجعة سكربت فيلم"),
      S("step", "It checks that the gate really is waiting", "يتحقق أن البوابة فعلاً تنتظر"),
      S("step", "It shows the words, the scenes and the claims in plain words", "يعرض الكلمات والمشاهد والادعاءات بكلمات بسيطة"),
      S("step", "It says what changed since the last version and what worries it", "يقول ما تغيّر منذ النسخة السابقة وما يقلقه"),
      S("end", "A one-screen review and the exact command to approve, which is yours to run", "مراجعة في شاشة واحدة والأمر الدقيق للاعتماد، وهو لك لتشغّله"),
    ],
    say: [T("“Review the script”", "«راجع السكربت»"), T("“Sign the script”", "«وقّع السكربت»")],
    needs: [T("The film.", "الفيلم."), T("Your login, as the reviewer who approves.", "اسم دخولك، بصفتك المراجع المعتمِد.")],
    rules: [
      T("It never approves: you run the command, or tell it “approved” and it shows you the command.", "لا يعتمد أبداً: تشغّل الأمر أنت، أو تقول له «معتمد» فيعرض لك الأمر."),
      T("A problem is not softened.", "لا تُخفَّف مشكلة."),
      T("If you ask for changes, they go back to the stage that owns them.", "إن طلبت تعديلات عادت إلى المرحلة المسؤولة عنها."),
    ],
  }),
  ready(SC, "only", T("Video script", "سكربت فيديو"), T("For a script alone, with no film behind it.", "لسكربت وحده، دون فيلم خلفه."), {
    flow: [
      S("start", "You name the product or the feature", "تسمّي المنتج أو الميزة"),
      S("step", "It picks one feature the product really has", "يختار ميزة واحدة موجودة فعلاً في المنتج"),
      S("step", "It writes for the ear, in the market's language and dialect", "يكتب للأذن، بلغة السوق ولهجته"),
      S("end", "You get the idea, the shots, the voiceover and the call to action", "تصلك الفكرة واللقطات والتعليق الصوتي ودعوة الإجراء"),
    ],
    say: [T("“Write a script”", "«اكتب سكربت»"), T("“Script only”", "«سكربت فقط»")],
    needs: [T("The brand and who it is for.", "العلامة ولمن هو."), T("The version and where it goes.", "النسخة ووجهته.")],
    rules: [
      T("It is about 60 seconds.", "مدته نحو ٦٠ ثانية."),
      T("It names the doc or the capture that proves the feature.", "يسمّي الوثيقة أو اللقطة التي تثبت الميزة."),
      T("Each shot says whether it is a real capture or illustrative.", "تقول كل لقطة هل هي حقيقية أم توضيحية."),
      T("It creates no film project.", "لا ينشئ مشروع فيلم."),
    ],
  }),
  ready(SC, "order", T("Script order", "طلب سكربت"), T("For a work order that gives the script of one piece of a film to a teammate.", "لأمر عمل يسند سكربت قطعة من فيلم إلى زميل."), {
    flow: [
      S("start", "You say which piece and who it is for", "تقول أي قطعة ولمن"),
      S("step", "A ready form is filled in, with links only: brief, shot list, brand kit", "يُملأ نموذج جاهز، بروابط فقط: الملخص وقائمة اللقطات وهوية العلامة"),
      S("step", "The order opens as an issue given to your teammate", "يُفتح الأمر كقضية تُسند إلى زميلك"),
      S("step", "Your teammate writes the piece in the version's language and dialect", "يكتب زميلك القطعة بلغة النسخة ولهجتها"),
      S("end", "The script file is submitted in the Kun app, with one line for the next person", "يُرفع ملف السكربت من تطبيق كُن، مع سطر للشخص التالي"),
    ],
    say: [T("“Script order”", "«اطلب سكربت»"), T("“Give the script to a teammate”", "«أسند السكربت إلى زميل»")],
    needs: [T("The piece or scene.", "القطعة أو المشهد."), T("The teammate's login.", "اسم دخول الزميل.")],
    rules: [
      T("It follows the brief and the shot list, and keeps to the time the shot list gives the piece.", "يتبع الملخص وقائمة اللقطات، ويلتزم بالزمن الذي تعطيه القائمة للقطعة."),
      T("Each line says whether its picture is a real capture or illustrative.", "كل سطر يقول هل صورته لقطة حقيقية أم توضيحية."),
      ONE_PIECE,
      SUBMIT,
    ],
  }),
  ready(SC, "orderboard", T("Storyboard order", "طلب قصة مصورة"), T("For a work order that gives the shot list of a film to a teammate.", "لأمر عمل يسند قائمة لقطات فيلم إلى زميل."), {
    flow: [
      S("start", "You say which piece, or the whole film, and who it is for", "تقول أي قطعة أو الفيلم كله، ولمن"),
      S("step", "A ready form is filled in, with links only: the approved script, brief and the shot-list schema", "يُملأ نموذج جاهز، بروابط فقط: السكربت المعتمد والملخص ومخطط قائمة اللقطات"),
      S("step", "The order opens as an issue given to your teammate", "يُفتح الأمر كقضية تُسند إلى زميلك"),
      S("step", "Your teammate drafts the shot list from the approved script", "يكتب زميلك قائمة اللقطات من السكربت المعتمد"),
      S("end", "The file is checked against the schema and submitted in the Kun app, with one line for the next person", "يُفحص الملف على المخطط ويُرفع من تطبيق كُن، مع سطر للشخص التالي"),
    ],
    say: [T("“Storyboard order”", "«اطلب قصة مصورة»"), T("“Give the shot list to a teammate”", "«أسند قائمة اللقطات إلى زميل»")],
    needs: [T("The piece, or the whole film.", "القطعة أو الفيلم كله."), T("The teammate's login.", "اسم دخول الزميل.")],
    rules: [
      T("Every scene's words come from the approved script. If the script looks wrong, say so on the issue and do not change it.", "كلمات كل مشهد من السكربت المعتمد. وإن بدا السكربت خاطئاً فقل ذلك على القضية ولا تغيّره."),
      T("A scene that makes a product claim is a real capture; a generated or 3D scene is marked illustrative.", "المشهد الذي يدّعي شيئاً عن المنتج لقطة حقيقية؛ والمولَّد أو ثلاثي الأبعاد يُعلَّم توضيحياً."),
      T("Only demo data appears: no real student or parent names or photos.", "لا تظهر إلا بيانات تجريبية: لا أسماء ولا صور حقيقية لطلاب أو أولياء أمور."),
      ONE_PIECE,
      SUBMIT,
    ],
  }),
  ready(SC, "waiting", T("Scripts waiting", "سكربتات تنتظر"), T("For the films that wait for a script or its sign-off, and how often the gate took a script the first time.", "للأفلام التي تنتظر سكربتاً أو توقيعه، وكم مرة قبلت البوابة السكربت من أول مرة."),  {
    flow: [
      S("start", "You ask which films wait for a script", "تسأل أي الأفلام تنتظر سكربتاً"),
      S("step", "It reads the film list and the gates that are waiting", "يقرأ قائمة الأفلام والبوابات المنتظِرة"),
      S("step", "It reads each film's approvals to see which scripts passed the first time", "يقرأ اعتمادات كل فيلم ليعرف أي السكربتات اجتازت من أول مرة"),
      S("end", "A table of films and hours at the gate, two numbers, and the one move for the week", "جدول بالأفلام وساعات الانتظار عند البوابة، ورقمان، والخطوة الواحدة للأسبوع"),
    ],
    say: [T("“Which films need a script?”", "«أي فيلم يحتاج سكربت؟»"), T("“Scripts waiting”", "«سكربتات تنتظر»")],
    needs: [T("Nothing.", "لا شيء.")],
    rules: [
      T("It only reads: it signs nothing and writes no script.", "يقرأ فقط: لا يوقّع شيئاً ولا يكتب سكربتاً."),
      T("Every number comes from the film ledger, and a film is named by its project id only.", "كل رقم من سجل الأفلام، ويُسمّى الفيلم برقم مشروعه فقط."),
      T("When a film's history is missing, the first-time figure says UNMEASURED with the reason. It is never guessed.", "إن غاب تاريخ الفيلم قال رقم «من أول مرة» «غير مقاس» مع السبب. ولا يُخمَّن."),
    ],
  }),
]
