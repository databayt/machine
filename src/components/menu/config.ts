// menu — every string and starter of the mega menu, ar + en.
import type { Copy } from "../chat/config"

export const copy = {
  open: { en: "Open menu", ar: "افتح القائمة" },
  close: { en: "Close menu", ar: "أغلق القائمة" },
  title: { en: "Menu", ar: "القائمة" },
  newChat: { en: "New chat", ar: "محادثة جديدة" },
  chats: { en: "Chats", ar: "المحادثات" },
  noChats: { en: "No chats yet. Ask something and it is kept here.", ar: "لا محادثات بعد. اسأل شيئاً وستُحفظ هنا." },
  home: { en: "Home", ar: "الرئيسية" },
  sessions: { en: "Sessions", ar: "الجلسات" },
  prevItem: { en: "Previous", ar: "السابق" },
  nextItem: { en: "Next", ar: "التالي" },
  mathematics: { en: "Wallet", ar: "المحفظة" },
  settings: { en: "Settings", ar: "الإعدادات" },
  department: { en: "Department", ar: "القسم" },
  departmentSetBy: { en: "Set by your machine ID.", ar: "يحدّده معرّف جهازك." },
  departmentPick: { en: "Choose the department you work in. Your machine ID allows these.", ar: "اختر القسم الذي تعمل فيه. معرّف جهازك يسمح بهذه الأقسام." },
  repository: { en: "Repository", ar: "المستودع" },
  allRepos: { en: "All repos", ar: "كل المستودعات" },
  back: { en: "Back", ar: "رجوع" },
  searchRepos: { en: "Search repositories…", ar: "ابحث في المستودعات…" },
  notCloned: { en: "Not cloned yet: picking it clones it", ar: "غير مستنسخ بعد: اختياره يستنسخه" },
  noRepoHere: { en: "No repository of this department is cloned yet.", ar: "لم يُستنسخ أي مستودع لهذا القسم بعد." },
  general: { en: "General", ar: "عام" },
  catalog: { en: "Catalog", ar: "الكتالوج" },
  setup: { en: "Setup", ar: "الإعداد" },
  root: { en: "Root", ar: "الجذر" },
  registry: { en: "Registry", ar: "السجل" },
  issues: { en: "Issues", ar: "المهام" },
  notifications: { en: "Notifications", ar: "الإشعارات" },
  support: { en: "Support", ar: "الدعم" },
  terminal: { en: "Terminal", ar: "الطرفية" },
  brainstorm: { en: "Brainstorm", ar: "العصف الذهني" },
  plugins: { en: "Plugins", ar: "الإضافات" },
  apps: { en: "Apps", ar: "التطبيقات" },
  generalHint: { en: "Language, who you are, your department", ar: "اللغة، من أنت، وقسمك" },
  configHint: { en: "Settings, notifications and secrets, with a backup first", ar: "الإعدادات والإشعارات والأسرار، مع نسخة احتياطية أولاً" },
  healthHint: { en: "Machine health and app updates", ar: "صحة الجهاز وتحديثات التطبيق" },
  allRepositories: { en: "All repositories", ar: "كل المستودعات" },
  defaultAgent: { en: "Default agent", ar: "الوكيل الافتراضي" },
  docs: { en: "Docs", ar: "الوثائق" },
  catalogHint: { en: "Browse and install Kun, item by item", ar: "تصفّح كن وثبّته عنصراً عنصراً" },
  engine: { en: "Engine", ar: "المحرك" },
  engineHint: { en: "Version, updates and health", ar: "الإصدار والتحديثات والصحة" },
  start: { en: "Start", ar: "ابدأ" },
  repos: { en: "Repos", ar: "المستودعات" },
  repositories: { en: "Repos", ar: "المستودعات" },
  readiness: { en: "Readiness", ar: "الجاهزية" },
  agents: { en: "Agents", ar: "الوكلاء" },
  doctorDot: { en: "The doctor has steps left", ar: "بقيت خطوات عند الطبيب" },
  agentsHint: { en: "The c, a, o, h commands in your terminal", ar: "أوامر c و a و o و h في طرفيتك" },
  model: { en: "Model", ar: "النموذج" },
  modelHint: { en: "Claude, or a free model for the same agent", ar: "كلود، أو نموذج مجاني لنفس الوكيل" },
  configuration: { en: "Config", ar: "التهيئة" },
  healthUpdates: { en: "Health", ar: "الصحة" },
  recent: { en: "Recent chats", ar: "آخر المحادثات" },
  language: { en: "Language", ar: "اللغة" },
  messages: { en: "Messages", ar: "الرسائل" },
  calendar: { en: "Calendar", ar: "التقويم" },
  notes: { en: "Notes", ar: "الملاحظات" },
  contacts: { en: "Contacts", ar: "جهات الاتصال" },
  unreadMail: { en: "unread mail", ar: "بريد غير مقروء" },
  health: { en: "Machine health", ar: "صحة الجهاز" },
  healthOk: { en: "Healthy", ar: "سليم" },
  healthBad: { en: "Needs attention", ar: "يحتاج انتباهاً" },
  healthUnknown: { en: "Not checked yet", ar: "لم يُفحص بعد" },
  noSprintTasks: { en: "No sprint tasks for this department yet.", ar: "لا مهام في هذه الدورة بعد" },
  continue: { en: "Continue", ar: "تابع" },
  pillOpen: { en: "Open", ar: "افتح" },
  take: { en: "Take", ar: "خذها" },
  onIt: { en: "You're on it", ar: "أنت عليها" },
  assign: { en: "Assign", ar: "أسند" },
  assignedTo: { en: "Assigned to", ar: "أُسندت إلى" },
  loadingTeam: { en: "Loading the team…", ar: "جارٍ تحميل الفريق…" },
  noTeam: { en: "No one can be assigned here", ar: "لا أحد يمكن إسنادها إليه هنا" },
  reply: { en: "Reply", ar: "ردّ" },
  replyPlaceholder: { en: "Write a comment on this issue…", ar: "اكتب تعليقاً على هذه المهمة…" },
  replySent: { en: "Comment posted.", ar: "نُشر التعليق." },
  send: { en: "Send", ar: "أرسل" },
  cancel: { en: "Cancel", ar: "إلغاء" },
  issueFailed: { en: "GitHub did not accept that. Is gh signed in?", ar: "لم يقبل GitHub ذلك. هل سجّلت دخول gh؟" },
  openedAgo: { en: "opened", ar: "فتحها" },
  noDescription: { en: "No description provided.", ar: "لا يوجد وصف." },
  more: { en: "More actions", ar: "المزيد" },
  assoc: {
    OWNER: { en: "Owner", ar: "المالك" },
    MEMBER: { en: "Member", ar: "عضو" },
    COLLABORATOR: { en: "Collaborator", ar: "متعاون" },
    CONTRIBUTOR: { en: "Contributor", ar: "مساهم" },
    FIRST_TIME_CONTRIBUTOR: { en: "First-time contributor", ar: "مساهم لأول مرة" },
    FIRST_TIMER: { en: "First-timer", ar: "أول مرة" },
    MANNEQUIN: { en: "Mannequin", ar: "بديل" },
  } as Record<string, { en: string; ar: string }>,
  labels: { en: "Labels", ar: "الوسوم" },
  assignees: { en: "Assigned to", ar: "مسندة إلى" },
  acknowledge: { en: "Acknowledge", ar: "اطلعت" },
  howItWorks: { en: "How it works", ar: "كيف تعمل؟" },
  workflows: { en: "Workflows", ar: "المسارات" },
  forIssue: { en: "For this issue", ar: "لهذه المسألة" },
  allDepts: { en: "All", ar: "الكل" },
  departments: { en: "Departments", ar: "الأقسام" },
  copyPrompt: { en: "Copy", ar: "انسخ" },
  copiedPrompt: { en: "Copied", ar: "نُسخ" },
  sendToChat: { en: "Send to chat", ar: "أرسل إلى المحادثة" },
  toolkitKinds: {
    repo: { en: "Repo", ar: "مستودع" },
    keyword: { en: "Keyword", ar: "كلمة" },
    formula: { en: "Formula", ar: "صيغة" },
    workflow: { en: "Workflow", ar: "مسار" },
    talk: { en: "Talk", ar: "حديث" },
    prompt: { en: "Prompt", ar: "نص جاهز" },
    doc: { en: "Doc", ar: "وثيقة" },
    metric: { en: "Metric", ar: "مقياس" },
    person: { en: "Person", ar: "شخص" },
  } as Record<string, { en: string; ar: string }>,
  doctorFirst: { en: "Run the doctor first", ar: "شغّل الطبيب أولاً" },
  addRepo: { en: "Add repos", ar: "أضف المستودعات" },
  openIssue: { en: "Open on GitHub", ar: "افتح على GitHub" },
  todayHint: { en: "Suggested for today — tap to start", ar: "مقترحات اليوم — اضغط للبدء" },
  planSteps: { en: "Steps", ar: "الخطوات" },
  planMore: { en: "more", ar: "أخرى" },
  planTools: { en: "Tools", ar: "الأدوات" },
  planSkills: { en: "Skills", ar: "المهارات" },
  planAgents: { en: "Agents", ar: "الوكلاء" },
  planKeywords: { en: "Keywords", ar: "الكلمات المفتاحية" },
  planConfig: { en: "Configuration", ar: "التهيئة" },
  planPlugins: { en: "Plugins", ar: "الإضافات" },
  planWorkflow: { en: "Workflow", ar: "المسار" },
  stepDone: { en: "Done", ar: "تمّت" },
  cfgData: { en: "Data", ar: "البيانات" },
  cfgRepos: { en: "Repos", ar: "المستودعات" },
  cfgDue: { en: "Due", ar: "الموعد" },
  cfgPoints: { en: "Points", ar: "النقاط" },
  cfgRecord: { en: "Record", ar: "السجل" },
  cfgGate: { en: "Gate", ar: "البوابة" },
  dataPrivate: { en: "Private: runs on Claude with your own sign-in", ar: "خاص: يعمل على كلود بحسابك أنت" },
  groupDue: { en: "Due", ar: "المستحقة" },
  groupQueued: { en: "Queued", ar: "في الطابور" },
  noDept: { en: "No department is set for this machine.", ar: "لا قسم لهذا الجهاز." },
  appOnly: { en: "Chats and lanes run inside the Kun app.", ar: "المحادثات والمسارات تعمل داخل تطبيق كن." },
  groups: {
    today: { en: "Today", ar: "اليوم" },
    yesterday: { en: "Yesterday", ar: "أمس" },
    week: { en: "Previous 7 days", ar: "آخر 7 أيام" },
    older: { en: "Older", ar: "أقدم" },
  },
} satisfies Record<string, Copy | Record<string, Copy>>

