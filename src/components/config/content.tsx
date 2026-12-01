"use client"

import { useCallback, useEffect, useState } from "react"

import { Section } from "../shell/page"
import {
  configLoad,
  loadSecrets,
  removeSetting,
  setNotify,
  setSetting,
  type ConfigView,
  type WriteOutcome,
} from "./actions"

const link = "text-sm font-medium text-primary rounded-full px-2.5 py-1 transition-colors hover:bg-background disabled:opacity-50"
const field = "h-10 min-w-0 flex-1 rounded-full bg-muted px-4 text-sm outline-none"
const card = "space-y-3 rounded-2xl bg-background p-4"

/** What General folds in from the old Configuration page: the notify line, personal settings keys (folded away), team secrets. In the app only. */
export function ConfigSections({ isAr }: { isAr: boolean }) {
  const t = (en: string, ar: string) => (isAr ? ar : en)
  const [view, setView] = useState<ConfigView | null>(null)
  const [notify, setNotifyText] = useState("")
  const [gist, setGist] = useState("")
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)
  const [busy, setBusy] = useState(false)

  const reload = useCallback(async () => {
    const v = await configLoad()
    if (!v) return
    setView(v)
    setNotifyText(v.notify ?? "")
  }, [])

  useEffect(() => {
    reload().catch((e) => setMessage({ ok: false, text: String(e) }))
  }, [reload])

  /** Runs a guarded write and says what happened, including a restore after a RED health check. */
  async function write(job: () => Promise<WriteOutcome>) {
    setBusy(true)
    setMessage(null)
    try {
      const out = await job()
      setMessage({
        ok: out.ok,
        text: out.rolled_back
          ? t("Health went RED, so the previous content was restored.", "تحول الفحص إلى الأحمر فأُعيد المحتوى السابق.")
          : `${t("Saved", "تم الحفظ")} · health ${out.verdict}`,
      })
      await reload()
    } catch (e) {
      setMessage({ ok: false, text: String(e) })
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      {message && <p className={`text-sm ${message.ok ? "text-muted-foreground" : "text-destructive"}`}>{message.text}</p>}

      <Section title={t("Notifications line", "سطر الإشعارات")}>
      <div className={card}>
        <p className="text-xs text-muted-foreground" dir="ltr">~/.claude/.kun-notify</p>
        <form
          className="flex items-center gap-3"
          onSubmit={(e) => {
            e.preventDefault()
            void write(() => setNotify(notify))
          }}
        >
          <input dir="ltr" className={field} value={notify} maxLength={200} onChange={(e) => setNotifyText(e.target.value)} />
          <button type="submit" className={link} disabled={busy || !notify.trim()}>{t("Save", "حفظ")}</button>
        </form>
      </div>
      </Section>

      <details className="group">
      <summary className="cursor-pointer text-sm text-muted-foreground">{t("Personal settings", "إعدادات شخصية")}</summary>
      <div className={`${card} mt-3`}>
        <p className="text-xs text-muted-foreground" dir="ltr">~/.claude/settings.json</p>
        <p className="text-xs text-muted-foreground">
          {view?.template_found
            ? t("Only model, voice and keys kun does not manage.", "النموذج والصوت والمفاتيح التي لا يديرها kun فقط.")
            : t("kun's settings template was not found, so only model and voice can be edited.", "لم يُعثر على قالب إعدادات kun، فيُعدَّل النموذج والصوت فقط.")}
        </p>
        <ul className="space-y-2">
          {view?.settings.map((s) => (
            <SettingRow key={s.key} entry={s} busy={busy} isAr={isAr} onSave={(v) => write(() => setSetting(s.key, v))} onRemove={() => write(() => removeSetting(s.key))} />
          ))}
        </ul>
        <NewSetting busy={busy} isAr={isAr} onAdd={(k, v) => write(() => setSetting(k, v))} />
      </div>
      </details>

      <Section title={t("Team secrets", "أسرار الفريق")}>
      <div className={card}>
        <p className="text-sm">
          <span dir="ltr">~/.claude/.env</span> · {view?.env_present ? t("present", "موجود") : t("absent", "غير موجود")}
          <span className="block text-xs text-muted-foreground">{t("Values are never shown here.", "لا تُعرض القيم هنا أبداً.")}</span>
        </p>
        <form
          className="flex items-center gap-3"
          onSubmit={(e) => {
            e.preventDefault()
            loadSecrets(gist.trim())
              .then(() => setMessage({ ok: true, text: t("Opened Terminal. Finish there.", "فُتحت الطرفية. أكمل هناك.") }))
              .catch((er) => setMessage({ ok: false, text: String(er) }))
          }}
        >
          <input dir="ltr" className={field} value={gist} onChange={(e) => setGist(e.target.value)} placeholder="GIST_ID" aria-label="Gist id" />
          <button type="submit" className={link} disabled={!gist.trim()}>{t("Load secrets from Gist", "حمّل الأسرار من Gist")}</button>
        </form>
      </div>
      </Section>
    </>
  )
}

function SettingRow({ entry, busy, isAr, onSave, onRemove }: { entry: ConfigView["settings"][number]; busy: boolean; isAr: boolean; onSave: (json: string) => void; onRemove: () => void }) {
  const [value, setValue] = useState(entry.value)
  useEffect(() => setValue(entry.value), [entry.value])
  return (
    <li className="flex items-center gap-2">
      <span className="w-36 shrink-0 truncate text-sm font-medium" dir="ltr">{entry.key}</span>
      {entry.hidden ? (
        <span className="text-xs text-muted-foreground">{isAr ? "مخفي" : "hidden"}</span>
      ) : (
        <>
          <input dir="ltr" className={field} value={value} onChange={(e) => setValue(e.target.value)} aria-label={entry.key} />
          <button className={link} disabled={busy || value === entry.value} onClick={() => onSave(value)}>{isAr ? "حفظ" : "Save"}</button>
          <button className="text-sm font-medium text-destructive rounded-full px-2.5 py-1 transition-colors hover:bg-background disabled:opacity-50" disabled={busy} onClick={onRemove}>{isAr ? "أزل" : "Remove"}</button>
        </>
      )}
    </li>
  )
}

function NewSetting({ busy, isAr, onAdd }: { busy: boolean; isAr: boolean; onAdd: (key: string, json: string) => void }) {
  const [key, setKey] = useState("")
  const [value, setValue] = useState("")
  return (
    <form
      className="flex items-center gap-2"
      onSubmit={(e) => {
        e.preventDefault()
        onAdd(key.trim(), value.trim())
        setKey("")
        setValue("")
      }}
    >
      <input dir="ltr" className="h-10 w-36 shrink-0 rounded-full bg-muted px-4 text-sm outline-none" value={key} onChange={(e) => setKey(e.target.value)} placeholder="key" aria-label="key" />
      <input dir="ltr" className={field} value={value} onChange={(e) => setValue(e.target.value)} placeholder='"value" or {"json": true}' aria-label="value" />
      <button type="submit" className={link} disabled={busy || !key.trim() || !value.trim()}>{isAr ? "أضف" : "Add"}</button>
    </form>
  )
}
