// messages — what the classifier and the filters need for the connected mailboxes, loaded beside the list.
import { useEffect, useMemo, useState } from "react"

import { repoMenu } from "../chat/actions"
import type { RepoEntry } from "../chat/types"
import { contactsList } from "../contacts/actions"
import { loadTasks } from "../menu/data"
import { getProfile } from "../profile/actions"
import { type Contact, type Ctx, hotTasks, MENU_REPOS } from "./context"
import type { MailContext } from "./list"

/**
 * What the classifier and the filters need, loaded once the mailboxes are known: the departments, the
 * repo menu, the sprint's tasks and the contacts of every connected mailbox. Each part falls back to
 * empty, so the list reads without any of them.
 */
export function useMailContext(connected: string[], dept: string): MailContext | null {
  const [depts, setDepts] = useState<MailContext["depts"]>([])
  const [repos, setRepos] = useState<readonly RepoEntry[]>([])
  const [tasks, setTasks] = useState<Ctx["tasks"]>([])
  const [contacts, setContacts] = useState<Ctx["contacts"]>(new Map())
  const key = connected.join("|")

  useEffect(() => {
    let live = true
    void getProfile()
      .then((p) => live && setDepts((p?.departments ?? []).map((d) => ({ name: d.name, title: { en: d.title, ar: d.title_ar || d.title } }))))
      .catch(() => {})
    return () => {
      live = false
    }
  }, [])

  useEffect(() => {
    let live = true
    void repoMenu(dept)
      .then((m) => live && setRepos(m))
      .catch(() => live && setRepos([]))
    void loadTasks(dept).then((v) => live && setTasks(hotTasks(v)))
    return () => {
      live = false
    }
  }, [dept])

  useEffect(() => {
    let live = true
    void Promise.allSettled(connected.map((a) => contactsList(a))).then((all) => {
      if (!live) return
      const map = new Map<string, Contact>()
      for (const r of all) if (r.status === "fulfilled") for (const c of r.value) for (const e of c.emails) map.set(e.trim().toLowerCase(), { org: c.org })
      setContacts(map)
    })
    return () => {
      live = false
    }
    // `connected` is read through its joined key.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])

  return useMemo(
    () => (depts.length === 0 && repos.length === 0 ? null : { ctx: { repos: repos.length ? repos.map((r) => r.name) : MENU_REPOS, contacts, tasks, own: connected, now: 0 }, repos, depts }),
    // `connected` is read through its joined key.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [depts, repos, contacts, tasks, key],
  )
}
