"use client"

// tasks — one issue as GitHub's own page draws it on a screen as wide as the dialog (672 px: one column, the side
// list under the conversation). GitHub refuses to be framed, so this is the page redrawn from GitHub's data: its
// rendered Markdown (cleaned in Rust), its words, its colours. It stays left-to-right and English, as GitHub is.
// A link to another issue of the org opens here; any other goes to the browser.
import { useCallback, useEffect, useState } from "react"

import { Skeleton } from "@/components/ui/skeleton"

import { openExternal } from "../brainstorm/actions"
import { readIssue, replyIssue } from "./actions"
import { issueAt, stateOf, type IssueAt } from "./issue-page-pure"
import { Card, Face, Label, Linked, STATE_BG, STATE_ICON } from "./issue-parts"
import { Timeline } from "./issue-timeline"
import type { IssuePage as Page } from "./types"

import "./issue-page.css"

const said = (e: unknown) => String(e instanceof Error ? e.message : e)

export function IssuePage({ at, onOpen }: { at: IssueAt; /** A link to another issue of the org was pressed. */ onOpen: (to: IssueAt) => void }): React.JSX.Element {
  const { repo, number } = at
  const [page, setPage] = useState<Page | null>(null)
  const [error, setError] = useState<string | null>(null)
  const load = useCallback(() => readIssue(repo, number), [repo, number])
  useEffect(() => {
    let live = true
    load().then((p) => live && setPage(p)).catch((e: unknown) => live && setError(said(e)))
    return () => {
      live = false
    }
  }, [load])

  // Every link on the page, GitHub's own HTML included: a plain click must never take the app's window away.
  function follow(e: React.MouseEvent) {
    const link = (e.target as HTMLElement).closest("a")
    if (!link) return
    e.preventDefault()
    const to = issueAt(link.href)
    if (to && !e.metaKey && !e.ctrlKey) onOpen(to)
    else if (/^https?:\/\//.test(link.getAttribute("href") ?? "")) void openExternal(link.href)
  }

  if (error && !page) return <p className="gh p-4">{error}</p>
  if (!page) return <PageSkeleton />
  const now = Date.now()
  const { state, word } = stateOf(page.open, page.reason)
  const StateIcon = STATE_ICON[state]
  return (
    <div dir="ltr" lang="en" className="gh min-w-0 p-4 text-left" onClick={follow} onAuxClick={follow}>
      <p className="mb-3 text-(--gh-muted)">
        <a href="https://github.com/databayt" className="hover:underline">databayt</a> / <a href={`https://github.com/databayt/${page.repo}`} className="font-semibold text-(--gh-fg) hover:underline">{page.repo}</a>
      </p>
      <h1 className="text-[26px] leading-[1.25] font-normal [overflow-wrap:anywhere]">
        <bdi>{page.title}</bdi> <span className="text-(--gh-muted)">#{page.number}</span>
      </h1>
      <p className={`mt-3 inline-flex h-8 items-center gap-1 rounded-full px-3 font-semibold text-white ${STATE_BG[state]}`}>
        <StateIcon aria-hidden className="size-4" /> {word}
      </p>
      <dl className="mt-6 mb-4 grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-5 gap-y-2 text-xs">
        {page.assignees.length > 0 && (
          <>
            <dt className="text-(--gh-muted)">Assignees</dt>
            <dd className="flex gap-1">{page.assignees.map((p) => <span key={p.login} title={p.login}><Face who={p} /></span>)}</dd>
          </>
        )}
        {page.labels.length > 0 && (
          <>
            <dt className="text-(--gh-muted)">Labels</dt>
            <dd className="flex flex-wrap gap-1">{page.labels.map((l) => <Label key={l.name} label={l} />)}</dd>
          </>
        )}
      </dl>

      <Card who={page.author} verb="opened" at={page.at} now={now} association={page.association} html={page.html} />
      {page.children.length > 0 && (
        <section className="mt-4 rounded-md border border-(--gh-line)">
          <h2 className="border-b border-(--gh-line) px-4 py-2 font-semibold">
            Sub-issues <span className="font-normal text-(--gh-muted)">{page.children.filter((c) => c.state !== "OPEN").length} of {page.children.length}</span>
          </h2>
          <div className="flex flex-col gap-2 p-4">{page.children.map((c) => <Linked key={c.url} to={c} repo={page.repo} />)}</div>
        </section>
      )}
      {page.earlier > 0 && (
        <a href={page.url} className="mt-4 block rounded-md border border-(--gh-line) py-2 text-center text-(--gh-link)">{page.earlier} earlier items on GitHub</a>
      )}
      <Timeline items={page.items} repo={page.repo} author={page.author.login} now={now} />
      <CommentBox at={at} onSent={async () => setPage(await load())} />
      <Metadata page={page} />
    </div>
  )
}

/** "Add a comment": posts in the person's name, then reads the page again. */
function CommentBox({ at, onSent }: { at: IssueAt; onSent: () => Promise<void> }): React.JSX.Element {
  const [text, setText] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  async function send() {
    setBusy(true)
    setError(null)
    try {
      await replyIssue(at.repo, at.number, text.trim())
      // Posted: an error after this is only the reading, and must not invite a second send.
      setText("")
      await onSent()
    } catch (e) {
      setError(said(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <section className="border-t-2 border-(--gh-line) pt-4">
      <h2 className="mb-2 font-semibold">Add a comment</h2>
      <textarea
        dir="auto"
        value={text}
        onChange={(e) => setText(e.target.value)}
        aria-label="Add a comment"
        placeholder="Use Markdown to format your comment"
        className="block min-h-28 w-full resize-y rounded-md border border-(--gh-line) bg-(--gh-bg) p-3 outline-none placeholder:text-(--gh-muted) focus:border-(--gh-link) focus:ring-1 focus:ring-(--gh-link)"
      />
      {error && <p role="alert" className="mt-2 text-(--gh-key)">{error}</p>}
      <div className="mt-2 flex justify-end">
        <button type="button" disabled={busy || !text.trim()} onClick={() => void send()} className="h-8 rounded-md bg-(--gh-open) px-3 font-medium text-white outline-none focus-visible:ring-2 focus-visible:ring-(--gh-link) disabled:opacity-60">
          Comment
        </button>
      </div>
    </section>
  )
}

/** What GitHub keeps in the side column on a wide screen; on a narrow one it closes the page. */
function Metadata({ page }: { page: Page }): React.JSX.Element {
  const person = (p: Page["author"]) => <span key={p.login} className="flex items-center gap-2 font-semibold"><Face who={p} /> {p.login}</span>
  const rows: [string, string, React.ReactNode][] = [
    ["Assignees", "No one assigned", page.assignees.length > 0 && page.assignees.map(person)],
    ["Labels", "No labels", page.labels.length > 0 && <span className="flex flex-wrap gap-1">{page.labels.map((l) => <Label key={l.name} label={l} />)}</span>],
    ["Type", "No type", page.category],
    ["Milestone", "No milestone", page.milestone],
    ["Relationships", "None yet", page.parent && <Linked to={page.parent} repo={page.repo} />],
    ["Development", "No branches or pull requests", page.pulls.length > 0 && page.pulls.map((p) => <Linked key={p.url} to={p} repo={page.repo} />)],
    ["Participants", "", <span key="p" className="flex flex-wrap gap-1">{page.participants.map((p) => <span key={p.login} title={p.login}><Face who={p} size={24} /></span>)}</span>],
  ]
  return (
    <section className="mt-6 px-2 text-xs">
      <h2 className="mb-2 text-base font-semibold">Metadata</h2>
      {rows.map(([name, none, value]) => (
        <div key={name} className="flex flex-col gap-2 border-b border-(--gh-soft) py-3 last:border-b-0">
          <h3 className="font-semibold text-(--gh-muted)">{name}</h3>
          {value || <p className="text-(--gh-muted)">{none}</p>}
        </div>
      ))}
    </section>
  )
}

function PageSkeleton(): React.JSX.Element {
  return (
    <div aria-busy="true" className="flex flex-col gap-4 p-4">
      <Skeleton className="h-5 w-32" />
      <Skeleton className="h-8 w-4/5" />
      <Skeleton className="h-8 w-24 rounded-full" />
      <Skeleton className="mt-4 h-64 w-full" />
      <Skeleton className="h-32 w-full" />
    </div>
  )
}
