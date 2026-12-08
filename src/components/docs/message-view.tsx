"use client"

// docs/message-view — the `message` slot of a card's dialog: one sentence you can edit, and the message as it stands at each stage
// (preview.ts). In the app it runs the real gate on the sentence, about 300 ms after you stop typing; nothing is sent, saved or asked of a
// model. A late answer for an older sentence is dropped. Outside the app it shows a fixed example and says so. The sentence is kept while
// you move between cards, in memory only. Mounted by the dialog, so nothing is read until a dialog opens.
import { useEffect, useMemo, useState } from "react"

import { tr } from "@/components/chat/config"
import type { Locale } from "@/components/local/config"

import { gateCategories, gatePacks } from "../gate/actions"
import { intentRead } from "../intent/actions"
import { getTeam } from "../network/actions"
import { board } from "../pack/actions"
import { getProfile } from "../profile/actions"
import { loadSettings } from "../settings/actions"
import { useInMachine } from "../shell/content"
import type { Text } from "./config"
import { awareRows, awarenessOf, exampleOf, placeOf, runPreview, STAGES, type AwareRow, type Facts, type Preview, type PreviewDeps, type PreviewEnv, type Stage } from "./preview"
import { Section } from "./step-dialog"
import { SWITCH_EVENT } from "./switches"

/** The delay between the last key and the gate's run. */
export const DEBOUNCE_MS = 300

const copy = {
  title: { en: "The message here", ar: "الرسالة هنا" },
  field: { en: "A sentence to try", ar: "جملة للتجربة" },
  example: { en: "This is an example, not your message. Open the Kun app to try your own sentence.", ar: "هذا مثال وليس رسالتك. افتح تطبيق كُن لتجرب جملتك." },
  added: { en: "New", ar: "جديد" },
  here: { en: "This step", ar: "هذه الخطوة" },
  before: { en: "This step comes before you type: the message does not exist yet.", ar: "هذه الخطوة قبل أن تكتب: الرسالة لم توجد بعد." },
  after: { en: "This step comes after the request is sent.", ar: "هذه الخطوة بعد إرسال الطلب." },
  same: { en: "No change.", ar: "لا تغيير." },
  unread: { en: "The gate could not read this text, so the words go on as they are.", ar: "لم تستطع البوابة قراءة هذا النص، فتمضي الكلمات كما هي." },
  dept: { en: "Department", ar: "القسم" },
  byWords: { en: "from your words", ar: "من كلماتك" },
  byPick: { en: "the one you picked", ar: "الذي اخترته" },
  formula: { en: "Formula", ar: "الصيغة" },
  sub: { en: "Sub-department", ar: "القسم الفرعي" },
  route: { en: "Route", ar: "المسار" },
  repo: { en: "Repo", ar: "المستودع" },
  kind: { en: "Kind of work", ar: "نوع العمل" },
  filled: { en: "Details found", ar: "التفاصيل الموجودة" },
  missing: { en: "Details missing", ar: "التفاصيل الناقصة" },
  none: { en: "none", ar: "لا شيء" },
  asks: { en: "A new chat asks for these before it starts.", ar: "تسأل المحادثة الجديدة عنها قبل أن تبدأ." },
  noAsk: { en: "Questions before a run are off: it starts with what it has.", ar: "الأسئلة قبل التشغيل متوقفة: تبدأ بما لديها." },
  loose: { en: "Few words: a real send would also ask the first layer for a short brief.", ar: "كلمات قليلة: ويطلب الإرسال الفعلي من الطبقة الأولى موجزاً قصيراً." },
  awareOff: { en: "Off. A new chat carries no company context.", ar: "متوقف. ولا تحمل المحادثة الجديدة سياق الشركة." },
  awareNone: { en: "Nothing to add now: no running sprint, no task of yours, nobody else online.", ar: "لا شيء يُضاف الآن: لا سبرنت جارٍ ولا مهمة لك ولا أحد غيرك متصل." },
  awareLoading: { en: "Reading the sprint and the team…", ar: "تُقرأ بيانات السبرنت والفريق…" },
  awareWhere: { en: "These facts go only to a new Claude chat, as a few lines at its start, never to another agent or a chat site. A private task is named by its number only.", ar: "تذهب هذه الحقائق إلى محادثة Claude جديدة فقط، في بضعة أسطر في أولها، ولا تذهب إلى وكيل آخر أو موقع محادثة. والمهمة الخاصة تُذكر برقمها فقط." },
  how: { en: "Nothing was sent or saved and no model was called. A real send may also use the first layer, a refine or a brief.", ar: "لم يُرسل شيء ولم يُحفظ ولم يُستدعَ أي نموذج. وقد يستخدم الإرسال الفعلي الطبقة الأولى أو إعادة الصياغة أو موجزاً." },
  busy: { en: "Reading…", ar: "جارٍ القراءة…" },
} satisfies Record<string, Text>

