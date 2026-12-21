// chat — the words of the question a long run asks first (run-extras.tsx), and of its stops.
export const extras = {
  needsRepo: { en: "choose a repo", ar: "اختر مستودعاً" },
  askTitle: { en: "Start a long run?", ar: "أنبدأ تشغيلاً طويلاً؟" },
  ask: {
    en: "It opens a GitHub issue with these words in {repo}. Anyone who can see that repo can read them. Then this computer works on it alone for up to 8 hours. Only these words go, not this chat.",
    ar: "يفتح قضية على GitHub بهذه الكلمات في {repo}. ويقرؤها كل من يرى ذلك المستودع. ثم يعمل عليها هذا الحاسوب وحده حتى 8 ساعات. تذهب هذه الكلمات وحدها، لا هذه المحادثة.",
  },
  askPrivate: {
    en: "This department is private, so the issue with these words goes to the company's private repo. Then this computer works in {repo} alone for up to 8 hours. Only these words go, not this chat.",
    ar: "هذا القسم خاص، فتذهب القضية بهذه الكلمات إلى مستودع الشركة الخاص. ثم يعمل هذا الحاسوب وحده في {repo} حتى 8 ساعات. تذهب هذه الكلمات وحدها، لا هذه المحادثة.",
  },
  noFree: { en: "This department is private, so it never runs on a free model. Press shift+tab in the box to leave free models, then start.", ar: "هذا القسم خاص، فلا يعمل أبداً على نموذج مجاني. اضغط shift+tab في المربع للخروج من النماذج المجانية ثم ابدأ." },
  byFree: { en: "It runs on free models; a step that fails twice gets one try on your Claude.", ar: "يعمل على نماذج مجانية، والخطوة التي تفشل مرتين تأخذ محاولة واحدة على Claude الخاص بك." },
  byPaid: { en: "It runs on your Claude plan.", ar: "يعمل على اشتراك Claude الخاص بك." },
  left: { en: "What you attached does not go along.", ar: "ما أرفقته لا يذهب معها." },
  start: { en: "Start", ar: "ابدأ" },
  starting: { en: "Starting…", ar: "جارٍ البدء…" },
  notNow: { en: "Not now", ar: "ليس الآن" },
  started: { en: "The long run started. Its steps are on", ar: "بدأ التشغيل الطويل. خطواته على" },
  stopPrivate: { en: "This chat holds a client record, so its words never go into an issue. Press shift+tab to turn the long run off.", ar: "تحمل هذه المحادثة سجل عميل، فلا تذهب كلماتها إلى قضية. اضغط shift+tab لإيقاف التشغيل الطويل." },
  stopRepo: { en: "A long run needs a repo. Choose one, then send again.", ar: "يحتاج التشغيل الطويل إلى مستودع. اختر واحداً ثم أرسل من جديد." },
  stopLong: { en: "The goal is too long for a long run: 2,000 characters at most.", ar: "الهدف أطول مما يقبله التشغيل الطويل: 2000 حرف على الأكثر." },
  stopEmpty: { en: "A long run needs its goal in words.", ar: "يحتاج التشغيل الطويل إلى هدف مكتوب." },
} as const;
