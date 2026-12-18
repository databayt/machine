// computer — every string of Settings > Computer, en + ar. The page draws dive's status (Rust).
import type { Copy } from "../chat/config"
import type { Pane, Phase, Planner } from "../dive/types"

export const copy = {
  title: { en: "Computer", ar: "الحاسوب" },
  hint: { en: "Kun uses your apps when you ask", ar: "كُن يستخدم تطبيقاتك عندما تطلب" },
  use: { en: "Computer use", ar: "استخدام الحاسوب" },
  about: {
    en: "Ask, and Kun opens apps, clicks and types for you. It asks before anything that sends, deletes, pays or signs in, and your own mouse and keyboard always go first.",
    ar: "اطلب، فيفتح كُن التطبيقات وينقر ويكتب عنك. يسألك قبل أي شيء يُرسل أو يحذف أو يدفع أو يسجّل الدخول، وفأرتك ولوحة مفاتيحك تسبقانه دائمًا.",
  },
  later: { en: "Comes in a later version.", ar: "يأتي في إصدار لاحق." },
  listening: { en: "Kun hears Esc and the talk key.", ar: "كُن يسمع Esc ومفتاح التحدث." },
  deaf: { en: "Kun cannot hear Esc yet, so it will not start: turn on Input Monitoring below.", ar: "لا يسمع كُن مفتاح Esc بعد، فلن يبدأ: فعّل مراقبة الإدخال أدناه." },
  tryIt: { en: "Ask", ar: "اطلب" },
  tryHint: { en: "Open TextEdit and type hello", ar: "افتح TextEdit واكتب مرحبا" },
  send: { en: "Ask", ar: "اطلب" },
  stop: { en: "Stop", ar: "إيقاف" },
  permissions: { en: "Permissions", ar: "الأذونات" },
  open: { en: "Open", ar: "افتح" },
  granted: { en: "On", ar: "مفعّل" },
  missing: { en: "Off", ar: "غير مفعّل" },
  onFirstUse: { en: "Asked the first time", ar: "يُطلب أول مرة" },
  noPermissions: { en: "This system asks for nothing.", ar: "لا يطلب هذا النظام شيئًا." },
  talk: { en: "Talk key", ar: "مفتاح التحدث" },
  talkFn: { en: "Hold fn and talk, from any app. A quick tap still does what macOS uses it for. Esc twice stops Kun.", ar: "اضغط fn مطولًا وتحدث، من أي تطبيق. النقرة القصيرة تبقى كما ضبطها macOS. Esc مرتين يوقف كُن." },
  talkSoon: { en: "Not on this system yet. Type your request above.", ar: "ليس على هذا النظام بعد. اكتب طلبك أعلاه." },
  noFn: { en: "Most keyboards not made by Apple have no fn key the Mac can see.", ar: "معظم لوحات المفاتيح غير المصنوعة من Apple ليس فيها مفتاح fn يراه الماك." },
  apps: { en: "Apps Kun may use", ar: "تطبيقات يستخدمها كُن" },
  appsNone: { en: "None yet. Kun asks the first time it needs an app, until it restarts.", ar: "لا شيء بعد. يسألك كُن أول مرة يحتاج فيها تطبيقًا، حتى يُعاد تشغيله." },
  forget: { en: "Forget", ar: "انسَ" },
  forgetAll: { en: "Forget all", ar: "انسَ الكل" },
  planner: { en: "Planner", ar: "المخطِّط" },
  activity: { en: "Activity", ar: "النشاط" },
  activityNone: { en: "Nothing yet.", ar: "لا شيء بعد." },
  unavailable: { en: "Computer use is not in this build.", ar: "استخدام الحاسوب غير موجود في هذا الإصدار." },
} satisfies Record<string, Copy>

export const PANES: Record<Pane, Copy> = {
  accessibility: { en: "Accessibility", ar: "تسهيلات الاستخدام" },
  screen: { en: "Screen Recording", ar: "تسجيل الشاشة" },
  input: { en: "Input Monitoring", ar: "مراقبة الإدخال" },
  microphone: { en: "Microphone", ar: "الميكروفون" },
}

/** Each planner: its name and what choosing it means. */
export const PLANNERS: Record<Planner, { name: Copy; about: Copy }> = {
  claude: {
    name: { en: "Claude", ar: "Claude" },
    about: { en: "Through the Claude plan you are signed in to. What is on your screen goes to Anthropic and nowhere else.", ar: "عبر خطة Claude التي سجّلت الدخول بها. ما على شاشتك يذهب إلى Anthropic فقط." },
  },
  chatgpt: {
    name: { en: "ChatGPT", ar: "ChatGPT" },
    about: {
      en: "Through Codex and the ChatGPT plan you are signed in to. What is on your screen goes to OpenAI. Slower to start, and Codex still calls this experimental.",
      ar: "عبر Codex وخطة ChatGPT التي سجّلت الدخول بها. ما على شاشتك يذهب إلى OpenAI. أبطأ في البدء، وما زال Codex يصفه بالتجريبي.",
    },
  },
}

export const PHASES: Record<Phase, Copy> = {
  thinking: { en: "Thinking", ar: "يفكر" },
  acting: { en: "Working", ar: "يعمل" },
  done: { en: "Done", ar: "تم" },
  stopped: { en: "Stopped", ar: "توقف" },
  declined: { en: "You said no", ar: "رفضت" },
  failed: { en: "Did not work", ar: "لم ينجح" },
}
