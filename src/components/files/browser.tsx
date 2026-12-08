"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import Link from "next/link"
import { ChevronRightIcon, FileTextIcon } from "lucide-react"

import { cn } from "@/lib/utils"
import type { Locale } from "@/components/local/config"
import { DocIcon, FolderIcon } from "../catalog/icons"
import type { Glyph } from "../catalog/icons"
import { useInMachine } from "../shell/content"

import { join, list, reveal, roots as loadRoots, type FileEntry, type Root } from "./actions"
import { copy, tr } from "./config"
import { Preview } from "./preview"

/** One step of the path the person has opened. */
export interface Pick {
  path: string
  name: string
  isDir: boolean
  size: number
  /** A repo the org lists that is not cloned: no folder yet. */
  ghost: boolean
  /** The root this pick sits under (`.claude` or `repos`), its depth below it (0 = the root) and its path from it. */
  rootName: string
  depth: number
  rel: string
}

export interface BrowserActions {
  /** Forget a folder's listing so it is read again (after a pull, an install). */
  reload: (dir?: string) => void
}

const glyphOf = (name: string): Glyph => {
  if (/\.(md|mdx|markdown)$/i.test(name)) return "md"
  if (/\.(sh|bash|zsh)$/i.test(name)) return "sh"
  if (/\.json[c5]?$/i.test(name)) return "json"
  if (/^\.env/i.test(name)) return "env"
  return "none"
}

/**
 * The Root tab: macOS Finder's column view over `~/.claude` and the repos folder. A folder opens a
 * column beside it (to the left in Arabic, as the page is laid out start to end), a file opens the
 * preview. Selection is the only highlight; rows have no hover state.
 */
export function Browser({
  lang,
  initialRoot,
  ghosts,
  actions,
}: {
  lang: Locale
  /** `.claude` or `repos`: opened on arrival; none shows just the two roots. */
  initialRoot?: string
  /** Names to list dimmed under a root that are not on disk (not-cloned repos). */
  ghosts?: Record<string, string[]>
  /** Context actions for the open folder or file (shown at the top of its column, or in the preview). */
  actions?: (pick: Pick, api: BrowserActions) => React.ReactNode
}) {
  const isAr = lang === "ar"
  const t = tr(isAr)
  const inApp = useInMachine()
  const [rootList, setRootList] = useState<Root[] | null>(null)
  const [sel, setSel] = useState<Pick[]>([])
  const [dirs, setDirs] = useState<Record<string, FileEntry[] | { error: string }>>({})
  const track = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (inApp) void loadRoots().then(setRootList).catch(() => setRootList([]))
  }, [inApp])

  const rootPick = useCallback(
    (r: Root): Pick => ({ path: r.path, name: r.name, isDir: true, size: 0, ghost: false, rootName: r.name, depth: 0, rel: "" }),
    [],
  )

  // Arriving with `?dir=.claude|repos` (or leaving it) sets the first selection.
  useEffect(() => {
    if (!rootList) return
    const r = rootList.find((x) => x.name === initialRoot)
    setSel(r ? [rootPick(r)] : [])
  }, [rootList, initialRoot, rootPick])

  // Read the folder at the end of the trail when it is not known yet.
  const last = sel[sel.length - 1]
  useEffect(() => {
    if (!last || !last.isDir || last.ghost || dirs[last.path]) return
    let alive = true
    list(last.path)
      .then((rows) => alive && setDirs((d) => ({ ...d, [last.path]: rows })))
      .catch((e) => alive && setDirs((d) => ({ ...d, [last.path]: { error: String(e) } })))
    return () => {
      alive = false
    }
  }, [last, dirs])

  // Keep the newest column in view, whichever side the page grows toward.
  useEffect(() => {
    track.current?.lastElementChild?.scrollIntoView({ inline: "nearest", block: "nearest" })
  }, [sel.length])

  const api: BrowserActions = {
    reload: (dir) =>
      setDirs((d) => {
        if (!dir) return {}
        const { [dir]: _gone, ...rest } = d
        return rest
      }),
  }

  if (inApp === false)
    return (
      <Link
        href={`/${lang}/`}
        className="bg-foreground text-background hover:bg-foreground/90 inline-flex h-9 w-fit items-center rounded-full px-4 text-sm font-medium transition-colors"
      >
        {t(copy.getMachine)}
      </Link>
    )
  if (!rootList) return <p className="text-muted-foreground text-sm">{t(copy.loading)}</p>

  const lastActions = last && !last.isDir ? actions?.(last, api) : null
  const pickAt = (col: number, p: Pick) => setSel((s) => [...s.slice(0, col), p])

  const rootRows: FileEntry[] = rootList.map((r) => ({ name: r.name, kind: "dir", size: 0, modified: 0, blocked: false }))
  const columns: React.ReactNode[] = [
    <Column
      key="roots"
      flush
      entries={rootRows}
      selected={sel[0]?.name}
      active={sel.length <= 1}
      isAr={isAr}
      onPick={(e) => {
        const r = rootList.find((x) => x.name === e.name)
        if (r) pickAt(0, rootPick(r))
      }}
    />,
  ]

  sel.forEach((p, i) => {
    if (!p.isDir) return
    const state = dirs[p.path]
    const rows = Array.isArray(state) ? state : null
    const ghostNames = p.depth === 0 ? (ghosts?.[p.rootName] ?? []).filter((n) => !rows?.some((r) => r.name === n)) : []
    columns.push(
      <Column
        key={p.path}
        header={actions?.(p, api)}
        entries={rows ?? []}
        ghosts={ghostNames}
        loading={!p.ghost && !state}
        error={state && !Array.isArray(state) ? state.error : undefined}
        selected={sel[i + 1]?.name}
        active={i + 1 >= sel.length - 1}
        isAr={isAr}
        onPick={(e, ghost) =>
          pickAt(i + 1, {
            path: join(p.path, e.name),
            name: e.name,
            isDir: e.kind === "dir",
            size: e.size,
            ghost: !!ghost,
            rootName: p.rootName,
            depth: p.depth + 1,
            rel: p.rel ? `${p.rel}/${e.name}` : e.name,
          })
        }
      />,
    )
  })

  if (last && !last.isDir) {
    columns.push(
      <div key="preview" className="border-foreground/10 min-w-0 flex-1 basis-[26rem] overflow-y-auto border-s">
        {lastActions && <div className="flex flex-col gap-2 px-4 pt-4">{lastActions}</div>}
        <Preview path={last.path} name={last.name} size={last.size} isAr={isAr} />
      </div>,
    )
  }

  return (
    <div
      ref={track}
      className="flex h-[min(70dvh,44rem)] min-h-80 w-full min-w-0 overflow-x-auto overflow-y-hidden"
    >
      {columns}
    </div>
  )
}

