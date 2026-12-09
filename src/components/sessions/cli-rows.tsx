"use client"

// sessions — the terminal's own sessions in the working repo's clone, as one panel under the chats.
import Link from "next/link"
import { PlayIcon, TerminalIcon } from "lucide-react"

import type { Locale } from "@/components/local/config"

import { iconButton } from "../plugins/card"
import { Section } from "../shell/page"
import { cliHref } from "./cli-pure"
import { COPY, type Copy } from "./config"
import { Panel, Row } from "./row"
import { relativeTime } from "./resume-pure"
import type { CliSession } from "./types"

interface CliRowsProps {
  lang: Locale
  isAr: boolean
  t: (k: Copy) => string
  rows: CliSession[]
  repo: string | null | undefined
  now: number
}

export function CliRows({ lang, isAr, t, rows, repo: cliRepo, now }: CliRowsProps) {
  return (
    <Section title={t(COPY.terminal)}>
      <Panel>
        {rows.map((s) => {
          const name = s.title || t(COPY.untitled)
          const href = cliHref(lang, s)
          return (
            <Row
              key={s.id}
              icon={TerminalIcon}
              repo={cliRepo}
              title={name}
              href={href}
              meta={
                <>
                  {cliRepo && <><bdi dir="ltr">{cliRepo}</bdi> · </>}
                  {relativeTime(s.updatedAt, now, isAr)}
                </>
              }
              actions={
                <Link href={href} aria-label={`${t(COPY.resume)}: ${name}`} title={t(COPY.resume)} className={iconButton}>
                  <PlayIcon className="size-4 rtl:rotate-180" aria-hidden />
                </Link>
              }
            />
          )
        })}
      </Panel>
    </Section>
  )
}
