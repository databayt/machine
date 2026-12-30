// space — every string of the screen and the first areas a person or a company starts from, en + ar.
import type { Copy } from "../chat/config.ts"
import type { SpaceKind } from "./types.ts"

export const copy = {
  title: { en: "Who Kun works for", ar: "لمن يعمل كُن" },
  nav: { en: "Works for", ar: "يعمل لصالح" },
  hint: { en: "databayt, you, or your company", ar: "داتابايت، أو أنت، أو شركتك" },
  databayt: { en: "databayt", ar: "داتابايت" },
  person: { en: "Me", ar: "أنا" },
  company: { en: "My company", ar: "شركتي" },
  databaytNote: { en: "Kun works with databayt's departments, tasks and memory.", ar: "يعمل كُن بأقسام داتابايت ومهامها وذاكرتها." },
  ownNote: {
    en: "Kun knows only what you write here and the folder you choose. It sends nothing to databayt. Your chats go to the AI account you signed in with on this computer.",
    ar: "لا يعرف كُن إلا ما تكتبه هنا والمجلد الذي تختاره، ولا يرسل شيئاً إلى داتابايت. تذهب محادثاتك إلى حساب الذكاء الاصطناعي الذي سجّلت الدخول به على هذا الجهاز.",
  },
  personName: { en: "Your name", ar: "اسمك" },
  companyName: { en: "Company name", ar: "اسم الشركة" },
  personAbout: { en: "About you", ar: "عنك" },
  companyAbout: { en: "About the company", ar: "عن الشركة" },
  personAboutHint: { en: "What you do, where you live, what you are working toward", ar: "ماذا تعمل، وأين تعيش، وما الذي تسعى إليه" },
  companyAboutHint: { en: "What you sell, to whom, where, and in which currency", ar: "ماذا تبيعون، ولمن، وأين، وبأي عملة" },
  rules: { en: "How Kun should work", ar: "كيف يعمل كُن معك" },
  rulesHint: { en: "For example: answer in Arabic, keep it short, ask before you change a file", ar: "مثلاً: أجب بالعربية، واختصر، واسأل قبل تعديل أي ملف" },
  folder: { en: "Your files", ar: "ملفاتك" },
  folderHint: { en: "One folder Kun may read and write", ar: "مجلد واحد يقرأ منه كُن ويكتب فيه" },
  choose: { en: "Choose a folder", ar: "اختر مجلداً" },
  clear: { en: "Remove", ar: "أزِل" },
  areas: { en: "Areas", ar: "المجالات" },
  areasHint: { en: "The parts of your work. Each has its own instructions and its own ready requests.", ar: "أجزاء عملك. لكل مجال تعليماته وطلباته الجاهزة." },
  areaName: { en: "Area name", ar: "اسم المجال" },
  areaAbout: { en: "What Kun should know and do here", ar: "ما الذي يعرفه كُن ويفعله هنا" },
  starters: { en: "Ready requests, one on each line", ar: "طلبات جاهزة، طلب في كل سطر" },
  addArea: { en: "Add an area", ar: "أضف مجالاً" },
  removeArea: { en: "Remove this area", ar: "أزِل هذا المجال" },
  save: { en: "Save", ar: "حفظ" },
  saveRestart: { en: "Save and restart Kun", ar: "احفظ وأعد تشغيل كُن" },
  saved: { en: "Saved. New chats use it.", ar: "تم الحفظ. تستخدمه المحادثات الجديدة." },
  export: { en: "Save as a file to share", ar: "احفظه ملفاً للمشاركة" },
  import: { en: "Open a shared file", ar: "افتح ملفاً مشتركاً" },
  shareNote: { en: "The file holds the words on this page, without your folder. A colleague opens it here, reads it and saves.", ar: "في الملف كلمات هذه الصفحة دون مجلدك. يفتحه زميلك هنا ويقرؤه ثم يحفظ." },
  exported: { en: "File saved.", ar: "حُفظ الملف." },
  imported: { en: "Read it, then save.", ar: "اقرأه ثم احفظ." },
  homeEmpty: { en: "This area has no ready requests yet.", ar: "لا طلبات جاهزة في هذا المجال بعد." },
  fromInstall: { en: "Use Kun for myself or my company", ar: "أريد كُن لنفسي أو لشركتي" },
  edit: { en: "Change your areas", ar: "عدّل مجالاتك" },
} satisfies Record<string, Copy>