/** The repos a person can learn from, with the names shown for them. */
export const repoNames: Record<string, Copy> = {
  kun: { en: "Kun", ar: "كن" },
  hogwarts: { en: "Hogwarts", ar: "هوغورتس" },
  mkan: { en: "Mkan", ar: "مكان" },
}

export const defaultRepos = ["kun", "hogwarts", "mkan"]

export function repoName(repo: string, isAr: boolean): string {
  const n = repoNames[repo]
  return n ? (isAr ? n.ar : n.en) : repo
}

/** Asks the agent to walk through one skill. */
export const howStarter = (name: string, isAr: boolean) =>
  isAr ? `اشرح كيف تعمل مهارة ${name} خطوة بخطوة` : `Explain how the ${name} skill works, step by step`

/** Starter for one skill. */
export const skillStarter = (title: string, isAr: boolean) => (isAr ? `أريد استخدام مهارة ${title}: ` : `Use the ${title} skill to `)

export const promptHref = (lang: string, prompt: string) => `/${lang}/?prompt=${encodeURIComponent(prompt)}`

/** Window events that tie the menu to the open chat. */
export const NEW_CHAT_EVENT = "kun:new-chat"
export const CHAT_DELETED_EVENT = "kun:chat-deleted"

/** Fired on `window` when the department changes, so the menu, chat and sidebar follow at once. */
export const DEPT_EVENT = "kun:dept"