/** The sentence, kept while moving between cards (a module's memory: gone when the app closes). Null until the person types. */
let draft: string | null = null

const live: PreviewDeps = { packs: gatePacks, categories: gateCategories, read: intentRead }

/** What the settings say now, for the gate's department and repo and for the switches that change what the view shows. */
interface Env extends PreviewEnv {
  aware: boolean
  askFirst: boolean
}

function useEnv(on: boolean, lang: "en" | "ar"): Env | null {
  const [env, setEnv] = useState<Env | null>(null)
  useEffect(() => {
    if (!on) return
    let alive = true
    const read = () =>
      loadSettings()
        .then((s) => alive && s && setEnv({ dept: s.department, repo: s.repo_by_department?.[s.department] || null, lang, aware: s.aware ?? true, askFirst: s.askFirst ?? true }))
        .catch(() => {})
    void read()
    // A switch saved in this dialog changes what the view says.
    window.addEventListener(SWITCH_EVENT, read)
    return () => {
      alive = false
      window.removeEventListener(SWITCH_EVENT, read)
    }
  }, [on, lang])
  return env
}

/** The sprint, the team and the login: three reads, each allowed to fail on its own. Read once for a department and repo. */
function useFacts(env: Env | null): Facts | null {
  const [facts, setFacts] = useState<{ key: string; value: Facts } | null>(null)
  const key = env ? `${env.dept}\u0000${env.repo ?? ""}` : ""
  useEffect(() => {
    if (!env) return
    let alive = true
    void Promise.allSettled([getProfile(), board(env.dept, env.repo, null), getTeam(env.dept)]).then(([p, b, t]) => {
      if (!alive) return
      setFacts({
        key,
        value: { login: p.status === "fulfilled" ? (p.value?.login ?? "") : "", sprint: b.status === "fulfilled" ? b.value.sprint : null, team: t.status === "fulfilled" ? t.value : null },
      })
    })
    return () => void (alive = false)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `key` stands for dept and repo
  }, [key])
  return facts?.key === key ? facts.value : null
}

const mark = { fontSize: 11, fontWeight: 600, padding: "1px 7px", borderRadius: 999, border: "1px solid currentColor", lineHeight: 1.5 } as const
const muted = { color: "var(--muted-foreground)" } as const

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div style={{ display: "flex", gap: 10, fontSize: 13, lineHeight: 1.6 }}>
      <span style={{ ...muted, flex: "0 0 108px" }}>{label}</span>
      <span style={{ minWidth: 0, overflowWrap: "anywhere" }}>{children}</span>
    </div>
  )
}

