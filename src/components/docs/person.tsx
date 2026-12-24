"use client"

// docs/person — a person's card (photo, who they are, links) and a quiet list of links, as a page's blocks draw them.
import { tr } from "@/components/chat/config"
import type { Locale } from "@/components/local/config"

import { BlurImg } from "../atom/blur-media"
import { openExternal } from "../brainstorm/actions"
import type { LinkRow, Person } from "./config"

/** Titles that open in the system browser, each with who it is by. */
function Rows({ links, lang }: { links: LinkRow[]; lang: Locale }) {
  const t = tr(lang === "ar")
  return (
    <ul className="flex flex-col gap-3 text-sm leading-snug">
      {links.map((l) => (
        <li key={l.url} className="flex flex-col gap-0.5">
          <a
            href={l.url}
            onClick={(e) => {
              e.preventDefault()
              void openExternal(l.url)
            }}
            className="w-fit text-start text-blue-600 underline underline-offset-4 dark:text-blue-400"
          >
            {t(l.text)}
          </a>
          <span className="text-muted-foreground">{t(l.by)}</span>
        </li>
      ))}
    </ul>
  )
}

export function LinkList({ links, lang }: { links: LinkRow[]; lang: Locale }) {
  return (
    <div className="max-h-full w-80 shrink-0 overflow-y-auto">
      <Rows links={links} lang={lang} />
    </div>
  )
}

export function PersonCard({ person, lang }: { person: Person; lang: Locale }) {
  const t = tr(lang === "ar")
  return (
    <div className="flex max-h-full w-[36rem] shrink-0 items-start gap-6 overflow-y-auto rounded-2xl border border-foreground/15 p-6">
      <div className="flex w-36 shrink-0 flex-col gap-2">
        {/* BlurImg has an empty alt, so the box carries the picture's name. */}
        <div role="img" aria-label={t(person.name)} className="relative size-36 overflow-hidden rounded-2xl bg-muted">
          <BlurImg url={person.photo} className="size-full object-cover" />
        </div>
        <p className="text-xs text-muted-foreground">{t(person.credit)}</p>
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-4">
        <div className="flex flex-col gap-1">
          <h3 className="font-docs-head text-2xl leading-tight font-semibold tracking-[-0.01em]">{t(person.name)}</h3>
          <p className="text-sm text-muted-foreground">{t(person.role)}</p>
        </div>
        <div className="flex flex-col gap-2 text-sm leading-relaxed">
          {person.lines.map((l) => (
            <p key={l.en}>{t(l)}</p>
          ))}
        </div>
        <Rows links={person.links} lang={lang} />
      </div>
    </div>
  )
}
