// docs/stations/department/video-more - the Video folder's reference pages: Network, Toolkit, CDN, CRM and Voice.
// Written from kun/content/docs/video (network, toolkit, cdn, crm, voice) and kun/departments/video (toolkit.json, stages.json), in far fewer words.
import type { Page } from "../../config.ts"
import { B, S, T } from "../helpers.ts"
import { ID } from "./video-phrases.ts"

export const VIDEO_MORE: Page[] = [
  {
    id: `${ID}-network`,
    parent: ID,
    title: T("Network", "الشبكة"),
    lead: T(
      "The network is the whole line as one map, from the company to the tool at every stage. Open Video > Network in the app to see it with live lights.",
      "الشبكة هي الخط كله في خريطة واحدة، من الشركة إلى الأداة في كل مرحلة. افتح الفيديو > الشبكة في التطبيق لتراها بأضواء حيّة.",
    ),
    blocks: [
      {
        head: T("How a film travels", "كيف يمضي الفيلم"),
        flow: [
          S("start", "The company, then a repo, then a brand", "الشركة، ثم المستودع، ثم العلامة"),
          S("step", "The film's type: promote, teach, inform or value", "نوع الفيلم: ترويج أو تعليم أو إعلام أو قيمة"),
          S("step", "The 14 stages, each with a tool", "المراحل الأربع عشرة، لكل منها أداة"),
          S("step", "Four stages are gates, where a person signs", "أربع مراحل بوابات، يوقّع عندها شخص"),
          S("end", "The tool does the stage, or the line stops and waits", "تنفّذ الأداة المرحلة، أو يتوقف الخط وينتظر"),
        ],
      },
      {
        head: T("Reading the map", "قراءة الخريطة"),
        items: [
          T("Pick a repo, then a brand. Choose a type to light its route; skipped stages are grey.", "اختر مستودعاً ثم علامة. اختر نوعاً لتضيء طريقه؛ والمراحل المتخطاة رمادية."),
          T("At each stage the cheapest free tool wins. A paid one is used only if it is set up on that computer.", "في كل مرحلة تفوز الأداة المجانية الأرخص. ولا تُستخدم المدفوعة إلا إن أُعدّت على ذلك الجهاز."),
          T("The app shows which stage runs now and which tools are ready here.", "يُظهر التطبيق أي مرحلة تعمل الآن وأي الأدوات جاهزة هنا."),
        ],
      },
    ],
  },
  {
    id: `${ID}-toolkit`,
    parent: ID,
    title: T("Toolkit", "عدة الأدوات"),
    lead: T(
      "The toolkit is every tool the video line can use, with where it stands. Each stage has a ladder of tools, cheapest first.",
      "عدة الأدوات هو كل أداة يستعملها خط الفيديو، وأين تقف. ولكل مرحلة سلّم أدوات، الأرخص أولاً.",
    ),
    blocks: [
      {
        head: T("The three states", "الحالات الثلاث"),
        flow: [
          S("start", "Used: a stage runs it today", "مستعملة: مرحلة تشغّلها اليوم"),
          S("step", "Staged: wanted, not wired, and it costs nothing until a decision", "مُجهَّزة: مطلوبة وغير موصولة، ولا تكلّف شيئاً حتى يصدر قرار"),
          S("end", "Reference: kept to read, not to run", "مرجع: للقراءة لا للتشغيل"),
        ],
      },
      {
        head: T("Used today", "المستعمل اليوم"),
        items: [
          T("FilmCraft and video-use cut the edit; auto-editor trims silence; mlx-whisper makes the captions (Apple only).", "FilmCraft وvideo-use للمونتاج؛ وauto-editor يحذف الصمت؛ وmlx-whisper يصنع الترجمة (أجهزة Apple فقط)."),
          T("Blender makes 3D scenes. HyperFrames makes motion graphics, with media-use and its registry of ready blocks.", "Blender للمشاهد ثلاثية الأبعاد. وHyperFrames للرسوم المتحركة، ومعه media-use وسجلّ قوالب جاهزة."),
          T("Chatterbox makes the voice. FFmpeg does every encode and the loudness and VMAF checks.", "Chatterbox يصنع الصوت. وFFmpeg يتولى كل ترميز وفحص الجهارة وVMAF."),
        ],
      },
      {
        head: T("The ladder and the money", "السلّم والمال"),
        items: [
          T("A rung that costs money is used only when a person has set it up on that computer.", "الدرجة التي تكلّف مالاً لا تُستعمل إلا إذا أعدّها شخص على ذلك الجهاز."),
          T("Otherwise the line takes the next free rung. Nobody is asked to pay.", "وإلا أخذ الخط الدرجة المجانية التالية. ولا يُطلب من أحد أن يدفع."),
          T("The paid ones are Higgsfield, Veo by API, fal, ElevenLabs and Epidemic Sound. Each needs a decision first.", "المدفوعة: Higgsfield وVeo عبر API وfal وElevenLabs وEpidemic Sound. وكل منها يحتاج قراراً أولاً."),
          T("Staged: faster-whisper for Windows, WhisperX, DaVinci Resolve, c2patool and a few more. Plugins lists them.", "المُجهَّزة: faster-whisper لويندوز وWhisperX وDaVinci Resolve وc2patool وغيرها. وتسردها الإضافات."),
        ],
      },
    ],
  },
  {
    id: `${ID}-cdn`,
    parent: ID,
    title: T("CDN", "الرفع"),
    lead: T(
      "Every finished film is served from cdn.databayt.org, and a film gets there only through `produce ship`.",
      "كل فيلم منتهٍ يُقدَّم من cdn.databayt.org، ولا يصل إليه إلا عبر produce ship.",
    ),
    blocks: [
      {
        head: T("How a film ships", "كيف يُرفع الفيلم"),
        flow: [
          S("start", "The exact revision is approved and its QA has passed", "المراجعة بعينها معتمدة وفحصها ناجح"),
          S("step", "A dry run prints every key it would write", "تجربة بلا رفع تطبع كل مفتاح سيُكتب"),
          S("step", "`produce ship` uploads the master, poster, captions and web-720.mp4", "produce ship يرفع الملف الرئيسي والملصق والترجمة وweb-720.mp4"),
          S("ask", "Does every file answer with the right type and size?", "هل يستجيب كل ملف بالنوع والحجم الصحيحين؟", undefined, undefined, [
            B("no", "لا", [S("end", "The cdn stage stays open", "تبقى مرحلة الرفع مفتوحة")]),
            B("yes", "نعم", [S("end", "The cdn stage is done, and the publish gate can open", "تكتمل مرحلة الرفع، وتُفتح بوابة النشر")]),
          ]),
        ],
      },
      {
        head: T("The keys", "المفاتيح"),
        items: [
          T("A film's key is <brand>/video/<type>/<subject>/<version>/<name>. The version is a market and a language, such as sd-ar.", "مفتاح الفيلم: <brand>/video/<type>/<subject>/<version>/<name>. والنسخة سوق ولغة، مثل sd-ar."),
          T("Each revision is also kept under _v/V001/ and is immutable: it is never rewritten, a changed master needs a new revision.", "وتُحفظ كل مراجعة تحت _v/V001/ ولا تتغير: لا تُعاد كتابتها، والنسخة المتغيرة تحتاج مراجعة جديدة."),
          T("The stable keys are overwritten at a new approval, and the cache is cleared for exactly that file.", "المفاتيح الثابتة تُستبدل عند اعتماد جديد، ويُمسح الكاش لذلك الملف وحده."),
          T("Tutorials and product clips use another key, <repo>/<lang>/<route>, owned by shoot and record.", "الشروحات ومقاطع المنتج لها مفتاح آخر، <repo>/<lang>/<route>، تملكه shoot وrecord."),
        ],
      },
    ],
  },
  {
    id: `${ID}-crm`,
    parent: ID,
    title: T("CRM", "العملاء"),
    lead: T(
      "Video meets the CRM in three small ways: a shipped film fills the funnel's video, a deal can ask for a film, and a message carries the film's link.",
      "يلتقي الفيديو بنظام العملاء بثلاث طرق صغيرة: فيلم منشور يملأ فيديو القمع، وصفقة تطلب فيلماً، ورسالة تحمل رابط الفيلم.",
    ),
    blocks: [
      {
        head: T("From a deal to a film to a message", "من صفقة إلى فيلم إلى رسالة"),
        flow: [
          S("start", "A salesperson says what a deal wants: the school, the market, the question to answer", "يقول البائع ما تريده الصفقة: المدرسة والسوق والسؤال المطلوب جوابه"),
          S("step", "The formula video.request.deal turns it into a film request", "الوصفة video.request.deal تحوّله إلى طلب فيلم"),
          S("step", "The film goes through the line and ships to the CDN", "يمر الفيلم بالخط ويُرفع إلى الشبكة"),
          S("step", "`video-funnel show` prints the funnel's video and checks it answers", "video-funnel show يطبع فيديو القمع ويتأكد أنه يستجيب"),
          S("end", "`video-funnel link` swaps the film in; a person commits the file", "video-funnel link يضع الفيلم مكانه؛ ويودع الشخص الملف"),
        ],
      },
      {
        head: T("What to know", "ما يجب معرفته"),
        items: [
          T("link writes nothing without --apply, never touches the CRM, and refuses a film that is not shipped or not on the CDN.", "link لا يكتب شيئاً دون --apply، ولا يمس نظام العملاء، ويرفض فيلماً غير منشور أو خارج الشبكة."),
          T("The app shows a film in a message only if its link is on cdn.databayt.org.", "يعرض التطبيق فيلماً في رسالة فقط إن كان رابطه على cdn.databayt.org."),
          T("Not built yet: a button in Sales, plays written to a company, and the film on a company's touch.", "غير مبني بعد: زر في المبيعات، ومشاهدات تُكتب على الشركة، والفيلم على لمسة الشركة."),
        ],
      },
    ],
  },
  {
    id: `${ID}-voice`,
    parent: ID,
    title: T("Voice", "المساعد الصوتي"),
    lead: T(
      "With Video picked, the app's voice answers from these docs and hands real work to the chat. It never does the work itself.",
      "حين يُختار الفيديو، يجيب صوت التطبيق من هذه الوثائق ويسلّم العمل الفعلي إلى المحادثة. ولا ينفّذه بنفسه.",
    ),
    blocks: [
      {
        head: T("One turn", "دورة واحدة"),
        flow: [
          S("start", "You speak, then pause", "تتكلم ثم تتوقف"),
          S("step", "The server searches the docs of the place you picked, narrowest first", "يبحث الخادم في وثائق المكان المختار، الأضيق أولاً"),
          S("step", "It adds a short note from the ledger and the film mirror", "يضيف ملاحظة قصيرة من السجل ومرآة الأفلام"),
          S("ask", "Is it a question or real work?", "هل هو سؤال أم عمل فعلي؟", undefined, undefined, [
            B("question", "سؤال", [S("end", "It answers aloud, and you can interrupt it", "يجيب بصوت مسموع، ويمكنك مقاطعته")]),
            B("work", "عمل", [S("end", "It names the department and hands the request to the chat", "يسمّي القسم ويسلّم الطلب إلى المحادثة")]),
          ]),
        ],
      },
      {
        head: T("What it knows", "ما يعرفه"),
        items: [
          T("These docs: what a gate or a stage is, which tool is on which ladder, what media-qa checks.", "هذه الوثائق: ما البوابة وما المرحلة، وأي أداة على أي سلّم، وماذا يفحص media-qa."),
          T("A short note from the ledger with each turn: the film that changed last and its next stage, the gates waiting, and how many other films are open.", "ملاحظة قصيرة من السجل مع كل دورة: آخر فيلم تغيّر ومرحلته التالية، والبوابات المنتظِرة، وعدد الأفلام المفتوحة الأخرى."),
          T("The film mirror: a summary of each film, with no script text and no media. Films waiting on a person come first.", "مرآة الأفلام: ملخص لكل فيلم، بلا نص سكربت ولا وسائط. والأفلام المنتظِرة لشخص أولاً."),
          T("The app sends both. Kun uses them once its deploy carries the films route. An older kun ignores the note, and the app then waits an hour before it offers the mirror again.", "يرسلهما التطبيق معاً. ويستعملهما kun حين يحمل نشره مسار الأفلام. أما kun الأقدم فيتجاهل الملاحظة، وينتظر التطبيق ساعة قبل أن يعرض المرآة من جديد."),
        ],
      },
      {
        head: T("Say it like this", "قلها هكذا"),
        items: [
          T("“Continue the intro film.” It goes to the continue formula, with the type set to introduction.", "«كمّل فيلم المقدمة». تذهب إلى وصفة المتابعة، والنوع مقدمة."),
          T("“What is stalled?” and “Plan the intro film for hogwarts.” each reach their own formula.", "«ما المتوقف؟» و«خطط فيلم المقدمة لhogwarts». كل منهما يصل إلى وصفته."),
          T("Not built yet: the app's own routing has not been checked against these phrases (kun#449).", "غير مبني بعد: لم يُفحص توجيه التطبيق نفسه بهذه العبارات (kun#449)."),
        ],
      },
    ],
  },
]
