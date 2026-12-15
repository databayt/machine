"use client"

// tasks — the issue page's timeline: comments as cards, everything else as one line on the rail, as on GitHub.
import type { LucideIcon } from "lucide-react"
import { CircleDotIcon, GitCommitHorizontalIcon, LinkIcon, PencilIcon, TagIcon, UserIcon } from "lucide-react"

import { cn } from "@/lib/utils"

import { ago, closedAs, stateOf } from "./issue-page-pure"
import { Card, Face, Label, Linked, STATE_BG, STATE_ICON } from "./issue-parts"
import type { PageActor, PageItem } from "./types"

export function Timeline({ items, repo, author, now }: { items: PageItem[]; repo: string; /** Who opened the issue. */ author: string; now: number }): React.JSX.Element {
  return (
    <ol className="relative flex flex-col gap-4 py-4 before:absolute before:inset-y-0 before:start-[21px] before:w-0.5 before:bg-(--gh-soft)">
      {items.map((item, i) => (
        <li key={i} className="relative min-w-0">
          {item.kind === "comment" ? (
            <Card who={item.actor} at={item.at} now={now} association={item.association} author={item.actor.login === author} html={item.html} />
          ) : (
            <Event item={item} repo={repo} now={now} />
          )}
        </li>
      ))}
    </ol>
  )
}

function Event({ item, repo, now }: { item: Exclude<PageItem, { kind: "comment" }>; repo: string; now: number }): React.JSX.Element {
  switch (item.kind) {
    case "labels":
      return (
        <Line icon={TagIcon} who={item.actor} at={item.at} now={now}>
          {item.added.length > 0 && <>added {item.added.map((l) => <span key={l.name}><Label label={l} /> </span>)}</>}
          {item.added.length > 0 && item.removed.length > 0 && "and "}
          {item.removed.length > 0 && <>removed {item.removed.map((l) => <span key={l.name}><Label label={l} /> </span>)}</>}
        </Line>
      )
    case "assigned": {
      const self = item.removed.length === 0 && item.added.length === 1 && item.added[0] === item.actor.login
      const names = (list: string[]) => <b className="font-semibold text-(--gh-fg)">{list.join(", ")}</b>
      return (
        <Line icon={UserIcon} who={item.actor} at={item.at} now={now}>
          {self ? "self-assigned this" : (
            <>
              {item.added.length > 0 && <>assigned {names(item.added)}</>}
              {item.added.length > 0 && item.removed.length > 0 && " and "}
              {item.removed.length > 0 && <>unassigned {names(item.removed)}</>}
            </>
          )}
        </Line>
      )
    }
    case "commits":
      return (
        <Line
          icon={GitCommitHorizontalIcon}
          who={item.actor}
          at={item.at}
          now={now}
          below={item.commits.map((c, i) => (
            <a key={`${i}:${c.sha}`} href={c.url} className="flex min-w-0 items-baseline justify-between gap-4 font-mono text-xs text-(--gh-muted) hover:text-(--gh-link)">
              <span className="min-w-0 [overflow-wrap:anywhere]">{c.message}</span>
              <span className="shrink-0 text-(--gh-fg)">{c.sha}</span>
            </a>
          ))}
        >
          {item.commits.length === 1 ? "added a commit that references this issue" : `added ${item.commits.length} commits that reference this issue`}
        </Line>
      )
    case "closed": {
      const { state } = stateOf(false, item.reason)
      return <Line icon={STATE_ICON[state]} fill={STATE_BG[state]} who={item.actor} at={item.at} now={now}>{closedAs(item.reason)}</Line>
    }
    case "reopened":
      return <Line icon={CircleDotIcon} fill={STATE_BG.open} who={item.actor} at={item.at} now={now}>reopened this</Line>
    case "renamed":
      return (
        <Line icon={PencilIcon} who={item.actor} at={item.at} now={now}>
          changed the title <del dir="auto">{item.from}</del> <b dir="auto" className="font-semibold text-(--gh-fg)">{item.to}</b>
        </Line>
      )
    case "mentioned":
      return (
        <Line icon={LinkIcon} who={item.actor} at={item.at} now={now} below={<Linked to={item.source} repo={repo} />}>
          {item.source.url.includes("/pull/") ? "linked a pull request that mentions this issue" : "mentioned this in another issue"}
        </Line>
      )
  }
}

function Line({ icon: Icon, fill, who, at, now, below, children }: { icon: LucideIcon; /** A state's solid circle. */ fill?: string; who: PageActor; at: string; now: number; below?: React.ReactNode; children: React.ReactNode }): React.JSX.Element {
  return (
    <div className="flex min-w-0 gap-2 ps-1.5">
      <span className={cn("flex size-8 shrink-0 items-center justify-center rounded-full border-2 border-(--gh-bg)", fill ? cn(fill, "text-white") : "bg-(--gh-head) text-(--gh-muted)")}>
        <Icon aria-hidden className="size-4" />
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-1.5 pt-1.5">
        <p className="text-(--gh-muted) [overflow-wrap:anywhere]">
          <Face who={who} size={16} /> <b className="font-semibold text-(--gh-fg)">{who.login}</b> {children} <time dateTime={at}>{ago(at, now)}</time>
        </p>
        {below}
      </div>
    </div>
  )
}
