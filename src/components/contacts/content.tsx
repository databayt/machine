"use client"

// `/contacts/?box=<id>&id=<contact>` — the people in a company mailbox's address book, laid out like Apple
// Contacts: the A–Z list beside the open contact's card, inside the office layout (its mailbox column is fixed).
// The mailbox follows `?box=` exactly as Messages does (default: the department's own); the open contact is
// `?id=` (its uid, or one of its emails). Below `lg` one pane shows at a time.
import { useCallback, useEffect, useMemo, useState } from "react"
import { useRouter, useSearchParams } from "next/navigation"

import type { Locale } from "@/components/local/config"

import { tr } from "../chat/config"
import { addressOfBox, defaultMailbox } from "../messages/pure"
import { useDepartment } from "../menu/use-department"
import { useOffice } from "../office/state"
import { OpenInMachine } from "../shell/content"
import { contactsList } from "./actions"
import { ContactCard } from "./card"
import { AddDialog, RemoveDialog } from "./dialogs"
import { ContactList } from "./list"
import ContactsLoading from "./loading"
import { contactId, errorText, filterContacts, findContact, sortContacts } from "./pure"
import type { Contact } from "./types"

export default function Contacts({ lang }: { lang: Locale }): React.JSX.Element | null {
  const { inApp, toggleBoxes } = useOffice()
  const params = useSearchParams()
  const router = useRouter()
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
  const ready = list !== null && loaded === address
  const open = ready ? findContact(list, params.get("id")) : null

  /** The address with `id` set (or dropped), `box` and anything else kept as it is. */
  const go = (id: string | null, replace = false) => {
    const next = new URLSearchParams(params.toString())
    if (id) next.set("id", id)
    else next.delete("id")
    const qs = next.toString()
    const href = `/${lang}/contacts/${qs ? `?${qs}` : ""}`
    if (replace) router.replace(href)
    else router.push(href)
  }

  if (inApp === null) return <ContactsLoading />
  if (!inApp)
    return (
      <div className="flex flex-1 items-center justify-center p-6">
        <OpenInMachine lang={lang} />
      </div>
    )

  return (
    <>
      <ContactList
        lang={lang}
        shown={shown}
        total={list?.length ?? 0}
        ready={ready}
        selectedId={open ? contactId(open) : null}
        q={q}
        onQ={setQ}
        error={error === null ? null : t(errorText(error))}
        hidden={!!params.get("id")}
        onToggleBoxes={toggleBoxes}
        onAdd={() => setAdding(true)}
        onOpen={(c) => go(contactId(c))}
      />
      <ContactCard lang={lang} contact={open} busy={busy} hidden={!params.get("id")} onBack={() => go(null)} onRefresh={() => void load(true)} onRemove={() => open && setRemoving(open)} />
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
            go(null, true)
            void load(true)
          }}
        />
      )}
    </>
  )
}
