// docs/net-words — the first half of a walk (net-pure.ts): from the door to the lane. True when an agent is to start after it.
import type { Case, Road } from "./net-pure.ts"
import { actionOf, choiceOf, tabOf } from "./net-offers.ts"
import { isPrivate } from "./net-pure.ts"
import { LANES } from "./stations/lanes-table.ts"
import { deptOf } from "./stations/net-scene.ts"

const same = (s: string) => ({ en: s, ar: s })

/** The reader that answers: Haiku, or the 2B on this computer when Haiku cannot. */
const reader = (c: Case, r: Road, en: string, ar: string): void => {
  if (c.haiku) return r.add("reader:haiku", en, ar)
  r.add("reader:haiku", "Asked first, but it cannot answer now.", "يُسأل أولاً، لكنه لا يجيب الآن.", { weight: 0.3 })
  r.add("reader:local", "Haiku cannot answer, so the model on this computer reads it.", "لا يجيب Haiku، فيقرؤها النموذج على هذا الجهاز.")
}

function scene(c: Case, r: Road): void {
  const d = deptOf(c.dept)
  const priv = d.priv ? { en: "Its work is private.", ar: "عمله خاص." } : { en: "Its data is our own, so other models may see it.", ar: "بياناته بياناتنا، فيجوز أن تراها نماذج أخرى." }
  r.add("scene:dept", priv.en, priv.ar, { value: d.title })
  if (c.repo) r.add("scene:repo", "The work starts in its folder.", "يبدأ العمل في مجلده.", { value: same(c.repo) })
  const sub = d.subs.find((s) => s.id === c.sub)
  if (sub) r.add("scene:sub", "It narrows the department to one part.", "يضيّق القسم إلى جزء واحد.", { value: sub.title })
  if (c.block) r.add("scene:block", "Its folder is named in the context line.", "يُذكر مجلده في سطر السياق.", { value: same(c.block) })
  const tab = tabOf(c)
  const set = tab?.groups.flatMap((g) => g.options.filter((o) => o.id === choiceOf(c, g))) ?? []
  const value = set.length ? { en: set.map((o) => o.label.en).join(", "), ar: set.map((o) => o.label.ar).join("، ") } : tab?.label
  if (c.door === "newtab") r.add("scene:tabs", "Your choices in the tab write the request.", "اختياراتك في التبويب تكتب الطلب.", { value })
  else if (tab?.groups.length) r.add("scene:tabs", "Its choices fill the details of a ready request.", "اختياراته تملأ تفاصيل الطلب الجاهز.", { value })
  else if (tab) r.add("scene:tabs", "It shows its list above the box. Opening it sends nothing.", "يعرض قائمته فوق المربع. وفتحه لا يرسل شيئاً.", { value })
  if (c.record) r.add("scene:record", "It turns the whole chat private.", "يجعل المحادثة كلها خاصة.")
  if (c.record || c.uses.includes("scene:attach")) r.add("scene:attach", "It goes along as a reference.", "يذهب مع الرسالة مرجعاً.")
}

