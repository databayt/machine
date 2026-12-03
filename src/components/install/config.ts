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
} as const

/** Words for the checklist ids the scripts print; any other id shows as written. */
export const stepNames: Record<string, { en: string; ar: string }> = {
  clt: { en: "Developer tools", ar: "أدوات المطوّر" },
  brew: { en: "Homebrew", ar: "Homebrew" },
  git: { en: "Git", ar: "Git" },
  gh: { en: "GitHub", ar: "GitHub" },
  node: { en: "Node.js", ar: "Node.js" },
  pnpm: { en: "pnpm", ar: "pnpm" },
  "claude.cli": { en: "Claude Code", ar: "Claude Code" },
  "repo.kun": { en: "The Kun engine", ar: "محرّك كُن" },
  org: { en: "databayt team", ar: "فريق databayt" },
  profile: { en: "Your profile", ar: "ملفك الشخصي" },
}

export const stageLine = (stage: string): keyof typeof copy | null =>
  stage === "fetching" ? "fetching" : stage === "privileged" ? "privileged" : stage === "bootstrap" ? "bootstrap" : stage === "done" ? "done" : null
