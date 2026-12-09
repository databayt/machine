// plugins — the shape of a catalog entry: a claude.ai connector, a Claude Code plugin or a local MCP server.
import type { Copy } from "../chat/config.ts"

/**
 * - `connector`: a claude.ai connector (Claude desktop → Settings → Connectors), reaching Code too.
 * - `plugin`: a Claude Code plugin from a marketplace (skills + MCP bundled).
 * - `local`: an MCP server kun registers on the machine (`.claude/mcp.json` → `claude mcp add`).
 */
export type Kind = "connector" | "plugin" | "local"

export interface Connector {
  id: string
  name: string
  kind: Kind
  /** Department names it serves; `"*"` is everyone. */
  departments: string[]
  /** `/logos/<file>`; brand marks from Simple Icons or the vendor's own icon. Absent: a lettered tile. */
  logo?: string
  blurb: Copy
  /** Names this entry goes by in `claude mcp list`; any match counts as installed. */
  mcp?: string[]
  /** Words in a prompt that route to it. */
  keywords: string[]
  /** Where to read more or add it. */
  url: string
  /** Listed on claude.com/marketplace as Anthropic verified. */
  verified?: boolean
  /** The team uses it every week; shown first, under "Top". */
  top?: boolean
  /** Listed, not installed, needs a decision. Never installable and never shown as installed; the card shows `price` instead. */
  staged?: { price: Copy }
  /** The tool id `video-tools.mjs setup <id>` takes, when it differs from `id` (paid tools only). */
  setup?: string
  /** How to connect it, in the app's words; shown on the detail page under "How to connect". (`setup` above is a tool id, hence the name.) */
  howTo?: Copy
}
