// docs/stations/department/video-loose - the Video folder's loose pages: the film line, work orders and loose requests.
import type { Page } from "../../config.ts"
import { B, Q, ready, S, T } from "../helpers.ts"
import { ID } from "./video-phrases.ts"

export const VIDEO_LOOSE: Page[] = [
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
          T("Script and storyboard writing: in the Script part.", "كتابة السكربت والقصة المصورة: في جزء السكربت."),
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
