"use client"

// docs/article — one page of the guide as the content of the strip, after the Finder's columns: the big title with its description,
// then one group per block (a heading above its row) and the previous/next links. Left to right, right to left in Arabic, by itself.
import { useRef, useState } from "react"

import { tr } from "@/components/chat/config"
import type { Locale } from "@/components/local/config"
import { ListIcon } from "lucide-react"

import { MenuSelect } from "../chat/department-select"
import { ChatNet } from "./chat-net"
import { Group, PageCards, Prose } from "./cards"
import type { Block, Page } from "./config"
import { Flow, StatusDot } from "./flow"
import { LanesMap } from "./lanes-map"
import { chatSlots, DiscussPage } from "./slots"
import { ModelCards } from "./model-panel"
import { usePages } from "./pages"
import { PassesMap } from "./passes-map"
import Chain from "./order"
import { ORDER_CHAIN } from "./order-pure"
import { LinkList, PersonCard } from "./person"
import { Strip, useFitWords } from "./strip"
import { neighbours } from "./story-pure"

const link = "text-start text-blue-600 underline underline-offset-4 dark:text-blue-400"
const copy = {
  prev: { en: "Previous", ar: "السابق" },
  next: { en: "Next", ar: "التالي" },
  up: { en: "Up to", ar: "إلى" },
  first: { en: "From the start", ar: "من البداية" },
}
/** The first column of the content: the title, then the description under it. The longest word of the title always fits. */
function Banner({ page, lang }: { page: Page; lang: Locale }) {
  const t = tr(lang === "ar")
  const title = useRef<HTMLHeadingElement>(null)
  useFitWords(title)
  return (
    <header className="flex h-full w-96 shrink-0 flex-col gap-5 ps-2 font-docs">
      <h1 ref={title} className="font-docs-head text-5xl leading-[1.05] font-bold text-balance tracking-[-0.02em]">
        {t(page.heading ?? page.title)}
      </h1>
      <p className="text-[17px] leading-relaxed text-muted-foreground">{t(page.lead)}</p>
    </header>
  )
}

export function Article({
  page,
  lang,
  onPick,
  columns,
  rest,
  live,
}: {
  page: Page
  lang: Locale
  /** Open another page: a station of the chain, a child, the previous or next page. */
  onPick: (id: string) => void
  /** The Finder's columns, drawn in front of the content in the same strip. */
  columns: React.ReactNode
  /** The index of the child the strip rests on after a new page: the first of the last two columns. */
  rest: number
  /** Live widgets by slot id (the Wallet); a block that names one draws it here. */
  live?: Record<string, React.ReactNode>
}) {
  const t = tr(lang === "ar")
  // What each select shows, by page and block; a page opens on its first choice.
  const [picked, setPicked] = useState<Record<string, string>>({})
  const nb = neighbours(page, usePages())
  const nextLabel = nb.kind === "up" ? copy.up : nb.kind === "first" ? copy.first : copy.next
  const links = (
    <>
      {nb.prev && (
        <button type="button" onClick={() => onPick(nb.prev!.id)} className={link}>
          {t(copy.prev)}: {t(nb.prev.title)}
        </button>
      )}
      {nb.next && (
        <button type="button" onClick={() => onPick(nb.next!.id)} className={link}>
          {t(nextLabel)}: {t(nb.next.title)}
        </button>
      )}
    </>
  )
  const groups: React.ReactNode[] = []
  if (page.view === "order")
    groups.push(
      <Group key="chain" top>
        <Chain data={ORDER_CHAIN} lang={lang} onPick={onPick} foot={links} />
      </Group>,
    )
  const draw = (b: Block, key: string) => {
    if (b.discuss) return void groups.push(<Group key={key}><DiscussPage page={page} lang={lang} /></Group>)
    const slot = b.live ? live?.[b.live] : undefined
    // A block that is only a slot the host does not fill draws nothing: no heading, no empty room.
    if (b.live && !slot && ![b.lines, b.items, b.track, b.cards, b.models, b.network, b.flow, b.phases, b.chain, b.person, b.links].some(Boolean)) return
    const items = b.items?.map(t)
    groups.push(
      <Group key={key} head={b.head && t(b.head)}>
        {(b.lines || items || b.track) && (
          <Prose>
            {b.lines?.map((l) => <p key={l.en}>{t(l)}</p>)}
            {items && (
              <ul className="list-disc ps-5">
                {items.map((x, i) => (
                  <li key={i}>{x}</li>
                ))}
              </ul>
            )}
            {b.track?.map((r) => (
              <div key={r.text.en}>
                <p>{t(r.text)}</p>
                <code dir="ltr" className="mt-1 block font-mono text-[11px] text-muted-foreground [overflow-wrap:anywhere]">
                  {r.code}
                </code>
                <div className="mt-1">
                  <StatusDot status={r.status} lang={lang} word />
                </div>
              </div>
            ))}
          </Prose>
        )}
        {b.person && <PersonCard person={b.person} lang={lang} />}
        {b.cards && <PageCards cards={b.cards} lang={lang} onPick={onPick} />}
        {b.chain && <Chain data={b.chain} lang={lang} onPick={onPick} />}
        {b.links && <LinkList links={b.links} lang={lang} />}
        {slot}
        {b.models && <ModelCards ids={b.models} lang={lang} />}
        {b.network === "lanes" && <LanesMap lang={lang} />}
        {b.network === "passes" && <PassesMap lang={lang} />}
        {b.network === "chat" && <ChatNet lang={lang} />}
        {(b.flow || b.phases) && (
          <div className="h-full shrink-0 overflow-y-auto">
            <Flow flow={b.flow} phases={b.phases} details={b.details} slots={b.details ? chatSlots(lang) : undefined} lang={lang} />
          </div>
        )}
      </Group>,
    )
  }
  page.blocks.forEach((b, k) => {
    const key = `${page.id}/${k}`
    if (!b.picker) return draw(b, key)
    const choice = b.picker.find((c) => c.id === picked[key]) ?? b.picker[0]
    groups.push(
      <Group key={key} head={b.head && t(b.head)}>
        <div className="flex w-56 shrink-0 flex-col gap-3">
          <MenuSelect
            isAr={lang === "ar"}
            label={t(b.head ?? page.title)}
            icon={<ListIcon className="size-4 shrink-0" aria-hidden />}
            options={b.picker.map((c) => ({ key: c.id, label: t(c.title), icon: <ListIcon className="size-4" aria-hidden /> }))}
            value={choice.id}
            onChange={(id) => id && setPicked({ ...picked, [key]: id })}
            allLabel=""
            allIcon={null}
            noAll
            className="w-fit max-w-full"
            layer={120}
          />
          <p className="text-sm leading-relaxed text-muted-foreground">{t(choice.lead)}</p>
        </div>
      </Group>,
    )
    choice.blocks.forEach((inner, n) => draw(inner, `${key}/${choice.id}/${n}`))
  })

  return (
    <Strip lang={lang} label={t(page.title)} rest={rest} restKey={page.id}>
      {columns}
      <div className="flex h-full min-w-0 shrink-0 items-stretch gap-12 pb-3 pt-1.5 font-docs" style={{ paddingInline: "56px 48px" }}>
        <Banner page={page} lang={lang} />
        {groups}
        {page.view !== "order" && (
          <nav className="flex h-full shrink-0 flex-col justify-end gap-2 text-sm" aria-label={t(page.title)}>
            {links}
          </nav>
        )}
      </div>
    </Strip>
  )
}