/** A row of a column: a file entry, optionally with a translated label shown in its place (the Docs pages). */
export type ColumnEntry = FileEntry & { label?: string }

export function Column({
  className,
  flush,
  entries,
  ghosts = [],
  header,
  loading,
  error,
  selected,
  active,
  isAr,
  onPick,
}: {
  /** Overrides the column's width (w-60). */
  className?: string
  /** The first column: no start padding, so its icons line up under Back (the selection starts at the icon). */
  flush?: boolean
  entries: ColumnEntry[]
  ghosts?: string[]
  header?: React.ReactNode
  loading?: boolean
  error?: string
  selected?: string
  /** The column the selection currently ends in or just left of: its highlight is the strong one. */
  active: boolean
  isAr: boolean
  onPick: (e: ColumnEntry, ghost?: boolean) => void
}) {
  const t = tr(isAr)
  return (
    <div className={cn("border-foreground/10 flex w-60 shrink-0 flex-col overflow-y-auto border-e last:border-e-0", className)}>
      {header && <div className="border-foreground/10 flex flex-col gap-2 border-b p-3">{header}</div>}
      <ul data-flush={flush || undefined} className={cn("group/col flex flex-col gap-px p-1.5", flush && "ps-0")}>
        {entries.map((e) => (
          <Row key={e.name} entry={e} selected={selected === e.name} active={active} onPick={() => onPick(e)} blockedTitle={t(copy.blocked)} />
        ))}
        {ghosts.map((n) => (
          <Row
            key={`ghost:${n}`}
            entry={{ name: n, kind: "dir", size: 0, modified: 0, blocked: false }}
            ghost
            selected={selected === n}
            active={active}
            onPick={() => onPick({ name: n, kind: "dir", size: 0, modified: 0, blocked: false }, true)}
            blockedTitle=""
          />
        ))}
      </ul>
      {loading && <p className="text-muted-foreground px-3 py-2 text-xs">{t(copy.loading)}</p>}
      {error && <p className="text-destructive px-3 py-2 text-xs">{error}</p>}
      {!loading && !error && entries.length === 0 && ghosts.length === 0 && (
        <p className="text-muted-foreground px-3 py-2 text-xs">{t(copy.empty)}</p>
      )}
    </div>
  )
}

function Row({
  entry,
  selected,
  active,
  ghost,
  onPick,
  blockedTitle,
}: {
  entry: ColumnEntry
  selected: boolean
  active: boolean
  ghost?: boolean
  onPick: () => void
  blockedTitle: string
}) {
  const dir = entry.kind === "dir"
  return (
    <li>
      <button
        type="button"
        disabled={entry.blocked}
        title={entry.blocked ? blockedTitle : entry.label}
        aria-current={selected ? "true" : undefined}
        onClick={onPick}
        className={cn(
          "flex w-full items-center gap-2 rounded-md px-2 py-1 text-start text-sm outline-none focus-visible:ring-2 focus-visible:ring-foreground/30",
          // Flush column: the icon sits on the column edge; -ms-px takes back the folder art's own sub-pixel inset.
          "group-data-flush/col:-ms-px group-data-flush/col:ps-0",
          selected && (active ? "bg-foreground/15" : "bg-foreground/[0.07]"),
          (ghost || entry.blocked) && "opacity-50",
        )}
      >
        {dir ? (
          <FolderIcon className="size-5 sm:size-5" />
        ) : entry.label ? (
          // A Docs page: a line icon in the text's own grey. The white document art disappears on the light page at this size.
          <FileTextIcon className="mx-0.5 size-4 shrink-0" strokeWidth={1.75} aria-hidden />
        ) : (
          <DocIcon glyph={glyphOf(entry.name)} className="size-5 sm:size-5" />
        )}
        {/* A label is a title in the reader's language; a file name stays left to right. */}
        <span dir={entry.label ? undefined : "ltr"} className="min-w-0 flex-1 truncate text-start">
          {entry.label ?? entry.name}
        </span>
        {dir && <ChevronRightIcon className="text-muted-foreground size-3.5 shrink-0 rtl:rotate-180" aria-hidden />}
      </button>
    </li>
  )
}
