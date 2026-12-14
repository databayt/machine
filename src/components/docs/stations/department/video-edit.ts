// docs/stations/department/video-edit - the Video folder's edit and capture parts with their ready requests.
import type { Page } from "../../config.ts"
import { C, ready, S, T } from "../helpers.ts"
import { ID, ONE_PIECE, ONE_STAGE, LOCKED } from "./video-phrases.ts"

export const VIDEO_EDIT: Page[] = [
  // edit
  {
    id: `${ID}-edit`,
    parent: ID,
    title: T("Editing", "المونتاج"),
    lead: T("Editing owns the visual, edit and render stages: it builds the look, assembles and captions the film, renders its masters, and cuts reels from real footage.", "المونتاج يملك مراحل المرئيات والمونتاج والإخراج: يبني الشكل، ويجمّع الفيلم ويترجمه، ويُخرج نسخه الرئيسية، ويقصّ ريلز من لقطات حقيقية."),
    blocks: [
      {
        head: T("Ready requests", "طلبات جاهزة"),
        cards: [
          C(`${ID}-edit-assembly`, "Clapperboard", "Assemble a piece in FilmCraft.", "جمّع قطعة في FilmCraft."),
          C(`${ID}-edit-edit`, "Scissors", "Assemble the edit of one version.", "ركّب مونتاج نسخة واحدة."),
          C(`${ID}-edit-render`, "Clapperboard", "Render the master and check it.", "أخرج الملف الرئيسي وافحصه."),
          C(`${ID}-edit-reel`, "Scissors", "A short reel with Arabic captions.", "ريلز قصيرة بترجمة عربية."),
          C(`${ID}-edit-motion`, "Sparkles", "A title card or an end card.", "بطاقة عنوان أو بطاقة ختام."),
        ],
      },
      { head: T("Where it works", "أين يعمل"), items: [T("Its skill: edit.", "مهارته: edit.")] },
    ],
  },
  ready(`${ID}-edit`, "assembly", T("Assembly", "التجميع"), T("For a work order that asks you to assemble a piece in FilmCraft.", "لأمر عمل يطلب منك تجميع قطعة في FilmCraft."), {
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
  ready(`${ID}-edit`, "edit", T("Edit", "المونتاج"), T("For the edit of one version of a film.", "لمونتاج نسخة واحدة من فيلم."), {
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
  ready(`${ID}-edit`, "render", T("Render", "الإخراج"), T("For the master file of one version.", "للملف الرئيسي لنسخة واحدة."), {
    flow: [
      S("start", "You name the version", "تسمّي النسخة"),
      S("step", "It renders the master from the edit", "يُخرج الملف الرئيسي من المونتاج"),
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
  ready(`${ID}-edit`, "reel", T("Reel", "الريلز"), T("For a short reel cut from a video you already have.", "لريلز قصيرة مقصوصة من فيديو لديك."), {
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
  ready(`${ID}-edit`, "motion", T("Motion", "الحركة"), T("For a work order that asks for a title card, a counter, a price card or an end card.", "لأمر عمل يطلب بطاقة عنوان أو عدّاداً أو بطاقة سعر أو بطاقة ختام."), {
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
    lead: T("Capture owns the assets stage: it records the real product, the only proof of a claim in a film.", "التصوير يملك مرحلة الأصول: يسجّل المنتج الحقيقي، وهو الدليل الوحيد على أي ادعاء في الفيلم."),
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
  ready(`${ID}-capture`, "order", T("Order", "الطلب"), T("For a work order that asks you to record a flow of the product.", "لأمر عمل يطلب منك تسجيل مسار من المنتج."), {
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
  ready(`${ID}-capture`, "assets", T("Assets", "الأصول"), T("For everything the shot list needs: captures, graphics, stills and sounds.", "لكل ما تحتاجه قائمة اللقطات: لقطات ورسوم وصور وأصوات."), {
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
]