function writing(c: Case, r: Road): void {
  if (c.door === "hold") {
    r.add("write:whisper", "Your voice becomes text on this computer.", "يصير صوتك نصاً على هذا الجهاز.")
    r.add("write:heard", "Names of ours that were heard wrong are fixed.", "تُصحَّح أسماؤنا التي سُمعت خطأً.")
    if (!isPrivate(c)) r.add("write:clean", "Haiku fixes the rest of what was heard wrong.", "يصحح Haiku بقية ما سُمع خطأً.")
  }
  if (c.door === "command" || c.words === "skill") r.add("write:slash", "You start with a slash, and the menu completes it.", "تبدأ بشرطة مائلة فتكمل القائمة الاسم.")
  if (c.door === "type" && c.words !== "skill") {
    r.add("write:ghost", "Grey words offer the rest of the line.", "كلمات رمادية تعرض بقية السطر.", { weight: 0.5 })
    r.add("write:spell", "Typos are fixed at the space.", "تُصحَّح الأخطاء عند المسافة.")
    r.add("write:names", "Names it knows are underlined.", "يوضع خط تحت الأسماء المعروفة.")
    if (c.first && c.words === "loose") r.add("write:hint", "Few words: it says what is missing.", "كلمات قليلة: يذكر ما ينقص.")
    if (c.first && (c.words === "formula" || c.words === "placed")) r.add("write:offer", "The words are close to a ready request.", "الكلمات قريبة من طلب جاهز.")
  }
  if (c.uses.includes("write:at")) r.add("write:at", "You name a file, folder or repo.", "تسمّي ملفاً أو مجلداً أو مستودعاً.")
  if (c.uses.includes("write:refine")) r.add("write:refine", "You ask for a rewrite before you send.", "تطلب إعادة الصياغة قبل الإرسال.")
}

function gate(c: Case, r: Road): void {
  if (!c.first) return r.add("gate:words", "A reply is only corrected and recorded.", "الرد يُصحَّح ويُسجَّل فقط.")
  if (c.words === "formula") {
    r.add("gate:words", "A ready request is only corrected and recorded.", "الطلب الجاهز يُصحَّح ويُسجَّل فقط.")
    return r.add("gate:missing", "It asks for what is missing before it runs.", "يسأل عما ينقص قبل أن يعمل.")
  }
  r.add("gate:words", "Every word is corrected, then scored.", "تُصحَّح كل كلمة ثم تُقيَّم.")
  r.add(`gate:${c.dept}`, "The department your words and your place point to.", "القسم الذي تشير إليه كلماتك ومكانك.")
  if (c.words === "placed") r.add("gate:formula", "The words name one of its ready requests.", "الكلمات تسمّي أحد طلباته الجاهزة.")
  if (c.words === "loose") r.add("gate:missing", "The words are too few to act on.", "الكلمات أقل من أن يُعمل بها.")
}

const VOICE = (c: Case, r: Road): false => {
  r.add("write:whisper", "It hears you while you speak.", "يسمعك أثناء كلامك.")
  reader(c, r, "A quick model answers at once. The gate is not used.", "نموذج سريع يجيب فوراً. ولا تُستخدم البوابة.")
  r.add("end:spoken", "You hear the answer.", "تسمع الإجابة.")
  return false
}

export function before(c: Case, r: Road): boolean {
  const action = actionOf(c)
  r.add(`door:${c.door}`, "The message comes in here.", "تدخل الرسالة من هنا.", { value: action?.label })
  if (c.door === "live") return VOICE(c, r)
  if (c.door !== "command") scene(c, r)
  if (action?.kind === "open" || action?.kind === "run") {
    const opens = action.kind === "open"
    r.add("end:answer", opens ? "It opens a page of the app. No model runs." : "A tool on this computer runs and its result lands in the chat. No model runs.", opens ? "يفتح صفحة في التطبيق. ولا يعمل أي نموذج." : "تعمل أداة على هذا الجهاز وتصل نتيجتها إلى المحادثة. ولا يعمل أي نموذج.")
    return false
  }
  writing(c, r)
  // The one stop before anything starts: a client's record on its way to someone else (chat/private-pure.ts privacyStop).
  const away = c.agent !== "kun" && c.door !== "command"
  r.add("check:privacy", c.record ? "There is a client record in the chat." : "No client record in the chat, so it goes on.", c.record ? "في المحادثة سجل عميل." : "لا سجل عميل في المحادثة، فتمضي.")
  if (c.record && away) return r.stop("A client record never goes to another agent or a chat site.", "سجل العميل لا يذهب أبداً إلى وكيل آخر أو موقع محادثة."), false
  if (c.door === "command") {
    r.add("check:command", "It is one of the chat's own commands.", "هو أحد أوامر المحادثة نفسها.")
    r.add("end:answer", "Answered in the app. No model runs.", "يُجاب داخل التطبيق. ولا يعمل أي نموذج.")
    return false
  }
  if (away) r.add("check:who", "Someone other than Kun is picked or named.", "اخترت أو سمّيت غير كُن.", { value: { en: c.agent === "seat" ? "a chat site" : "an agent", ar: c.agent === "seat" ? "موقع" : "وكيل" } })
  if (c.door === "stage") return true
  // Held as a goal under the box (chat/chat-submit.ts): the gate, the reader and the lanes are kun's own long mode's, not the chat's.
  if (c.long && c.agent === "kun") return true
  if (c.words === "skill") return r.add("check:skill", "It goes exactly as typed: no gate, no reader, no lane.", "تذهب كما كُتبت: لا بوابة ولا قارئ ولا مسار."), true
  if (!c.first) r.add("check:reply", "The chat is running, so nothing is sorted again.", "المحادثة جارية، فلا يُعاد الفرز.")
  else r.add("check:formula", c.words === "formula" ? "It matches a ready request." : "No ready request matches, so the gate reads it.", c.words === "formula" ? "يطابق طلباً جاهزاً." : "لا يطابق طلباً جاهزاً، فتقرؤه البوابة.", { weight: c.words === "formula" ? 1 : 0.4 })
  gate(c, r)
  if (c.first && !read(c, r)) return false
  lane(c, r)
  return true
}

