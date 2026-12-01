"use client"

import { useSearchParams } from "next/navigation"

import type { Locale } from "@/components/local/config"

import Finder from "./finder"
import Folder from "./folder"
import Item from "./item"
import Mcp from "./mcp"
import { useTree } from "./use-tree"

const DIRS = ["skills", "agents", "rules", "hooks", "departments"]

/**
 * `/root/` is the Finder column view (`?dir=.claude` or `?dir=repos` opens that root). The catalog's
 * own pages stay for their links: `?dir=<dir>` lists one kind, `?dir=<dir>&item=<id>` is its Get Info.
 * Read in the client (static export).
 */
export default function CatalogRoute({ lang }: { lang: Locale }) {
  const params = useSearchParams()
  const dir = params.get("dir") ?? ""
  const id = params.get("item")
  const state = useTree()

  if (dir === "mcp") return <Mcp lang={lang} name={id?.startsWith("mcp:") ? id.slice(4) : undefined} />
  if (id) return <Item lang={lang} id={id} state={state} />
  if (DIRS.includes(dir)) return <Folder lang={lang} dir={dir} state={state} />
  return <Finder lang={lang} state={state} initialRoot={dir === ".claude" || dir === "repos" ? dir : undefined} />
}
