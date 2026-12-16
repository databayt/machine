// docs/stations/passes — the Passes page: every pass of a chat message, lit for the scenario you pick, then the routes a run can take and
// the places the words go. The tables are passes-table.ts (passes, places) and passes-scenarios.ts.
import type { Page } from "../config.ts"
import { T } from "./helpers.ts"
import { NETS, PASSES } from "./passes-table.ts"

export const PASSES_PAGES: Page[] = [
  {
    id: "order-gate-passes",
    parent: "order-gate",
    title: T("Passes", "مراحل الرسالة"),
    lead: T(
      "A message goes through up to 18 passes between Enter and the answer, and most messages skip some. Pick a scenario to see which ones run, which stay dark, and where your words go.",
      "تمر الرسالة بما يصل إلى 18 خطوة بين Enter والإجابة، ومعظم الرسائل تتجاوز بعضها. اختر حالة لترى أي الخطوات يعمل وأيها يبقى مطفأً، وإلى أين تذهب كلماتك.",
    ),
    blocks: [
      { head: T("Pick a scenario", "اختر حالة"), network: "passes" },
      {
        head: T("The routes of a run", "طرق التشغيل"),
        items: [
          T("Plan: Opus, high effort. It writes a plan and changes nothing until you press Accept.", "التخطيط: Opus بجهد عالٍ. يكتب خطة ولا يغيّر شيئاً حتى تضغط «اعتمد»."),
          T("Do: Opus, medium effort. It may change things.", "التنفيذ: Opus بجهد متوسط. يستطيع التعديل."),
          T("Quick: Sonnet, low effort. For a short answer or a small job.", "السريع: Sonnet بجهد منخفض. لإجابة قصيرة أو عمل صغير."),
          T("Workflow: Opus, high effort. Only Video has it.", "سير العمل: Opus بجهد عالٍ. وهو في قسم الفيديو فقط."),
        ],
      },
      {
        head: T("Who wins", "من يتقدم"),
        items: [
          T("The agent: the one your profile locks, then the one you picked, then the one in Settings.", "الوكيل: الذي يقفله ملفك، ثم الذي اخترته، ثم الذي في الإعدادات."),
          T("The model: your /model pick, then the one Settings pin, then the formula's or the lane's, then the route's own.", "النموذج: اختيارك عبر /model، ثم المثبّت في الإعدادات، ثم ما تحدده الصيغة أو المسار، ثم نموذج الطريقة."),
          T("The fallback: free routes, other agents, then chat sites. Each is tried once, and only a free route stays for the chat.", "البديل: المسارات المجانية ثم الوكلاء الآخرون ثم مواقع المحادثة. تُجرَّب كل واحدة مرة، ولا يبقى للمحادثة إلا المجاني."),
        ],
      },
      { head: T("Where words go", "إلى أين تذهب الكلمات"), track: NETS.map((n) => ({ text: n.gets, code: n.code, status: "works" as const })) },
      { head: T("Every pass", "كل الخطوات"), track: PASSES.map((p) => ({ text: T(`${p.label.en}. ${p.does.en}`, `${p.label.ar}. ${p.does.ar}`), code: p.code, status: "works" as const })) },
    ],
  },
]
