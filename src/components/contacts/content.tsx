"use client"

// `/contacts/?box=<id>` — the people in a company mailbox's address book. Bare: no title, no toolbar
// text. One quiet filter, the list by name, and small icons in the top corner (refresh, add). The
// mailbox follows `?box=` exactly as Messages does (default: the department's own).
import { useCallback, useEffect, useMemo, useState } from "react"
import { useSearchParams } from "next/navigation"
import { PlusIcon, RefreshCwIcon, Trash2Icon } from "lucide-react"

import type { Locale } from "@/components/local/config"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { cn } from "@/lib/utils"

import { tr } from "../chat/config"
import { addressOfBox, defaultMailbox } from "../messages/pure"
import { useDepartment } from "../menu/use-department"
import { OfficeCrumbs } from "../office/crumbs"
import { OpenInMachine, useInMachine } from "../shell/content"
import { PageShell } from "../shell/page"
import { contactsAdd, contactsList, contactsRemove } from "./actions"
import { copy } from "./config"
import ContactsLoading, { ContactsSkeleton } from "./loading"
import { errorText, filterContacts, sortContacts } from "./pure"
import type { Contact } from "./types"

const corner = "text-muted-foreground hover:text-foreground"

export default function Contacts({ lang }: { lang: Locale }): React.JSX.Element | null {
  const inApp = useInMachine()
  const params = useSearchParams()
  const { dept } = useDepartment()
  const t = tr(lang === "ar")
  const address = addressOfBox(params.get("box")) ?? defaultMailbox(dept)
  const [list, setList] = useState<Contact[] | null>(null)
  const [loaded, setLoaded] = useState<string | null>(null)
  const [error, setError] = useState<unknown>(null)
  const [busy, setBusy] = useState(false)
  const [q, setQ] = useState("")
  const [adding, setAdding] = useState(false)
  const [removing, setRemoving] = useState<Contact | null>(null)

  const load = useCallback(
    async (force: boolean) => {
      setBusy(true)
      try {
        const next = await contactsList(address, force)
        setList(next)
        setLoaded(address)
        setError(null)
      } catch (e) {
        setError(e)
      } finally {
        setBusy(false)
      }
    },
    [address],
  )

  useEffect(() => {
    if (inApp !== true) return
    setList(null)
    void load(false)
  }, [inApp, load])

  const shown = useMemo(() => sortContacts(filterContacts(list ?? [], q), lang), [list, q, lang])

  if (inApp === null) return <ContactsLoading />
  if (!inApp)
    return (
      <PageShell title={t(copy.title)}>
        <OpenInMachine lang={lang} />
      </PageShell>
    )

  return (
    <PageShell crumbs={<OfficeCrumbs lang={lang} />} title={t(copy.title)} className="max-w-3xl flex-1 gap-4">
      <div className="sticky top-0 z-10 -mt-2 flex items-center justify-end gap-0.5">
        <Button size="icon" variant="ghost" className={corner} aria-label={t(copy.newContact)} title={t(copy.newContact)} onClick={() => setAdding(true)}>
          <PlusIcon strokeWidth={1.75} />
        </Button>
        <Button size="icon" variant="ghost" className={corner} disabled={busy} aria-label={t(copy.refresh)} title={t(copy.refresh)} onClick={() => void load(true)}>
          <RefreshCwIcon strokeWidth={1.75} className={cn(busy && "animate-spin")} />
        </Button>
      </div>
      <Input value={q} onChange={(e) => setQ(e.target.value)} aria-label={t(copy.filter)} placeholder={t(copy.filter)} autoComplete="off" className="border-0 bg-transparent shadow-none focus-visible:ring-0" />
      {error !== null && (
        <p role="alert" className="text-muted-foreground text-sm" dir="auto">
          {t(errorText(error))}
        </p>
      )}
      {list === null || loaded !== address ? (
        error === null && <ContactsSkeleton />
      ) : shown.length === 0 ? (
        <p className="text-muted-foreground text-sm">{t(list.length === 0 ? copy.empty : copy.noMatch)}</p>
      ) : (
        <ul className="flex flex-col">
          {shown.map((c) => (
            <li key={`${c.book}/${c.uid}`} className="group flex items-center justify-between gap-2 rounded-md py-2 ps-1 pe-1 focus-within:bg-muted/40 hover:bg-muted/40">
              <div className="flex min-w-0 flex-col items-start">
                <span className="truncate text-sm" dir="auto">
                  {c.name || c.emails[0]}
                </span>
                {(c.name ? c.emails : c.emails.slice(1)).map((e) => (
                  <span key={e} dir="ltr" className="text-muted-foreground truncate text-start text-xs">
                    {e}
                  </span>
                ))}
                {c.org && (
                  <span className="text-muted-foreground/70 truncate text-xs" dir="auto">
                    {c.org}
                  </span>
                )}
              </div>
              <Button
                size="icon"
                variant="ghost"
                className={cn(corner, "shrink-0 opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 focus-visible:opacity-100")}
                aria-label={t(copy.remove)}
                title={t(copy.remove)}
                onClick={() => setRemoving(c)}
              >
                <Trash2Icon strokeWidth={1.75} />
              </Button>
            </li>
          ))}
        </ul>
      )}
      {adding && (
        <AddDialog
          lang={lang}
          address={address}
          onClose={() => setAdding(false)}
          onDone={() => {
            setAdding(false)
            void load(true)
          }}
        />
      )}
      {removing && (
        <RemoveDialog
          lang={lang}
          contact={removing}
          onClose={() => setRemoving(null)}
          onDone={() => {
            setRemoving(null)
            void load(true)
          }}
        />
      )}
    </PageShell>
  )
}

