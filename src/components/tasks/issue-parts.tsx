"use client"

// tasks — the small pieces the issue page and its timeline share: a face, a label, a comment card, a linked issue.
import { CheckCircle2Icon, CircleDotIcon, CircleSlashIcon, GitPullRequestIcon } from "lucide-react"

import { cn } from "@/lib/utils"

import { ago, role, type State } from "./issue-page-pure"
import type { PageActor, PageLabel, PageRef } from "./types"

export const STATE_ICON = { open: CircleDotIcon, done: CheckCircle2Icon, dropped: CircleSlashIcon } as const
export const STATE_BG: Record<State, string> = { open: "bg-(--gh-open)", done: "bg-(--gh-done)", dropped: "bg-(--gh-dropped)" }

export function Face({ who, size = 20 }: { who: PageActor; size?: number }): React.JSX.Element {
  // A GitHub avatar, at most 24 px: no blur-up needed.
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={who.avatar || `https://github.com/${encodeURIComponent(who.login)}.png?size=48`} alt="" width={size} height={size} className="inline-block shrink-0 rounded-full bg-(--gh-head)" style={{ width: size, height: size }} />
}

export function Label({ label }: { label: PageLabel }): React.JSX.Element {
  return (
    <span dir="auto" className="inline-block max-w-full truncate rounded-full px-[7px] align-middle text-xs leading-[18px] font-semibold" style={{ background: label.color, color: label.light ? "#000" : "#fff" }}>
      {label.name}
    </span>
  )
}

const badge = "rounded-full border border-(--gh-line) px-[7px] text-xs leading-[18px] font-medium text-(--gh-muted)"

/** A comment, and the issue's own body, which GitHub draws the same way. */
export function Card({ who, verb, at, now, association, author, html }: { who: PageActor; verb?: string; at: string; now: number; association: string; /** Written by the one who opened the issue. */ author?: boolean; html: string }): React.JSX.Element {
  const tie = role(association)
  return (
    <article className="relative min-w-0 rounded-md border border-(--gh-line) bg-(--gh-bg)">
      <header className="flex min-h-9 items-center gap-2 rounded-t-md border-b border-(--gh-line) bg-(--gh-head) px-2 py-1">
        <Face who={who} size={24} />
        <p className="min-w-0 flex-1 truncate">
          <span className="font-medium">{who.login}</span>{" "}
          <span className="text-xs text-(--gh-muted)">
            {verb} <time dateTime={at}>{ago(at, now)}</time>
          </span>
        </p>
        {tie && <span className={badge}>{tie}</span>}
        {author && <span className={badge}>Author</span>}
      </header>
      {html ? (
        // Cleaned in Rust (tasks/page_html.rs) on top of GitHub's own sanitizer.
        <div dir="auto" className="gh-md p-4" dangerouslySetInnerHTML={{ __html: html }} />
      ) : (
        <p className="p-4 text-(--gh-muted) italic">No description provided.</p>
      )}
    </article>
  )
}

/** A linked issue or pull request: its state, its title, its number. The page decides where the link opens. */
export function Linked({ to, repo }: { to: PageRef; /** The repository of the page it stands on. */ repo: string }): React.JSX.Element {
  const pull = to.url.includes("/pull/")
  const state: State = to.state === "OPEN" ? "open" : "done"
  const Icon = pull ? GitPullRequestIcon : STATE_ICON[state]
  return (
    <a href={to.url} className="flex min-w-0 items-start gap-2 hover:text-(--gh-link)">
      <Icon aria-label={to.state.toLowerCase()} className={cn("mt-[3px] size-4 shrink-0", state === "open" ? "text-(--gh-open)" : "text-(--gh-done)")} />
      <span className="min-w-0">
        <span dir="auto" className="font-medium">{to.title}</span>{" "}
        <span className="text-(--gh-muted)">{to.repo === repo ? "" : to.repo}#{to.number}</span>
      </span>
    </a>
  )
}
