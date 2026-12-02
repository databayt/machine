"use client"

import { useSearchParams } from "next/navigation"

import type { Locale } from "@/components/local/config"

import ClaudeDir from "./claude"
import Finder from "./finder"
import Folder from "./folder"
import Home from "./home"
import Item from "./item"
import Mcp from "./mcp"
import { useTree } from "./use-tree"
import { useRootView } from "./view"

const DIRS = ["skills", "agents", "rules", "hooks", "departments"]

/**
 * `/root/` is tiles by default (home folder, `?dir=.claude`); the Finder column view sits behind the
 * view toggle, and `?dir=repos` is always the Finder (clone/pull live there). The catalog's
 * own pages stay for their links: `?dir=<dir>` lists one kind, `?dir=<dir>&item=<id>` is its Get Info.
 * Read in the client (static export).
 */
export default function CatalogRoute({ lang }: { lang: Locale }) {
  const params = useSearchParams()
  const dir = params.get("dir") ?? ""
  const id = params.get("item")
  const state = useTree()
  const [view] = useRootView()

  if (dir === "mcp") return <Mcp lang={lang} name={id?.startsWith("mcp:") ? id.slice(4) : undefined} />
  if (id) return <Item lang={lang} id={id} state={state} />
  if (DIRS.includes(dir)) return <Folder lang={lang} dir={dir} state={state} />
  if (dir === "repos" || view === "columns") {
    return <Finder lang={lang} state={state} initialRoot={dir === ".claude" || dir === "repos" ? dir : undefined} />
  }
  return dir === ".claude" ? <ClaudeDir lang={lang} state={state} /> : <Home lang={lang} />
}
