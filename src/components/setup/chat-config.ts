// setup — the words of the setup chat and its GitHub cards.
export const chatCopy = {
  asked: { en: "Fix everything", ar: "أصلح كل شيء" },
  intro: {
    en: "I install and repair what I can. Anything only you can do shows below, one step at a time.",
    ar: "أثبّت وأصلح ما أستطيع. وما لا يقدر عليه غيرك يظهر في الأسفل، خطوة بعد خطوة.",
  },
  install: { en: "Installing what is missing", ar: "تثبيت الناقص" },
  doctor: { en: "The doctor is fixing the rest", ar: "الطبيب يصلح الباقي" },
  agent: { en: "An agent is fixing what is left", ar: "وكيل يصلح ما تبقّى" },
  done: { en: "Finished. {n} steps still need work.", ar: "انتهيت. بقي {n} من الخطوات." },
  doneAll: { en: "Finished. This computer is ready.", ar: "انتهيت. الجهاز جاهز." },
  stopped: { en: "Stopped.", ar: "أوقفتُ العمل." },
  failed: { en: "It did not finish.", ar: "لم يكتمل." },
  fixedCount: { en: "Fixed: {n}", ar: "أُصلح: {n}" },
  later: { en: "Anything you finish now is checked when this run ends.", ar: "ما تنجزه الآن يُفحص عند انتهاء التشغيل." },
  stop: { en: "Stop", ar: "أوقف" },
  again: { en: "Fix everything", ar: "أصلح كل شيء" },
  settings: { en: "Settings", ar: "الإعدادات" },
  ask: { en: "Ask Kun about this", ar: "اسأل كُن عن هذا" },
  askPrompt: {
    en: "My computer setup is not finished. These steps still need work: {steps}. Tell me what each one needs from me.",
    ar: "تجهيز جهازي لم يكتمل. هذه الخطوات ما زالت تحتاج عملاً: {steps}. قل لي ما المطلوب مني في كل واحدة.",
  },
}

export const githubCopy = {
  question: { en: "Do you have a GitHub account?", ar: "هل لديك حساب GitHub؟" },
  have: { en: "Yes, sign me in", ar: "نعم، سجّل دخولي" },
  none: { en: "No, create one", ar: "لا، أنشئ واحداً" },
  create: {
    en: "On the page press “Create an account” and finish the sign-up. Then sign in there and the code below is filled for you. If GitHub shows its home page instead, close the page and open it again.",
    ar: "في الصفحة اضغط «Create an account» وأكمل التسجيل. ثم سجّل الدخول هناك ويُملأ الرمز أدناه عنك. وإن ظهرت صفحة GitHub الرئيسية فأغلق الصفحة وافتحها من جديد.",
  },
  starting: { en: "Asking GitHub for a code…", ar: "جارٍ طلب رمز من GitHub…" },
  code: { en: "Your one-time code", ar: "رمزك المؤقت" },
  accept: { en: "Accept the invitation", ar: "اقبل الدعوة" },
  accepting: { en: "Accepting…", ar: "جارٍ القبول…" },
  noInvite: {
    en: "It could not be accepted from here. Ask Abdout for the invitation if you have none, or accept it on GitHub's page.",
    ar: "تعذّر قبولها من هنا. اطلب الدعوة من عبدوت إن لم تصلك، أو اقبلها في صفحة GitHub.",
  },
  invitePage: { en: "Open the invitation page", ar: "افتح صفحة الدعوة" },
}
