// install — every string of the Install screen, ar + en. Plain words; no step ids shown raw when a word exists.
export const copy = {
  title: { en: "Setting up this computer", ar: "تجهيز هذا الجهاز" },
  lead: { en: "Kun installs everything by itself. You only act when it says so.", ar: "يثبّت كُن كل شيء بنفسه. لا تتدخّل إلا حين يطلب منك ذلك." },
  fetching: { en: "Getting the install files", ar: "جلب ملفات التثبيت" },
  privileged: { en: "Allow Kun to set up this computer. Type your computer password in the window that opened.", ar: "اسمح لكُن بتجهيز هذا الجهاز. اكتب كلمة مرور جهازك في النافذة التي فُتحت." },
  bootstrap: { en: "Installing the tools", ar: "تثبيت الأدوات" },
  done: { en: "Done. Opening setup", ar: "اكتمل. نفتح الإعداد" },
  yourTurn: { en: "Your turn", ar: "دورك" },
  yourTurnFallback: { en: "Finish signing in on the page below.", ar: "أكمل تسجيل الدخول في الصفحة أدناه." },
  code: { en: "Your GitHub code", ar: "رمز GitHub الخاص بك" },
  codeHelp: { en: "Kun types it for you. If it does not, type this code on the GitHub page.", ar: "يكتبه كُن عنك. وإن لم يفعل فاكتب هذا الرمز في صفحة GitHub." },
  touches: { en: "Prompts so far", ar: "الطلبات حتى الآن" },
  failed: { en: "The install stopped", ar: "توقّف التثبيت" },
  cancelled: { en: "Cancelled.", ar: "أُلغي." },
  retry: { en: "Try again", ar: "حاول مجدداً" },
  cancel: { en: "Cancel", ar: "إلغاء" },
  terminal: { en: "Use Terminal instead", ar: "استخدم الطرفية بدلاً من ذلك" },
  terminalLine: { en: "Run this in Terminal:", ar: "شغّل هذا في الطرفية:" },
  skipped: { en: "Skipped, you can finish it later in Setup", ar: "تُرك، يمكنك إكماله لاحقاً في الإعداد" },
  pickTitle: { en: "Which AI do you use?", ar: "أي ذكاء اصطناعي تستخدم؟" },
  pickLead: { en: "Kun sets up your computer with an AI helper. Choose yours.", ar: "يجهّز كُن جهازك بمساعد ذكي. اختر مساعدك." },
  brainReady: { en: "AI helper ready", ar: "المساعد الذكي جاهز" },
  fixing: { en: "Kun's AI is fixing this…", ar: "ذكاء كُن يصلح هذا الآن…" },
  fixed: { en: "fixed", ar: "تم الإصلاح" },
  gaveUp: { en: "Kun's AI could not fix it", ar: "لم يستطع ذكاء كُن إصلاحه" },
  signIn: { en: "Sign in to your AI", ar: "سجّل الدخول إلى مساعدك الذكي" },
  signInHelp: { en: "Kun fills this in for you. If the page below does not move on, open the link and type the code yourself.", ar: "يملؤه كُن عنك. وإن لم تتحرك الصفحة أدناه فافتح الرابط واكتب الرمز بنفسك." },
  link: { en: "Link", ar: "الرابط" },
  copy: { en: "Copy", ar: "نسخ" },
  copied: { en: "Copied", ar: "نُسخ" },
  openLink: { en: "Open the link", ar: "افتح الرابط" },
  codeLabel: { en: "Code", ar: "الرمز" },
  banner: { en: "Kun needs you to finish signing in", ar: "يحتاج كُن أن تُكمل تسجيل الدخول" },
  bannerGo: { en: "Open Install", ar: "افتح التثبيت" },
} as const

/** The four answers to "Which AI do you use?": the name, and one plain line under it. */
export const picks: Record<"codex" | "claude" | "agy" | "none", { name: { en: string; ar: string }; line: { en: string; ar: string } }> = {
  codex: {
    name: { en: "ChatGPT", ar: "ChatGPT" },
    line: { en: "We'll install it and you sign in with your own account.", ar: "نثبّته وتسجّل الدخول بحسابك أنت." },
  },
  claude: {
    name: { en: "Claude", ar: "Claude" },
    line: { en: "We'll install it and you sign in with your own account.", ar: "نثبّته وتسجّل الدخول بحسابك أنت." },
  },
  agy: {
    name: { en: "Gemini", ar: "Gemini" },
    line: { en: "We'll install it and you sign in with your own account.", ar: "نثبّته وتسجّل الدخول بحسابك أنت." },
  },
  none: {
    name: { en: "None / not sure", ar: "لا شيء / لست متأكداً" },
    line: { en: "Kun uses a free AI to set things up.", ar: "يستخدم كُن ذكاءً مجانياً لتجهيز كل شيء." },
  },
}

/** The AI helpers by the driver name the scripts print. */
export const aiNames: Record<string, { en: string; ar: string }> = {
  codex: { en: "ChatGPT", ar: "ChatGPT" },
  claude: { en: "Claude", ar: "Claude" },
  agy: { en: "Gemini", ar: "Gemini" },
  opencode: { en: "the free AI", ar: "الذكاء المجاني" },
}

/** Words for the checklist ids the scripts print; any other id shows as written. */
export const stepNames: Record<string, { en: string; ar: string }> = {
  clt: { en: "Developer tools", ar: "أدوات المطوّر" },
  brew: { en: "Homebrew", ar: "Homebrew" },
  git: { en: "Git", ar: "Git" },
  gh: { en: "GitHub", ar: "GitHub" },
  node: { en: "Node.js", ar: "Node.js" },
  pnpm: { en: "pnpm", ar: "pnpm" },
  "claude.cli": { en: "Claude Code", ar: "Claude Code" },
  brain: { en: "AI helper", ar: "المساعد الذكي" },
  "brain.opencode": { en: "Free AI helper", ar: "المساعد الذكي المجاني" },
  "brain.codex": { en: "ChatGPT helper", ar: "مساعد ChatGPT" },
  "brain.claude": { en: "Claude helper", ar: "مساعد Claude" },
  "brain.agy": { en: "Gemini helper", ar: "مساعد Gemini" },
  "repo.kun": { en: "The Kun engine", ar: "محرّك كُن" },
  org: { en: "databayt team", ar: "فريق databayt" },
  profile: { en: "Your profile", ar: "ملفك الشخصي" },
}

export const stageLine = (stage: string): keyof typeof copy | null =>
  stage === "fetching" ? "fetching" : stage === "privileged" ? "privileged" : stage === "bootstrap" ? "bootstrap" : stage === "done" ? "done" : null