/** The codes Rust and the page refuse with. */
export const problems: Record<string, Copy> = {
  no_name: { en: "Write a name first.", ar: "اكتب الاسم أولاً." },
  no_area: { en: "Add at least one area with a name.", ar: "أضف مجالاً واحداً على الأقل وسمّه." },
  too_many: { en: "At most 8 areas, with 6 ready requests each.", ar: "ثمانية مجالات على الأكثر، ولكل منها ستة طلبات جاهزة." },
  too_long: { en: "One of the texts is too long.", ar: "أحد النصوص طويل جداً." },
  bad_text: { en: "One of the texts has characters that cannot be saved.", ar: "في أحد النصوص رموز لا يمكن حفظها." },
  bad_folder: { en: "Choose a folder inside your home folder, not the home folder itself.", ar: "اختر مجلداً داخل مجلد المنزل، لا مجلد المنزل نفسه." },
  damaged: { en: "Your saved setup cannot be read. Write it again and save, or go back to databayt.", ar: "تعذّرت قراءة إعدادك المحفوظ. اكتبه من جديد واحفظه، أو عُد إلى داتابايت." },
  bad_file: { en: "This is not a file saved from this page.", ar: "هذا ليس ملفاً محفوظاً من هذه الصفحة." },
  other: { en: "It could not be saved. Try again.", ar: "تعذّر الحفظ. حاول مرة أخرى." },
}

interface Start {
  name: Copy
  about: Copy
  starters: Copy[]
}

export const STARTS: Record<SpaceKind, Start[]> = {
  person: [
    {
      name: { en: "My day", ar: "يومي" },
      about: { en: "Plan the day, keep the list short, and help me finish what I start.", ar: "خطط يومي، واجعل القائمة قصيرة، وساعدني على إنهاء ما أبدأ." },
      starters: [
        { en: "Help me plan today. Ask me what I have to do.", ar: "ساعدني على تخطيط اليوم. اسألني عمّا عليّ فعله." },
        { en: "Break a big task of mine into small steps.", ar: "قسّم مهمة كبيرة عندي إلى خطوات صغيرة." },
      ],
    },
    {
      name: { en: "Writing", ar: "الكتابة" },
      about: { en: "Write and correct messages, letters and documents in my voice.", ar: "اكتب الرسائل والخطابات والمستندات وصحّحها بأسلوبي." },
      starters: [
        { en: "Write a message for me. Ask who it is for and what I want to say.", ar: "اكتب لي رسالة. اسألني لمن هي وماذا أريد أن أقول." },
        { en: "Correct a text and tell me what you changed.", ar: "صحّح نصاً وأخبرني بما غيّرته." },
      ],
    },
    {
      name: { en: "Learning", ar: "التعلّم" },
      about: { en: "Teach me step by step, with examples, and check that I understood.", ar: "علّمني خطوة بخطوة مع أمثلة، وتأكد أنني فهمت." },
      starters: [
        { en: "Teach me something new. Ask what I want to learn and what I know.", ar: "علّمني شيئاً جديداً. اسألني ماذا أريد أن أتعلم وما أعرفه." },
        { en: "Summarise a document from my folder.", ar: "لخّص مستنداً من مجلدي." },
      ],
    },
  ],
  company: [
    {
      name: { en: "Customers", ar: "العملاء" },
      about: { en: "Answer customers clearly and politely. Never promise a price or a date that is not written in our files.", ar: "أجب العملاء بوضوح ولطف. لا تَعِد بسعر أو موعد غير مكتوب في ملفاتنا." },
      starters: [
        { en: "Write a reply to a customer. I will paste their message.", ar: "اكتب رداً على عميل. سألصق رسالته." },
        { en: "Write an offer for a new customer. Ask me what you need.", ar: "اكتب عرضاً لعميل جديد. اسألني عمّا تحتاجه." },
      ],
    },
    {
      name: { en: "Money", ar: "المال" },
      about: { en: "Help with invoices, costs and simple reports. Show how each number was reached.", ar: "ساعد في الفواتير والتكاليف والتقارير البسيطة. بيّن كيف حُسب كل رقم." },
      starters: [
        { en: "Make an invoice. Ask me for the details.", ar: "أنشئ فاتورة. اسألني عن التفاصيل." },
        { en: "Read the sheets in our folder and tell me where the money went.", ar: "اقرأ الجداول في مجلدنا وأخبرني أين ذهب المال." },
      ],
    },
    {
      name: { en: "Team", ar: "الفريق" },
      about: { en: "Write plans, meeting notes and work instructions the team can follow.", ar: "اكتب الخطط ومحاضر الاجتماعات وتعليمات العمل ليتبعها الفريق." },
      starters: [
        { en: "Turn my meeting notes into a list of tasks with names.", ar: "حوّل ملاحظات اجتماعي إلى قائمة مهام بأسماء أصحابها." },
        { en: "Write instructions for a job someone does every week.", ar: "اكتب تعليمات لعمل يقوم به شخص كل أسبوع." },
      ],
    },
  ],
}
