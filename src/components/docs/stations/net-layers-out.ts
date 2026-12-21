// docs/stations/net-layers-out — the last layers of the chat network: the lane, who pays, the route, the model, who runs it, the tools and
// how it ends. The lanes' names and the tools come from lanes-table.ts.
import { T } from "./helpers.ts"
import { LANES, MAP_TOOLS } from "./lanes-table.ts"
import { layer, node, type NetLayer } from "./net-types.ts"

const CHIP = { where: T("You change a chat's lane under the box, once a first message is sent.", "تغيّر مسار المحادثة تحت المربع بعد إرسال الرسالة الأولى.") }
const BESIDE = T("Press shift+tab in the box until the line beside the selects names it.", "اضغط shift+tab في المربع حتى يسمّيه السطر بجانب القائمتين.")
const FOLLOWS = { where: T("It follows the lane or the ready request.", "تتبع المسار أو الطلب الجاهز.") }
const MODEL = "chat/pick.rs model_flags"
const PICKS = "The route picks the model"
const WHO = "Who answers"

const TOOL_CODE: Record<string, [string, string]> = {
  knowledge: ["Company memory and its documents.", "ذاكرة الشركة ووثائقها."],
  github: ["Issues, runs and scheduled jobs.", "القضايا والتشغيلات والمهام المجدولة."],
  code: ["Reads the repo; changes it only when the route allows.", "يقرأ المستودع، ولا يغيّره إلا إذا سمحت الطريقة."],
  web: ["Searches and reads public pages.", "يبحث في الصفحات العامة ويقرؤها."],
  seats: ["A second view from a signed-in chat site. Never for private work.", "رأي ثانٍ من موقع محادثة مسجّل. وليس للعمل الخاص."],
  browser: ["Opens pages, reads the console and the logs.", "يفتح الصفحات ويقرأ السجلات."],
  database: ["Reads the schema and the data.", "يقرأ بنية البيانات ومحتواها."],
  tests: ["Looks at the diff and runs the checks.", "ينظر في الفرق ويشغّل الفحوص."],
  crm: ["The brand kit and the customers' records.", "الهوية وسجلات العملاء."],
  media: ["Makes and edits pictures and film.", "يصنع الصور والأفلام ويحررها."],
  deploy: ["Publishes a version and watches it.", "ينشر نسخة ويراقبها."],
}

