// docs/stations/department/video - the Video folder: its four parts, the film line, the work orders and the loose requests.
// Written from kun/departments/video/pack.json, its formulas and the produce skill.
import type { Page } from "../../config.ts"
import { B, C, Q, ready, S, T } from "../helpers.ts"

const ID = "order-department-video"

const ONE_PIECE = T("It is one piece for one person. If something blocks you, say so on the issue instead of widening the work.", "هي قطعة واحدة لشخص واحد. وإن عطّلك شيء فقله على القضية بدل توسيع العمل.")
const SUBMIT = T("You submit the files in the Kun app, then reply on the issue with one line for the next person.", "ترفع الملفات من تطبيق كُن، ثم ترد على القضية بسطر واحد للشخص التالي.")
const ONE_STAGE = T("It works this one stage, then stops.", "ينفّذ هذه المرحلة وحدها ثم يتوقف.")
const LOCKED = T("It follows the locked spec. If the spec is missing, it stops and says so.", "يتبع المواصفات المقفلة. وإن غابت توقف وقال ذلك.")
const FREE = T("Free tools come first. A paid one is used only if you set it up on this computer, and nobody is asked to pay.", "الأدوات المجانية أولاً. ولا تُستخدم أداة مدفوعة إلا إن أعددتها على هذا الجهاز، ولا يُطلب من أحد أن يدفع.")