function Understood({ p, env, lang }: { p: Preview; env: Env | null; lang: Locale }) {
  const t = tr(lang === "ar")
  const u = p.understood
  if (!u) return <p style={{ margin: 0, fontSize: 13, ...muted }}>{t(copy.unread)}</p>
  const ids = (xs: string[]) => (xs.length ? xs.join(", ") : t(copy.none))
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
      <Row label={t(copy.dept)}>
        <bdi>{u.dept}</bdi> <span style={muted}>({t(u.picked ? copy.byWords : copy.byPick)})</span>
      </Row>
      {u.formula && <Row label={t(copy.formula)}><bdi dir="ltr">{u.formula}</bdi></Row>}
      {u.sub && <Row label={t(copy.sub)}><bdi dir="ltr">{u.sub}</bdi></Row>}
      {u.route && <Row label={t(copy.route)}><bdi dir="ltr">{u.route}</bdi></Row>}
      {u.repo && <Row label={t(copy.repo)}><bdi dir="ltr">{u.repo}</bdi></Row>}
      {u.category && <Row label={t(copy.kind)}><bdi dir="ltr">{u.category}</bdi></Row>}
      <Row label={t(copy.filled)}><bdi dir="ltr">{ids(u.filled)}</bdi></Row>
      <Row label={t(copy.missing)}>{u.missing.length ? u.missing.map((m) => m.label).join(lang === "ar" ? "، " : "; ") : t(copy.none)}</Row>
      {u.missing.length > 0 && env && <p style={{ margin: "2px 0 0", fontSize: 12, ...muted }}>{t(env.askFirst ? copy.asks : copy.noAsk)}</p>}
      {u.loose && <p style={{ margin: "2px 0 0", fontSize: 12, ...muted }}>{t(copy.loose)}</p>}
    </div>
  )
}

function Awareness({ rows, state, lang }: { rows: AwareRow[]; state: "on" | "off" | "loading"; lang: Locale }) {
  const t = tr(lang === "ar")
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
      {state === "off" ? (
        <p style={{ margin: 0, fontSize: 13 }}>{t(copy.awareOff)}</p>
      ) : state === "loading" ? (
        <p style={{ margin: 0, fontSize: 13, ...muted }}>{t(copy.awareLoading)}</p>
      ) : rows.length === 0 ? (
        <p style={{ margin: 0, fontSize: 13, ...muted }}>{t(copy.awareNone)}</p>
      ) : (
        <ul style={{ margin: 0, paddingInlineStart: 20, listStyle: "disc", fontSize: 13, lineHeight: 1.6 }}>
          {rows.map((r) => (
            <li key={r.kind} style={{ overflowWrap: "anywhere" }}>
              <bdi>{r.text}</bdi>
            </li>
          ))}
        </ul>
      )}
      {state !== "off" && <p style={{ margin: 0, fontSize: 12, ...muted }}>{t(copy.awareWhere)}</p>}
    </div>
  )
}

/** The words of a stage, in a box that follows the theme: a faint grey tint reads on the glass in light and dark. */
const words = { margin: 0, fontSize: 13, lineHeight: 1.6, overflowWrap: "anywhere", whiteSpace: "pre-wrap" } as const