/** The first reader: only a first message the gate left open, and only when Kun itself is to run it. False when it ends there. */
function read(c: Case, r: Road): boolean {
  if (c.words === "formula" || c.words === "placed") return true
  if (c.agent === "kun") {
    reader(c, r, "The gate left something open, so Haiku reads it.", "تركت البوابة شيئاً مفتوحاً، فيقرؤه Haiku.")
    if (c.words === "talk") {
      r.add("lane:chat", "Small talk: the reader answers it.", "حديث عابر: يرد عليه القارئ.")
      r.add("end:answer", "Answered at once. No agent starts.", "يُجاب فوراً. ولا يبدأ أي وكيل.")
      r.add("end:ledger", "The ledger keeps one line.", "يحفظ السجل سطراً واحداً.")
      return false
    }
    // Private work is never split: the steps would become GitHub issues (front/stage.rs apply).
    if (c.words === "several" && !isPrivate(c)) {
      r.add("reader:split", "Several jobs, so you see the steps first.", "عدة أعمال، فترى الخطوات أولاً.")
      r.add("end:issue", "Press Open and the steps become issues.", "اضغط «افتح» فتصير الخطوات قضايا.")
      r.add("end:ledger", "The ledger keeps one line.", "يحفظ السجل سطراً واحداً.")
      return false
    }
  }
  if (c.words === "loose") {
    const haiku = c.haiku && c.agent === "kun"
    r.add("reader:brief", "Your own words stay inside the brief.", "تبقى كلماتك داخل الموجز.", { value: same(haiku ? "Haiku" : "Sonnet") })
  }
  return true
}

function lane(c: Case, r: Road): void {
  const l = LANES.find((x) => x.id === c.lane && x.id !== "chat")
  if (!l || c.words === "formula" || c.words === "talk") return
  const id = `lane:${l.id}`
  if (!c.first) r.add(id, "Set by the first message. A reply keeps it.", "حددته الرسالة الأولى. والرد يبقيه.")
  else if (c.words === "placed") r.add(id, "Only named: the ready request keeps its own steps and route.", "يُسمّى فقط: يحتفظ الطلب الجاهز بخطواته وطريقته.", { weight: 0.5 })
  else if (c.laneRead && c.agent === "kun") r.add(id, "The words did not settle it, so the reader named it.", "لم تحسمه الكلمات، فسمّاه القارئ.", { weight: 0.8 })
  else if (!c.laneRead) r.add(id, "Your words score highest here.", "كلماتك تنال أعلى درجة هنا.")
}