export const LAYERS_OUT: NetLayer[] = [
  layer("lane", ["Lane", "المسار"], LANES.map((l) => node(`lane:${l.id}`, [l.label.en, l.label.ar], [l.flow.en, l.flow.ar], l.id === "chat" ? "front/stage.rs apply" : "gate/lanes.rs classify", l.id === "chat" ? "It answers" : PICKS, l.id === "chat" ? { model: "first" } : CHIP))),
  layer("pay", ["Pay and length", "الدفع والمدة"], [
    node("pay:plan", ["Your plan", "اشتراكك"], ["Your own Claude sign-in. The only one for private work.", "تسجيل دخولك في Claude. وهو الوحيد للعمل الخاص."], "chat/pick.rs route_choice", "Is Claude available?", { model: "fallback" }),
    node("pay:free", ["Free", "مجاني"], ["Costs nothing. A free provider can read what it gets. /free turns it on, /paid off.", "بلا تكلفة. والمزوّد المجاني يقرأ ما يصله. /free يشغّله و/paid يوقفه."], "chat/pick.rs route_choice", "Others take over", { model: "fallback", where: BESIDE }),
    node("pay:long", ["Long", "طويل"], ["Works step by step without you, for up to 8 hours, and records every step on an issue.", "يعمل خطوة بخطوة دونك حتى 8 ساعات، ويسجّل كل خطوة على قضية."], "long/actions.rs long_start_goal", "The work starts", { where: BESIDE }),
  ]),
  layer("route", ["Route", "الطريقة"], [
    node("route:plan", ["Plan first", "خطة أولاً"], ["Reads and proposes. Nothing changes until you accept.", "يقرأ ويقترح. ولا يتغير شيء حتى تعتمد."], "gate/lanes.rs apply_route", PICKS, FOLLOWS),
    node("route:do", ["Do it now", "نفّذ الآن"], ["Does the work. Your permission mode (shift+tab) says when it asks.", "ينفّذ العمل. ووضع الإذن (shift+tab) يحدد متى يسأل."], "gate/lanes.rs apply_route", PICKS, FOLLOWS),
    node("route:quick", ["Quick", "سريع"], ["Short answers and small jobs.", "إجابات قصيرة وأعمال صغيرة."], "gate/lanes.rs apply_route", PICKS, FOLLOWS),
    node("route:workflow", ["Workflow", "سير عمل"], ["Several agents side by side. Only Video has it.", "عدة وكلاء معاً. وهو في الفيديو فقط."], "pack/routes.rs turn_agent", PICKS, FOLLOWS),
  ]),
  layer("model", ["Model · effort", "النموذج والجهد"], [
    node("model:opus", ["Opus", "Opus"], ["Plans, judges and does the hard work.", "يخطط ويحكم وينجز العمل الصعب."], MODEL, PICKS, { model: "claude" }),
    node("model:sonnet", ["Sonnet", "Sonnet"], ["Looks things up, explains and writes.", "يبحث ويشرح ويكتب."], MODEL, PICKS, { model: "claude" }),
    node("model:haiku", ["Haiku", "Haiku"], ["The quickest. It runs a chat only when you pick it.", "الأسرع. ولا يشغّل محادثة إلا إذا اخترته."], MODEL, PICKS, { model: "claude" }),
    node("model:own", ["Its own model", "نموذجه الخاص"], ["Another agent, a chat site or a free route uses its own model.", "الوكيل الآخر أو موقع المحادثة أو المسار المجاني يستخدم نموذجه."], MODEL, WHO, { model: "who" }),
  ]),
  layer("who", ["Who runs it", "من ينفّذ"], [
    node("who:claude", ["Claude Code", "Claude Code"], ["On your own sign-in, in the repo's folder.", "بتسجيل دخولك، في مجلد المستودع."], "chat/run.rs run_job", "The work starts", { model: "who" }),
    node("who:codex", ["Codex", "Codex"], ["OpenAI's code agent, on its own sign-in.", "وكيل البرمجة من OpenAI بتسجيل دخوله."], "chat/target-pure.ts AGENTS", WHO, { model: "who" }),
    node("who:opencode", ["opencode", "opencode"], ["An open code agent. It also has a free model.", "وكيل برمجة مفتوح. وله نموذج مجاني أيضاً."], "chat/target-pure.ts AGENTS", WHO, { model: "who" }),
    node("who:agy", ["Antigravity", "Antigravity"], ["Google's code agent, on its own sign-in.", "وكيل البرمجة من Google بتسجيل دخوله."], "chat/target-pure.ts AGENTS", WHO, { model: "who" }),
    node("who:hermes", ["Hermes", "Hermes"], ["The agent that also serves Slack and WhatsApp.", "الوكيل الذي يخدم Slack وواتساب أيضاً."], "chat/target-pure.ts AGENTS", WHO, { model: "who" }),
    node("who:seat", ["Chat site", "موقع محادثة"], ["ChatGPT, Perplexity and others, inside the app. Text only.", "ChatGPT وPerplexity وغيرهما داخل التطبيق. نص فقط."], "chat/seat_brief.rs seat_text", WHO, { model: "who" }),
    node("who:free", ["Free route", "مسار مجاني"], ["Claude Code on OmniRoute, NVIDIA or OpenRouter.", "Claude Code على OmniRoute أو NVIDIA أو OpenRouter."], "model/config.rs FALLBACK_ORDER", "Others take over", { model: "fallback" }),
  ]),
  layer("tool", ["Tools", "الأدوات"], MAP_TOOLS.map((x) => node(`tool:${x.id}`, [x.label.en.replace(/^./, (c) => c.toUpperCase()), x.label.ar], TOOL_CODE[x.id]!, "chat/setup.rs prepare_run", "The answer streams in", { where: T("The lane suggests it; the agent decides what it needs.", "يقترحها المسار، ويقرر الوكيل ما يحتاجه.") }))),
  layer("end", ["How it ends", "كيف ينتهي"], [
    node("end:answer", ["An answer", "إجابة"], ["With a folded line that tells what ran.", "مع سطر مطوي يقول ما الذي عمل."], "chat/use-chat-run.ts onEvent", "A folded line tells the story"),
    node("end:plan", ["A plan to accept", "خطة للاعتماد"], ["Accept starts the work in the same session.", "الاعتماد يبدأ العمل في الجلسة نفسها."], "chat/accept.ts acceptMessage", "Accept starts the work"),
    node("end:questions", ["Questions for you", "أسئلة لك"], ["Answered card by card, then the work goes on.", "تجيب عنها بطاقة بعد أخرى، ثم يمضي العمل."], "chat/chat-submit.ts answerWizard", "Answer card by card"),
    node("end:issue", ["GitHub issues", "قضايا GitHub"], ["The steps, as issues anyone in the team can take.", "الخطوات كقضايا يستطيع أي من الفريق أخذها."], "gabriel/actions.ts gabrielOpen", "Split into steps opens"),
    node("end:stop", ["Stops or waits", "يتوقف أو ينتظر"], ["Says why. Your words stay, and nothing leaves.", "يقول السبب. وتبقى كلماتك ولا يخرج شيء."], "chat/notice.rs private_waits", "It is refused"),
    node("end:spoken", ["Spoken", "نطق الإجابة"], ["A short summary in this computer's voice, when you spoke.", "ملخص قصير بصوت هذا الجهاز حين تتكلم."], "chat/use-chat-run.ts speakReplyIfAvailable", "It can speak", { model: "aloud" }),
    node("end:next", ["Next message", "الرسالة التالية"], ["Your likely next message, in grey.", "رسالتك التالية المحتملة بالرمادي."], "chat/actions.ts suggest", "The next message waits in grey"),
    node("end:ledger", ["Ledger learns", "السجل يتعلم"], ["One line with the result. It teaches the gate new words.", "سطر واحد بالنتيجة. ويعلّم البوابة كلمات جديدة."], "gate/store.rs complete", "The ledger learns"),
  ]),
]