export function MessageView({ card, lang }: { card: string; lang: Locale }) {
  const t = tr(lang === "ar")
  const inApp = useInMachine()
  const example = useMemo(() => exampleOf(lang), [lang])
  const [typed, setTyped] = useState<string | null>(draft)
  const sentence = typed ?? example.preview.typed
  const env = useEnv(inApp === true, lang)
  const facts = useFacts(env)
  const [answer, setAnswer] = useState<{ for: string; at: string; preview: Preview } | null>(null)
  const envKey = env ? `${env.dept}\u0000${env.repo ?? ""}` : ""

  // The gate runs once the sentence has rested; an answer that comes back after the sentence moved on is dropped (`alive`).
  useEffect(() => {
    if (!env) return
    let alive = true
    const id = setTimeout(() => {
      void runPreview(sentence, env, live).then((preview) => alive && setAnswer({ for: sentence, at: envKey, preview }))
    }, DEBOUNCE_MS)
    return () => {
      alive = false
      clearTimeout(id)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `envKey` stands for dept and repo; `env` also carries two switches the gate does not read
  }, [sentence, envKey, lang])

  const here = placeOf(card)
  const fresh = answer && answer.for === sentence && answer.at === envKey
  // Inside the app: what the gate made of this sentence (the last one, dimmed, while the next is read). Outside: the fixed example.
  const shown: Preview | null = inApp === false ? example.preview : (answer?.preview ?? null)
  const rows: AwareRow[] = useMemo(() => {
    if (inApp === false) return example.rows
    return env && facts ? awareRows(awarenessOf(shown?.typed ?? sentence, env, facts), lang) : []
  }, [inApp, example, env, facts, shown?.typed, sentence, lang])
  const awareState = inApp === false ? "on" : env && !env.aware ? "off" : facts && env ? "on" : "loading"

  const body = (s: Stage): React.ReactNode => {
    if (!shown) return <p style={{ margin: 0, fontSize: 13, ...muted }}>{t(copy.busy)}</p>
    switch (s.id) {
      case "typed":
        return <p style={words}><bdi>{shown.typed}</bdi></p>
      case "corrected":
        return shown.fixes.length === 0 && shown.corrected === shown.typed ? (
          <p style={{ ...words, ...muted }}>{t(copy.same)}</p>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
            <p style={words}><bdi>{shown.corrected}</bdi></p>
            {shown.fixes.map((f) => (
              <p key={`${f.from}>${f.to}`} style={{ margin: 0, fontSize: 12, ...muted }}>
                <bdi>{f.from}</bdi> → <bdi>{f.to}</bdi>
              </p>
            ))}
          </div>
        )
      case "reading":
        return <Understood p={shown} env={env} lang={lang} />
      case "awareness":
        return <Awareness rows={rows} state={awareState} lang={lang} />
      case "request":
        return (
          <div dir="auto" style={{ ...words, maxHeight: 190, overflowY: "auto", padding: "10px 12px", borderRadius: 10, background: "rgb(128 128 128 / 0.12)", fontFamily: "var(--font-mono, ui-monospace, monospace)", fontSize: 12, unicodeBidi: "plaintext" }}>
            {shown.request}
          </div>
        )
    }
  }

  return (
    <Section title={t(copy.title)}>
      <input
        type="text"
        dir="auto"
        value={sentence}
        readOnly={inApp !== true}
        maxLength={500}
        aria-label={t(copy.field)}
        onChange={(e) => (draft = e.target.value, setTyped(e.target.value))}
        // Keys typed here are the field's own: the strip behind the dialog never sees them. Esc is left alone and closes the dialog.
        onKeyDown={(e) => e.key !== "Escape" && e.stopPropagation()}
        className="focus-visible:ring-2 focus-visible:ring-foreground/60"
        style={{ width: "100%", padding: "8px 12px", fontSize: 14, borderRadius: 10, border: "1px solid rgb(128 128 128 / 0.35)", background: "rgb(128 128 128 / 0.12)", color: "inherit", outline: "none", opacity: inApp === false ? 0.85 : 1 }}
      />
      {inApp === false && <p style={{ margin: 0, fontSize: 12, fontWeight: 600 }}>{t(copy.example)}</p>}
      {(here === "before" || here === "after") && <p style={{ margin: 0, fontSize: 12, ...muted }}>{t(copy[here])}</p>}
      <ol style={{ listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: 12, opacity: inApp === true && !fresh ? 0.6 : 1, transition: "opacity 120ms" }} aria-busy={inApp === true && !fresh}>
        {STAGES.map((s) => {
          const current = here === s.id
          return (
            <li
              key={s.id}
              aria-current={current ? "step" : undefined}
              style={{ display: "flex", flexDirection: "column", gap: 4, paddingInlineStart: 12, borderInlineStart: `${current ? 3 : 1}px solid ${current ? "var(--foreground)" : "var(--border)"}` }}
            >
              <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
                <h4 style={{ margin: 0, fontSize: 13, fontWeight: s.added || current ? 700 : 600 }}>{t(s.name)}</h4>
                {s.added && <span style={mark}>{t(copy.added)}</span>}
                {current && <span style={{ ...mark, borderStyle: "dashed" }}>{t(copy.here)}</span>}
              </div>
              <p style={{ margin: 0, fontSize: 12, ...muted }}>{t(s.note)}</p>
              {body(s)}
            </li>
          )
        })}
      </ol>
      <p style={{ margin: 0, fontSize: 12, ...muted }}>{t(copy.how)}</p>
    </Section>
  )
}
