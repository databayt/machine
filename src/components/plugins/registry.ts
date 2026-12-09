// plugins — the curated list of connectors, plugins and local MCP servers the databayt team
// works with, in the claude.com marketplace's shape (logo, name, badge, one line). No React here,
// so node can test it. The kun doc `content/docs/connectors.mdx` mirrors this list.
import type { Copy } from "../chat/config.ts"

import { CREATIVE } from "./catalog-creative.ts"
import { DEVELOPER } from "./catalog-developer.ts"
import { PRODUCTIVITY } from "./catalog-productivity.ts"
import { SALES } from "./catalog-sales.ts"
import { HOW_TO } from "./how-to.ts"
import type { Connector, Kind } from "./types.ts"

export type { Connector, Kind } from "./types.ts"

/** The eight departments, for the pills when the machine has no profile (the website, a browser). */
export const DEPARTMENTS: { name: string; title: Copy }[] = [
  { name: "tech", title: { en: "Tech", ar: "تقنية" } },
  { name: "business", title: { en: "Business", ar: "أعمال" } },
  { name: "sales", title: { en: "Sales", ar: "مبيعات" } },
  { name: "marketing", title: { en: "Marketing", ar: "تسويق" } },
  { name: "video", title: { en: "Video", ar: "فيديو" } },
  { name: "image", title: { en: "Image", ar: "صور" } },
  { name: "support", title: { en: "Support", ar: "دعم" } },
  { name: "rnd", title: { en: "R&D", ar: "بحث وتطوير" } },
]

/** Whether an entry serves a department: `"*"`, or a list that names it. */
export const servesDept = (departments: string[], dept: string): boolean =>
  departments.length === 0 || departments.includes("*") || departments.includes(dept)

export const KINDS: { id: Kind; label: Copy }[] = [
  { id: "connector", label: { en: "Plugin", ar: "إضافة" } },
  { id: "plugin", label: { en: "Plugin", ar: "إضافة" } },
  { id: "local", label: { en: "Local MCP", ar: "MCP محلي" } },
]

const RAW_CONNECTORS: Connector[] = [...CREATIVE, ...DEVELOPER, ...PRODUCTIVITY, ...SALES]

export const CONNECTORS: Connector[] = RAW_CONNECTORS.map((c) => ({ ...c, howTo: HOW_TO[c.id] }))

/** Installed when any of its MCP names is in the list `claude mcp list` returned. */
export function isInstalled(c: Connector, names: string[]): boolean {
  if (c.staged || !c.mcp) return false
  const have = new Set(names.map((n) => n.toLowerCase()))
  return c.mcp.some((n) => have.has(n.toLowerCase()))
}
