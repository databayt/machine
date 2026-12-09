// docs/stations/department/video-production - the Video folder's production and voiceover parts with their ready requests.
import type { Page } from "../../config.ts"
import { B, C, Q, ready, S, T } from "../helpers.ts"
import { ID, ONE_PIECE, ONE_STAGE, LOCKED, FREE } from "./video-phrases.ts"

export const VIDEO_PRODUCTION: Page[] = [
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
]