export const VIDEO: Page[] = [
  {
    id: ID,
    parent: "order-department",
    title: T("Video", "الفيديو"),
    lead: T(
      "Video records, edits and generates films, reels and demos, and checks them before anything goes out.",
      "الفيديو يسجّل الأفلام والريلز والعروض ويحرّرها ويولّدها، ويفحصها قبل أن يخرج أي شيء.",
    ),
    blocks: [
      {
        head: T("Inside Video", "داخل الفيديو"),
        cards: [
          C(`${ID}-production`, "Film", "Plan, run and follow a whole film.", "خطّط لفيلم كامل ونفّذه وتابعه."),
          C(`${ID}-voiceover`, "Mic", "The narration of a film.", "التعليق الصوتي للفيلم."),
          C(`${ID}-edit`, "Scissors", "Cut, caption, render and animate.", "قص وترجمة وإخراج ورسوم متحركة."),
          C(`${ID}-capture`, "Video", "Real footage of the product.", "لقطات حقيقية من المنتج."),
          C(`${ID}-line`, "Route", "How one film goes, gate by gate.", "كيف يمضي فيلم، بوابة بوابة."),
          C(`${ID}-orders`, "ClipboardCheck", "Work orders for a teammate.", "أوامر عمل لزميل."),
          C(`${ID}-stage`, "MessageSquare", "Talk through one stage of a film.", "ناقش مرحلة واحدة من فيلم."),
          C(`${ID}-tools`, "Wrench", "Are the video tools ready?", "هل أدوات الفيديو جاهزة؟"),
          C(`${ID}-pickup`, "Inbox", "Do a work order given to you.", "نفّذ أمر عمل أُسند إليك."),
        ],
      },
      {
        head: T("Always true here", "ما يسري هنا دائماً"),
        items: [
          T("Claims come only from real captures. Generated scenes are marked as illustrative.", "الادعاءات من لقطات حقيقية فقط. والمشاهد المولّدة تُعلَّم بأنها توضيحية."),
          T("No real student or parent data appears. The brand name is the one the viewer sees.", "لا تظهر بيانات طالب أو ولي أمر حقيقية. واسم العلامة هو ما يراه المشاهد."),
          T("It stops at every human gate: script, look, version and publish. It never approves.", "يتوقف عند كل بوابة بشرية: السكربت والشكل والنسخة والنشر. ولا يعتمد أبداً."),
          T("A banned or wrong file name is never written, not even to say it is banned.", "لا يُكتب اسم ملف محظور أو خاطئ أبداً، ولا حتى للقول إنه محظور."),
        ],
      },
      {
        head: T("Where it works", "أين يعمل"),
        items: [
          T("Repos: kun, hogwarts and mkan.", "المستودعات: kun وhogwarts وmkan."),
          T("Its data is its own: when Claude is unavailable, another agent may take over.", "بياناته ملكه: وحين لا يتوفر Claude قد يتولاه وكيل آخر."),
        ],
      },
    ],
  },

  // production
  {
    id: `${ID}-production`,
    parent: ID,
    title: T("Production", "الإنتاج"),
    lead: T("Production plans a film, runs it stage by stage and follows where it stands. Video opens on this part.", "الإنتاج يخطط الفيلم وينفذه مرحلة مرحلة ويتابع أين وصل. ويفتح الفيديو على هذا الجزء."),
    blocks: [
      {
        head: T("Ready requests", "طلبات جاهزة"),
        cards: [
          C(`${ID}-production-plan`, "Film", "Plan a new film: questions, then a plan.", "خطّط لفيلم جديد: أسئلة ثم خطة."),
          C(`${ID}-production-continue`, "Play", "Where the film stands, then the next stage.", "أين وصل الفيلم، ثم المرحلة التالية."),
          C(`${ID}-production-run`, "Play", "Run the locked plan to the next gate.", "شغّل الخطة المقفلة حتى البوابة التالية."),
          C(`${ID}-production-script`, "ScrollText", "Only a 60-second script.", "سكربت مدته ٦٠ ثانية فقط."),
          C(`${ID}-production-fanout`, "Workflow", "One stage for every version at once.", "مرحلة واحدة لكل النسخ معاً."),
        ],
      },
    ],
  },
  ready(`${ID}-production`, "plan", T("Intro film", "فيلم تعريفي"), T("For a new film. You get questions first, then a plan, and nothing is made until you agree.", "لفيلم جديد. تصلك أسئلة أولاً ثم خطة، ولا يُصنع شيء حتى توافق."), {
    flow: [
      S("start", "You say what film you want, for which brand", "تقول أي فيلم تريد، ولأي علامة"),
      S("step", "It reads what already exists and changes nothing", "يقرأ ما هو موجود ولا يغيّر شيئاً"),
      S("step", "It asks you up to three questions that change the film", "يسألك حتى ثلاثة أسئلة تغيّر الفيلم"),
      S("step", "You answer, and it writes the plan", "تجيب، فيكتب الخطة"),
      S("step", "The plan lists every action that needs your yes", "تسرد الخطة كل فعل يحتاج موافقتك"),
      S("end", "It asks whether to start, and waits", "يسأل هل يبدأ، وينتظر"),
    ],
    say: [T("“Make a promo video”", "«فيديو ترويجي»"), T("“Plan a video”", "«خطط فيديو»")],
    needs: [
      T("The kind of film and the brand.", "نوع الفيلم والعلامة."),
      T("Who it is for, and what you want the viewer to do.", "لمن هو، وماذا تريد أن يفعل المشاهد."),
      T("The version: market, language and dialect.", "النسخة: السوق واللغة واللهجة."),
      T("Where it goes. A source video, if you have one.", "وجهته. وفيديو مصدر إن وُجد."),
    ],
    rules: [
      T("Plan only: it creates no project and renders nothing.", "خطة فقط: لا ينشئ مشروعاً ولا يُخرج شيئاً."),
      T("What you already chose in the app is not asked again.", "ما اخترته في التطبيق لا يُسأل عنه ثانية."),
      T("If an open film matches, it suggests continuing that one.", "إن وُجد فيلم مفتوح مطابق اقترح متابعته."),
      T("Accepting the plan locks every stage.", "قبول الخطة يقفل كل المراحل."),
      FREE,
    ],
  }),
  ready(`${ID}-production`, "continue", T("Continue a film", "متابعة الإنتاج"), T("For a film that is already under way.", "لفيلم بدأ العمل عليه بالفعل."), {
    flow: [
      S("start", "You ask where the film stands", "تسأل أين وصل الفيلم"),
      S("step", "It reads the film: stages done, and the gate that waits", "يقرأ الفيلم: المراحل المنجزة والبوابة المنتظِرة"),
      S("step", "It works the next stage and stops at its gate", "ينفّذ المرحلة التالية ويتوقف عند بوابتها"),
      S("end", "You get where it stands, what needs you, and the next step", "تصلك الحالة وما يحتاج قرارك والخطوة التالية"),
    ],
    say: [T("“Where are we?”", "«وين وصلنا؟»"), T("“Next step”", "«الخطوة التالية»")],
    needs: [T("The film. If you have only one open, nothing.", "الفيلم. وإن كان لديك فيلم مفتوح واحد فلا شيء.")],
    rules: [
      T("It works one stage, then stops at its gate.", "ينفّذ مرحلة واحدة ثم يتوقف عند بوابتها."),
      T("It never approves a gate.", "لا يعتمد بوابة أبداً."),
      T("Once every stage is locked, it hands over to Run the plan.", "متى قُفلت كل المراحل سلّم العمل إلى «تشغيل الخطة المقفلة»."),
    ],
  }),
  ready(`${ID}-production`, "run", T("Run the plan", "تشغيل الخطة المقفلة"), T("For a film whose plan is locked. It works stage by stage.", "لفيلم قُفلت خطته. وينفّذ مرحلة بعد مرحلة."), {
    flow: [
      S("start", "Every stage of the plan is locked", "كل مراحل الخطة مقفلة"),
      S("step", "It reads the stage's spec first", "يقرأ مواصفات المرحلة أولاً"),
      S("step", "Helpers build the pieces, side by side when they are independent", "يبني مساعدون القطع، معاً إن كانت مستقلة"),
      S("step", "It records the stage and goes on to the next", "يسجّل المرحلة ويمضي إلى التالية"),
      Q("What stops it?", "ما الذي يوقفه؟", [
        B("a gate", "بوابة", [S("end", "It shows the files and waits for your yes", "يعرض الملفات وينتظر موافقتك")]),
        B("a failure", "فشل", [S("fail", "It says which stage, which piece and the error", "يذكر المرحلة والقطعة والخطأ")]),
      ]),
    ],
    say: [T("“Run the plan”", "«شغّل الخطة»"), T("“Run the line”", "«شغّل الخط»")],
    needs: [T("A film with a locked plan.", "فيلم خطته مقفلة.")],
    rules: [
      T("It never approves a gate: script, look, version or publish.", "لا يعتمد بوابة أبداً: السكربت أو الشكل أو النسخة أو النشر."),
      T("A stage with no spec stops the run, and it says so.", "مرحلة بلا مواصفات توقف التشغيل، ويقول ذلك."),
      T("Helpers run on small, cheap models only, each in its own folder.", "يعمل المساعدون على نماذج صغيرة رخيصة فقط، كلٌّ في مجلده."),
      T("A piece meant for a person becomes a work order, not a helper's job.", "القطعة المخصصة لشخص تصبح أمر عمل، لا مهمة مساعد."),
      FREE,
    ],
  }),
  ready(`${ID}-production`, "script", T("Video script", "سكربت فيديو"), T("For a script alone, with no film behind it.", "لسكربت وحده، دون فيلم خلفه."), {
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
  ready(`${ID}-production`, "fanout", T("All versions", "كل النسخ معاً"), T("For one stage that every version of the film needs.", "لمرحلة واحدة تحتاجها كل نسخ الفيلم."), {
    flow: [
      S("start", "You ask for a stage in every version", "تطلب مرحلة في كل النسخ"),
      S("step", "It reads the stage and the list of versions", "يقرأ المرحلة وقائمة النسخ"),
      S("step", "One helper takes each version, with a written brief", "يتولى مساعد واحد كل نسخة، بتعليمات مكتوبة"),
      S("step", "It checks every result itself before recording it", "يفحص كل نتيجة بنفسه قبل تسجيلها"),
      Q("Did every version pass?", "هل نجحت كل النسخ؟", [
        B("yes", "نعم", [S("end", "A table of versions and verdicts, then it stops at the next gate", "جدول بالنسخ والأحكام، ثم يتوقف عند البوابة التالية")]),
        B("no", "لا", [S("end", "The failed version is reported, not retried quietly", "تُذكر النسخة الفاشلة، ولا تُعاد بصمت")]),
      ]),
    ],
    say: [T("“All versions”", "«كل النسخ»"), T("“Every market”", "«كل الأسواق»")],
    needs: [T("The film. The stage is the next one by default.", "الفيلم. والمرحلة هي التالية افتراضياً.")],
    rules: [
      T("Each helper's brief names the version, language, dialect, price and files.", "تحدد تعليمات كل مساعد النسخة واللغة واللهجة والسعر والملفات."),
      T("It never approves a gate.", "لا يعتمد بوابة أبداً."),
    ],
  }),

  // voiceover
  {
    id: `${ID}-voiceover`,
    parent: ID,
    title: T("Voiceover", "التعليق الصوتي"),
    lead: T("Voiceover is the narration of a film: a recording from a teammate, or the audio stage of the film.", "التعليق الصوتي هو صوت الفيلم: تسجيل من زميل، أو مرحلة الصوت في الفيلم."),
    blocks: [
      {
        head: T("Ready requests", "طلبات جاهزة"),
        cards: [
          C(`${ID}-voiceover-order`, "Mic", "Record the narration of a piece.", "سجّل التعليق الصوتي لقطعة."),
          C(`${ID}-voiceover-audio`, "Mic", "Voice, music and effects of a version.", "الصوت والموسيقى والمؤثرات لنسخة."),
        ],
      },
    ],
  },
  ready(`${ID}-voiceover`, "order", T("Voiceover order", "طلب تعليق صوتي"), T("For a work order that asks you to record the narration.", "لأمر عمل يطلب منك تسجيل التعليق الصوتي."), {
    flow: [
      S("start", "A voiceover order arrives on GitHub", "يصلك أمر تعليق صوتي على GitHub"),
      S("step", "You read the approved script exactly", "تقرأ السكربت المعتمد حرفياً"),
      S("step", "You record in a quiet room, at one distance from the microphone", "تسجّل في غرفة هادئة، على بعد ثابت من الميكروفون"),
      S("step", "You submit the recording and the timing of each line", "ترفع التسجيل وتوقيت كل سطر"),
      S("end", "You reply on the issue with one line for the next person", "ترد على القضية بسطر واحد للشخص التالي"),
    ],
    say: [T("“Voice order”", "«اطلب تعليق صوتي»"), T("“Record the narration”", "«سجل التعليق»")],
    needs: [T("The approved script and the shot list.", "السكربت المعتمد وقائمة اللقطات."), T("The version: language and dialect.", "النسخة: اللغة واللهجة."), T("The voice style the order names.", "أسلوب الصوت الذي يسمّيه الأمر.")],
    rules: [
      T("Ask on the issue before you change a word.", "اسأل على القضية قبل أن تغيّر كلمة."),
      T("The recording is clean and untouched: no effects.", "التسجيل نظيف دون معالجة ولا مؤثرات."),
      T("Never a voice that imitates a real, identifiable person.", "لا يُستخدم صوت يقلّد شخصاً حقيقياً يمكن التعرف عليه."),
      ONE_PIECE,
    ],
  }),
  ready(`${ID}-voiceover`, "audio", T("Audio stage", "مرحلة الصوت"), T("For the audio of one version: narration, music bed and effects.", "لصوت نسخة واحدة: التعليق وموسيقى الخلفية والمؤثرات."), {
    flow: [
      S("start", "You name the version", "تسمّي النسخة"),
      S("step", "It reads the script and the market's dialect", "يقرأ السكربت ولهجة السوق"),
      S("step", "It makes the narration in that dialect", "يصنع التعليق بتلك اللهجة"),
      S("step", "It adds a music bed and effects with a recorded licence", "يضيف موسيقى ومؤثرات برخصة مسجّلة"),
      S("end", "The audio and its timing are recorded for that version", "يُسجَّل الصوت وتوقيته لتلك النسخة"),
    ],
    say: [T("“Voice and music”", "«الصوت والموسيقى»"), T("“Audio stage”", "«مرحلة الصوت»")],
    needs: [T("The signed script.", "السكربت الموقَّع."), T("The version: market, language and dialect.", "النسخة: السوق واللغة واللهجة.")],
    rules: [
      T("Never a voice that imitates a real person.", "لا يُستخدم صوت يقلّد شخصاً حقيقياً."),
      T("Music and effects come only from sources whose licence is recorded.", "الموسيقى والمؤثرات من مصادر رخصتها مسجّلة فقط."),
      ONE_STAGE,
      LOCKED,
    ],
  }),

  // edit
  {
    id: `${ID}-edit`,
    parent: ID,
    title: T("Editing", "المونتاج"),
    lead: T("Editing assembles, captions and renders the film, and cuts reels from real footage.", "المونتاج يجمّع الفيلم ويترجمه ويُخرجه، ويقصّ ريلز من لقطات حقيقية."),
    blocks: [
      {
        head: T("Ready requests", "طلبات جاهزة"),
        cards: [
          C(`${ID}-edit-assembly`, "Clapperboard", "Assemble a piece in FilmCraft.", "جمّع قطعة في FilmCraft."),
          C(`${ID}-edit-edit`, "Scissors", "Assemble the edit of one version.", "ركّب مونتاج نسخة واحدة."),
          C(`${ID}-edit-render`, "Clapperboard", "Render the master and check it.", "أخرج النسخة الرئيسية وافحصها."),
          C(`${ID}-edit-reel`, "Scissors", "A short reel with Arabic captions.", "ريلز قصيرة بترجمة عربية."),
          C(`${ID}-edit-motion`, "Sparkles", "A title card or an end card.", "بطاقة عنوان أو بطاقة ختام."),
        ],
      },
      { head: T("Where it works", "أين يعمل"), items: [T("Its skill: edit.", "مهارته: edit.")] },
    ],
  },
  ready(`${ID}-edit`, "assembly", T("Assembly order", "تجميع في فيلم كرافت"), T("For a work order that asks you to assemble a piece in FilmCraft.", "لأمر عمل يطلب منك تجميع قطعة في FilmCraft."), {
    flow: [
      S("start", "An assembly order arrives on GitHub", "يصلك أمر تجميع على GitHub"),
      S("step", "You lay the voiceover down first: it sets the timing", "تضع التعليق الصوتي أولاً: فهو يضبط التوقيت"),
      S("step", "You place each shot at the time the shot list gives", "تضع كل لقطة في وقتها من قائمة اللقطات"),
      S("step", "You render a preview and check it", "تُخرج معاينة وتفحصها"),
      S("step", "You submit the project and the preview", "ترفع المشروع والمعاينة"),
      S("end", "You reply on the issue with one line for the next person", "ترد على القضية بسطر واحد للشخص التالي"),
    ],
    say: [T("“Assemble the film”", "«تجميع الفيلم»"), T("“FilmCraft order”", "«اطلب تجميع»")],
    needs: [T("The voiceover, the shot list and the assets list.", "التعليق الصوتي وقائمة اللقطات وقائمة الأصول."), T("The script and the brand kit.", "السكربت وحزمة العلامة.")],
    rules: [
      T("Never stretch or cut the voiceover.", "لا يُمطّ التعليق الصوتي ولا يُقصّ."),
      T("Every edit goes through FilmCraft itself, never by changing its project by hand.", "كل تعديل يمرّ عبر FilmCraft نفسه، لا بتغيير مشروعه يدوياً."),
      T("Use only the assets the list names. A missing one stays a labelled placeholder, and you say which.", "استخدم الأصول التي تسميها القائمة فقط. والناقص يبقى مكاناً معلَّماً، وتذكر أيّها."),
      T("Captions and the end card use the brand's fonts and colours only.", "الترجمة وبطاقة الختام بخطوط العلامة وألوانها فقط."),
      ONE_PIECE,
    ],
  }),
  ready(`${ID}-edit`, "edit", T("Edit stage", "مرحلة المونتاج"), T("For the edit of one version of a film.", "لمونتاج نسخة واحدة من فيلم."), {
    flow: [
      S("start", "You name the version", "تسمّي النسخة"),
      S("step", "It gathers the visuals, captures, audio and captions", "يجمع المرئيات واللقطات والصوت والترجمة"),
      S("step", "It assembles them in FilmCraft", "يجمّعها في FilmCraft"),
      S("step", "It checks the captions on every frame, right to left", "يفحص الترجمة في كل إطار، من اليمين إلى اليسار"),
      S("end", "The edit is recorded for that version", "يُسجَّل المونتاج لتلك النسخة"),
    ],
    say: [T("“Assemble the edit”", "«ركّب المونتاج»"), T("“Edit stage”", "«مرحلة المونتاج»")],
    needs: [T("The visuals and the audio of the version.", "مرئيات النسخة وصوتها."), T("The signed script.", "السكربت الموقَّع.")],
    rules: [T("Captions are in the version's own language.", "الترجمة بلغة النسخة نفسها."), ONE_STAGE, LOCKED],
  }),
  ready(`${ID}-edit`, "render", T("Render stage", "مرحلة الإخراج"), T("For the master file of one version.", "لملف النسخة الرئيسية الواحدة."), {
    flow: [
      S("start", "You name the version", "تسمّي النسخة"),
      S("step", "It renders the master from the edit", "يُخرج النسخة الرئيسية من المونتاج"),
      S("step", "It checks the length, the shape, the sound levels and the captions", "يفحص المدة والشكل ومستويات الصوت والترجمة"),
      S("end", "You get the master and the numbers it was checked against", "تصلك النسخة والأرقام التي فُحصت بها"),
    ],
    say: [T("“Render the master”", "«اخرج النسخة»"), T("“Render stage”", "«مرحلة الإخراج»")],
    needs: [T("The edit of the version.", "مونتاج النسخة."), T("The signed script.", "السكربت الموقَّع.")],
    rules: [
      T("A new render replaces the old file. No second copy is left beside it.", "الإخراج الجديد يحل محل الملف القديم. ولا تبقى نسخة ثانية بجانبه."),
      T("It checks the rendered file, not the project.", "يفحص الملف المُخرَج لا المشروع."),
      ONE_STAGE,
      LOCKED,
    ],
  }),
  ready(`${ID}-edit`, "reel", T("Reel from a video", "ريلز من فيديو"), T("For a short reel cut from a video you already have.", "لريلز قصيرة مقصوصة من فيديو لديك."), {
    flow: [
      S("start", "You ask for a reel from your latest video", "تطلب ريلز من آخر فيديو لديك"),
      S("step", "It writes out what is said in the video", "يكتب ما يُقال في الفيديو"),
      S("step", "It picks the moment from the words and removes the silences", "يختار اللحظة من الكلام ويحذف الصمت"),
      S("step", "It adds Arabic captions and checks their direction", "يضيف ترجمة عربية ويتحقق من اتجاهها"),
      S("end", "The reel lands next to the video, with a note on the cut", "تصل الريلز بجانب الفيديو، مع ملاحظة عن القص"),
    ],
    say: [T("“Cut a reel”", "«اقطع ريلز»"), T("“Captions on a video”", "«ترجمة على فيديو»")],
    needs: [T("A video in your work folder.", "فيديو في مجلد عملك."), T("Where it goes and how long it should be, if you care.", "وجهته ومدته، إن أردت.")],
    rules: [
      T("Captions are burned into the picture only when it is exported.", "الترجمة تُدمج في الصورة عند التصدير فقط."),
      T("No real student or parent face or name: it blurs the shot or skips it.", "لا وجه ولا اسم لطالب أو ولي أمر حقيقي: يطمس اللقطة أو يتخطاها."),
      T("A new reel of the same video replaces the old one.", "الريلز الجديدة من الفيديو نفسه تحل محل القديمة."),
    ],
  }),
  ready(`${ID}-edit`, "motion", T("Motion order", "طلب رسم متحرك"), T("For a work order that asks for a title card, a counter, a price card or an end card.", "لأمر عمل يطلب بطاقة عنوان أو عدّاداً أو بطاقة سعر أو بطاقة ختام."), {
    flow: [
      S("start", "A motion order arrives on GitHub", "يصلك أمر رسم متحرك على GitHub"),
      S("step", "You take the words from the script, word for word", "تأخذ الكلام من السكربت حرفاً بحرف"),
      S("step", "You colour and type it from the brand kit only", "تلوّنه وتكتبه من حزمة العلامة فقط"),
      S("step", "You check it, render it, and look at frames of the result", "تفحصه وتُخرجه وتنظر إلى إطارات من الناتج"),
      S("step", "You submit the render with a short note", "ترفع الناتج مع ملاحظة قصيرة"),
      S("end", "You reply on the issue with one line for the next person", "ترد على القضية بسطر واحد للشخص التالي"),
    ],
    say: [T("“Title card order”", "«اطلب بطاقة العنوان»"), T("“Motion graphic order”", "«اطلب رسم متحرك»")],
    needs: [T("The script and the shot list: the words, the timing and the place.", "السكربت وقائمة اللقطات: الكلام والتوقيت والمكان."), T("The brand kit.", "حزمة العلامة.")],
    rules: [
      T("The words are the script's, never invented. Numbers and price match the market.", "الكلام من السكربت، لا يُخترع. والأرقام والسعر يطابقان السوق."),
      T("Arabic is checked right to left on every frame.", "العربية تُفحص من اليمين إلى اليسار في كل إطار."),
      T("No font outside the brand kit.", "لا خط من خارج حزمة العلامة."),
      ONE_PIECE,
    ],
  }),

  // capture
  {
    id: `${ID}-capture`,
    parent: ID,
    title: T("Capture", "التصوير"),
    lead: T("Capture records the real product, the only proof of a claim in a film.", "التصوير يسجّل المنتج الحقيقي، وهو الدليل الوحيد على أي ادعاء في الفيلم."),
    blocks: [
      {
        head: T("Ready requests", "طلبات جاهزة"),
        cards: [
          C(`${ID}-capture-order`, "Camera", "Record one flow of the product.", "سجّل مساراً واحداً من المنتج."),
          C(`${ID}-capture-assets`, "Images", "Gather every asset a film needs.", "اجمع كل أصل يحتاجه الفيلم."),
        ],
      },
      { head: T("Where it works", "أين يعمل"), items: [T("Its skills: record and shoot.", "مهارتاه: record وshoot.")] },
    ],
  },
  ready(`${ID}-capture`, "order", T("Capture order", "طلب تصوير"), T("For a work order that asks you to record a flow of the product.", "لأمر عمل يطلب منك تسجيل مسار من المنتج."), {
    flow: [
      S("start", "A capture order arrives on GitHub", "يصلك أمر تصوير على GitHub"),
      S("step", "You open the demo school, never a real one", "تفتح المدرسة التجريبية، لا مدرسة حقيقية"),
      S("step", "You walk the flow once cleanly, then once slowly", "تمشي المسار مرة بسلاسة، ثم مرة ببطء"),
      S("step", "You submit the video, a still of the result and a note of the steps", "ترفع الفيديو ولقطة للنتيجة وملاحظة بالخطوات"),
      S("end", "You reply on the issue with one line for the next person", "ترد على القضية بسطر واحد للشخص التالي"),
    ],
    say: [T("“Capture order”", "«اطلب تصوير»"), T("“Record the flow”", "«سجل التدفق»")],
    needs: [T("The flow to record, and the product link.", "المسار المطلوب تسجيله ورابط المنتج."), T("The script and the shot list.", "السكربت وقائمة اللقطات.")],
    rules: [
      T("Demo data only: no real student, parent or staff name, photo or phone number on any frame.", "بيانات تجريبية فقط: لا اسم ولا صورة ولا رقم هاتف لطالب أو ولي أمر أو موظف حقيقي في أي إطار."),
      T("Never the real camera: fake devices, and camera and microphone permissions denied.", "لا الكاميرا الحقيقية أبداً: أجهزة وهمية، وأذونات الكاميرا والميكروفون مرفوضة."),
      T("The picture is a vertical phone frame with the Arabic interface.", "الصورة إطار هاتف رأسي بالواجهة العربية."),
      ONE_PIECE,
    ],
  }),
  ready(`${ID}-capture`, "assets", T("Assets stage", "مرحلة الأصول"), T("For everything the shot list needs: captures, graphics, stills and sounds.", "لكل ما تحتاجه قائمة اللقطات: لقطات ورسوم وصور وأصوات."), {
    flow: [
      S("start", "You ask for the assets of a film", "تطلب أصول فيلم"),
      S("step", "It reads the shot list and looks in the captures you already have", "يقرأ قائمة اللقطات ويبحث في اللقطات الموجودة لديك"),
      S("step", "It captures only what is missing, with demo data", "يصوّر الناقص فقط، ببيانات تجريبية"),
      S("step", "It lists every asset with its source, licence and scene", "يسرد كل أصل بمصدره ورخصته ومشهده"),
      S("end", "Anything still missing becomes a request for a work order", "وما بقي ناقصاً يصبح طلباً لأمر عمل"),
    ],
    say: [T("“Gather the assets”", "«جهّز الأصول»"), T("“Assets stage”", "«مرحلة الأصول»")],
    needs: [T("The shot list of the film.", "قائمة لقطات الفيلم.")],
    rules: [
      T("Reuse a capture before you make a new one.", "أعد استخدام لقطة قبل أن تصنع جديدة."),
      T("Demo data only. Fake devices, camera permission denied.", "بيانات تجريبية فقط. أجهزة وهمية، وإذن الكاميرا مرفوض."),
      T("A licensed font or asset is never committed or rehosted.", "لا يُودَع خط أو أصل مرخَّص ولا يُعاد استضافته."),
      ONE_STAGE,
      LOCKED,
    ],
  }),

  // loose pages
  {
    id: `${ID}-line`,
    parent: ID,
    title: T("The film line", "خط الفيلم"),
    lead: T("Every film goes through the same stages, in the same order. At four points it stops and waits for a person.", "كل فيلم يمر بالمراحل نفسها بالترتيب نفسه. وفي أربع نقاط يتوقف وينتظر شخصاً."),
    blocks: [
      {
        head: T("From the first request to the publish package", "من الطلب الأول إلى حزمة النشر"),
        phases: [
          {
            head: T("1. Open and write", "1. افتح واكتب"),
            steps: [
              S("start", "You ask for a film, and its project opens", "تطلب فيلماً فيُفتح مشروعه"),
              S("step", "It researches the product: what is true and safe to claim", "يبحث في المنتج: ما الصحيح وما الآمن ادعاؤه"),
              S("step", "It writes the creative brief", "يكتب الملخص الإبداعي"),
              S("step", "It writes the script", "يكتب السكربت"),
              Q("Do you sign the script?", "هل توقّع السكربت؟", [
                B("yes", "نعم", [S("step", "The script is signed", "يُوقَّع السكربت")]),
                B("no", "لا", [S("end", "It is changed and shown again", "يُعدَّل ويُعرض من جديد")]),
              ]),
            ],
          },
          {
            head: T("2. Plan the look", "2. خطّط للشكل"),
            steps: [
              S("step", "It turns the script into a shot list", "يحوّل السكربت إلى قائمة لقطات"),
              S("step", "It gathers real captures, graphics and sounds", "يجمع لقطات ورسوماً وأصواتاً حقيقية"),
              S("step", "It builds the look, on cheap stills first", "يبني الشكل، على صور ثابتة رخيصة أولاً"),
              Q("Do you approve the look?", "هل تعتمد الشكل؟", [
                B("yes", "نعم", [S("step", "Motion and full renders can begin", "يمكن أن تبدأ الحركة والإخراج الكامل")]),
                B("no", "لا", [S("end", "It is changed and shown again", "يُعدَّل ويُعرض من جديد")]),
              ]),
            ],
          },
          {
            head: T("3. Sound, cut and check", "3. الصوت والقص والفحص"),
            steps: [
              S("step", "It makes the voice, the music and the effects", "يصنع الصوت والموسيقى والمؤثرات"),
              S("step", "It assembles the edit", "يركّب المونتاج"),
              S("step", "It renders the master of each version", "يُخرج النسخة الرئيسية لكل نسخة"),
              S("step", "It checks the master. A fail names the stage to redo", "يفحص النسخة. والفشل يسمّي المرحلة المطلوب إعادتها"),
            ],
          },
          {
            head: T("4. Approve and publish", "4. اعتمد وانشر"),
            steps: [
              S("step", "It prepares the exact version for your review", "يجهّز النسخة بعينها لمراجعتك"),
              Q("Do you approve this exact version?", "هل تعتمد هذه النسخة بعينها؟", [
                B("yes", "نعم", [S("step", "It goes to the CDN, and the public link is checked", "تُرفع إلى CDN ويُفحص الرابط العام")]),
                B("no", "لا", [S("end", "It is changed and shown again", "يُعدَّل ويُعرض من جديد")]),
              ]),
              S("step", "It prepares the publish package: caption, tags and link", "يجهّز حزمة النشر: الوصف والوسوم والرابط"),
              Q("Do you approve publishing there?", "هل تعتمد النشر هناك؟", [
                B("yes", "نعم", [S("end", "The package is approved. Nothing is posted by itself", "تُعتمد الحزمة. ولا يُنشر شيء من تلقاء نفسه")]),
                B("no", "لا", [S("end", "It is changed and shown again", "يُعدَّل ويُعرض من جديد")]),
              ]),
            ],
          },
        ],
      },
      {
        head: T("Who approves", "من يعتمد"),
        items: [
          T("You do. Claude shows you what is here, what it checked and what worries it, then waits.", "أنت. يعرض Claude ما هو موجود وما فحصه وما يقلقه، ثم ينتظر."),
          T("It never records the yes itself. It gives you the exact step and you take it.", "لا يسجّل الموافقة بنفسه أبداً. يعطيك الخطوة بعينها وتنفّذها أنت."),
          T("A yes belongs to one film and one version. Approving a version is not approving a post.", "الموافقة لفيلم واحد ونسخة واحدة. واعتماد نسخة ليس اعتماد منشور."),
          T("If you ask for changes, they go back to the stage that owns them.", "إن طلبت تعديلات عادت إلى المرحلة المسؤولة عنها."),
        ],
      },
      {
        head: T("What never happens without a yes", "ما لا يحدث دون موافقة"),
        items: [
          T("No visuals, audio, edit or render before the script is signed.", "لا مرئيات ولا صوت ولا مونتاج ولا إخراج قبل توقيع السكربت."),
          T("No generated clip and no full 3D render before the look is approved on stills.", "لا مقطع مولَّد ولا إخراج ثلاثي الأبعاد كامل قبل اعتماد الشكل على صور ثابتة."),
          T("A version cannot be approved until its check has passed. A new render voids the old approval.", "لا تُعتمد نسخة قبل نجاح فحصها. والإخراج الجديد يُبطل الموافقة القديمة."),
          T("Nothing goes to the CDN without the approval of that exact version.", "لا يُرفع شيء إلى CDN دون اعتماد تلك النسخة بعينها."),
          T("Nothing is posted without a separate publish approval that names the place.", "لا يُنشر شيء دون موافقة نشر منفصلة تسمّي المكان."),
        ],
      },
    ],
  },
  {
    id: `${ID}-orders`,
    parent: ID,
    title: T("Work orders", "أوامر العمل"),
    lead: T("A piece of a film that a person must make becomes a work order: a GitHub issue given to a teammate.", "قطعة من فيلم يجب أن يصنعها شخص تصبح أمر عمل: قضية على GitHub تُسند إلى زميل."),
    blocks: [
      {
        head: T("How an order goes", "كيف يمضي الأمر"),
        flow: [
          S("start", "A film needs a piece that a person must make", "يحتاج فيلم قطعة يجب أن يصنعها شخص"),
          S("step", "A ready form is filled in, with links only", "يُملأ نموذج جاهز، بروابط فقط"),
          S("step", "The order opens as an issue given to your teammate", "يُفتح الأمر كقضية تُسند إلى زميلك"),
          S("step", "Your teammate makes the piece and submits it in the Kun app", "يصنع زميلك القطعة ويرفعها من تطبيق كُن"),
          S("step", "The app uploads the files and posts the receipt on the issue", "يرفع التطبيق الملفات وينشر الإيصال على القضية"),
          S("end", "Your teammate adds one line for the next person", "يضيف زميلك سطراً واحداً للشخص التالي"),
        ],
      },
      {
        head: T("The kinds of order", "أنواع الأوامر"),
        items: [
          T("Blender scene: build a scene from the shot list and send a preview.", "مشهد بلندر: ابنِ مشهداً من قائمة اللقطات وأرسل معاينة."),
          T("Clip: one generated clip of 8 seconds at most, made in the Gemini app from the approved still.", "مقطع: مقطع مولَّد واحد لا يزيد على ٨ ثوانٍ، يُصنع في تطبيق Gemini من الصورة المعتمدة."),
          T("Image: one picture made in ChatGPT from a ready prompt, with no writing in it.", "صورة: صورة واحدة تُصنع في ChatGPT من تعليمات جاهزة، دون أي كتابة فيها."),
          T("Still: one picture made with Nano Banana in the Gemini app, from a ready prompt.", "لقطة ثابتة: صورة واحدة تُصنع بـNano Banana في تطبيق Gemini من تعليمات جاهزة."),
          T("Script: write the script of one piece, in the version's language and dialect.", "سكربت: اكتب سكربت قطعة واحدة، بلغة النسخة ولهجتها."),
          T("Storyboard: draft the shot list from the approved script, for the tool to check.", "قصة مصورة: اكتب قائمة اللقطات من السكربت المعتمد، لتفحصها الأداة."),
          T("Review: check a version against the list and report problems with their times. It approves nothing.", "مراجعة: افحص نسخة مقابل القائمة وأبلغ بالمشكلات وأوقاتها. ولا تعتمد شيئاً."),
        ],
      },
      {
        head: T("Other orders have their own page", "أوامر لها صفحاتها"),
        items: [
          T("Voiceover, FilmCraft assembly, motion graphics and capture.", "التعليق الصوتي، والتجميع في FilmCraft، والرسوم المتحركة، والتصوير."),
          T("Doing one that was given to you: My work order.", "لتنفيذ أمر أُسند إليك: «أمر عملي»."),
        ],
      },
      {
        head: T("Every order keeps", "ما يسري على كل أمر"),
        items: [
          T("One piece for one person. If something blocks you, say so on the issue.", "قطعة واحدة لشخص واحد. وإن عطّلك شيء فقله على القضية."),
          T("Generated people and places are marked illustrative, and no real student, parent or staff face appears.", "الأشخاص والأماكن المولَّدة تُعلَّم بأنها توضيحية، ولا يظهر وجه طالب أو ولي أمر أو موظف حقيقي."),
        ],
      },
    ],
  },
  ready(ID, "stage", T("Discuss a stage", "ناقش مرحلة"), T("For talking through one stage of a film, or changing what it decides. Nothing is changed until you lock it.", "لمناقشة مرحلة واحدة من فيلم، أو تغيير ما تقرره. ولا يتغير شيء حتى تقفلها."), {
    flow: [
      S("start", "You name a stage of a film", "تسمّي مرحلة من فيلم"),
      S("step", "It reads what the stage has decided, and its tool", "يقرأ ما قررته المرحلة وأداتها"),
      S("step", "It asks up to three questions, only if an answer would change it", "يسأل حتى ثلاثة أسئلة، فقط إن غيّرت الإجابة شيئاً"),
      S("step", "It says in a few lines what changes and why", "يقول في أسطر قليلة ما الذي يتغير ولماذا"),
      S("end", "You press Lock in the app to record it", "تضغط «قفل» في التطبيق لتسجيله"),
    ],
    say: [T("“Discuss the stage”", "«ناقش المرحلة»"), T("“Change the stage spec”", "«عدّل مواصفات المرحلة»")],
    needs: [T("The film and the stage.", "الفيلم والمرحلة.")],
    rules: [
      T("It writes nothing. The spec is recorded only when you lock it.", "لا يكتب شيئاً. وتُسجَّل المواصفات حين تقفلها فقط."),
      T("It never asks what the spec already says.", "لا يسأل عمّا تقوله المواصفات أصلاً."),
      T("It picks tools only from that stage's own list, cheapest first.", "يختار أدوات من قائمة تلك المرحلة فقط، الأرخص أولاً."),
      T("A paid tool is used only if you set it up on this computer, and nobody is asked to pay.", "لا تُستخدم أداة مدفوعة إلا إن أعددتها على هذا الجهاز، ولا يُطلب من أحد أن يدفع."),
    ],
  }),
  ready(ID, "tools", T("Tools check", "فحص الأدوات"), T("For checking that the video line is ready on this computer. It does not make a film.", "للتأكد من أن خط الفيديو جاهز على هذا الجهاز. ولا يصنع فيلماً."), {
    flow: [
      S("start", "You ask if the video tools are ready", "تسأل هل أدوات الفيديو جاهزة"),
      S("step", "It tests this computer: the video tools, the speech model, disk and power", "يختبر هذا الجهاز: أدوات الفيديو ونموذج الكلام والقرص والطاقة"),
      S("step", "It confirms Blender, FilmCraft and Claude really answer", "يتأكد أن Blender وFilmCraft وClaude تستجيب فعلاً"),
      S("step", "It saves the proof in a folder", "يحفظ الدليل في مجلد"),
      S("end", "You get a ✓ or ✗ per tool, and the fix for each ✗", "تصلك علامة ✓ أو ✗ لكل أداة، وإصلاح كل ✗"),
    ],
    say: [T("“Tools check”", "«فحص الأدوات»"), T("“Is Blender working?”", "«هل بلندر يعمل؟»")],
    needs: [T("Nothing. It checks this computer.", "لا شيء. يفحص هذا الجهاز.")],
    rules: [
      T("Installed is not enough: each tool has to answer.", "التثبيت لا يكفي: يجب أن تستجيب كل أداة."),
      T("It repairs only if you say yes. A repair can take up to 15 minutes.", "لا يصلح إلا إن قلت نعم. وقد يستغرق الإصلاح حتى ١٥ دقيقة."),
      T("It does not make the video.", "لا يصنع الفيديو."),
    ],
  }),
  ready(ID, "pickup", T("My work order", "أمر عملي"), T("For a work order on GitHub that is assigned to you.", "لأمر عمل على GitHub أُسند إليك."), {
    flow: [
      S("start", "You give the link of the order", "تعطي رابط الأمر"),
      S("step", "It reads the order and every link in it, and claims it", "يقرأ الأمر وكل رابط فيه ويستلمه"),
      S("step", "It builds the piece the order names", "يبني القطعة التي يسمّيها الأمر"),
      S("step", "You submit the files in the Kun app", "ترفع الملفات من تطبيق كُن"),
      S("end", "It replies on the issue with one line for the next person", "يرد على القضية بسطر واحد للشخص التالي"),
    ],
    say: [T("“My work order”", "«طلب العمل»"), T("“Start the order”", "«ابدأ الطلب»")],
    needs: [T("The link of the issue.", "رابط القضية.")],
    rules: [
      T("The issue is the whole specification. If a link does not open, ask on the issue.", "القضية هي المواصفات كلها. وإن لم يُفتح رابط فاسأل على القضية."),
      T("It does only what the order asks. If a decision is needed, it asks and waits.", "ينفّذ ما يطلبه الأمر فقط. وإن لزم قرار سأل وانتظر."),
      T("If this computer lacks a tool the order names, it says so first instead of improvising.", "إن نقصت هذا الجهاز أداة يسمّيها الأمر قال ذلك أولاً بدل الارتجال."),
    ],
  }),
]