function AddDialog({ lang, address, onClose, onDone }: { lang: Locale; address: string; onClose: () => void; onDone: () => void }) {
  const t = tr(lang === "ar")
  const [name, setName] = useState("")
  const [email, setEmail] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<unknown>(null)
  async function save() {
    setBusy(true)
    setError(null)
    try {
      await contactsAdd(address, name.trim(), email.trim())
      onDone()
    } catch (e) {
      setError(e)
      setBusy(false)
    }
  }
  return (
    <Dialog open onOpenChange={(open) => !open && !busy && onClose()}>
      <DialogContent dir={lang === "ar" ? "rtl" : "ltr"}>
        <DialogTitle className="text-base">{t(copy.newContact)}</DialogTitle>
        <DialogDescription className="sr-only">{t(copy.newContact)}</DialogDescription>
        <form
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault()
            if (!busy && email.trim()) void save()
          }}
        >
          <Input value={name} onChange={(e) => setName(e.target.value)} dir="auto" aria-label={t(copy.name)} placeholder={t(copy.name)} autoComplete="off" autoFocus />
          <Input value={email} onChange={(e) => setEmail(e.target.value)} dir="ltr" type="email" aria-label={t(copy.email)} placeholder={t(copy.email)} autoComplete="off" spellCheck={false} />
          {error !== null && (
            <p role="alert" className="text-destructive text-sm" dir="auto">
              {t(errorText(error))}
            </p>
          )}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={onClose} disabled={busy}>
              {t(copy.cancel)}
            </Button>
            <Button type="submit" disabled={busy || !email.trim()}>
              {t(busy ? copy.saving : copy.save)}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}

function RemoveDialog({ lang, contact, onClose, onDone }: { lang: Locale; contact: Contact; onClose: () => void; onDone: () => void }) {
  const t = tr(lang === "ar")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<unknown>(null)
  async function run() {
    setBusy(true)
    setError(null)
    try {
      await contactsRemove(contact)
      onDone()
    } catch (e) {
      setError(e)
      setBusy(false)
    }
  }
  return (
    <Dialog open onOpenChange={(open) => !open && !busy && onClose()}>
      <DialogContent dir={lang === "ar" ? "rtl" : "ltr"}>
        <DialogTitle className="text-base" dir="auto">
          {contact.name || contact.emails[0]}
        </DialogTitle>
        <DialogDescription>{t(copy.confirmRemove)}</DialogDescription>
        {error !== null && (
          <p role="alert" className="text-destructive text-sm" dir="auto">
            {t(errorText(error))}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            {t(copy.cancel)}
          </Button>
          <Button variant="destructive" onClick={() => void run()} disabled={busy}>
            {t(busy ? copy.removing : copy.yes)}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
