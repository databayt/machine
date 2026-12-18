// docs/stations/net-types — the shapes of the chat network: a layer is a column, a node is one thing a message can pass through.
import type { Text } from "../config.ts"
import type { ModelId } from "../models.ts"
import { T } from "./helpers.ts"

export interface NetNode {
  /** `<layer>:<name>`. */
  id: string
  label: Text
  /** One line: what it does. */
  does: Text
  /** "<path under src/components> <identifier>", as everywhere in the guide. */
  code: string
  /** The card of the Chat chart it belongs to, by its English text: its dialog borrows that card's why, failure and switches. */
  card: string
  /** The model that does it, when one does; its control opens in the dialog. */
  model?: ModelId
  /** Where it is changed, when that is not in the dialog. */
  where?: Text
}

export interface NetLayer {
  id: string
  label: Text
  nodes: NetNode[]
}

type Pair = [string, string]
export const node = (id: string, label: Pair, does: Pair, code: string, card: string, more: Pick<NetNode, "model" | "where"> = {}): NetNode => ({ id, label: T(...label), does: T(...does), code, card, ...more })
export const layer = (id: string, label: Pair, nodes: NetNode[]): NetLayer => ({ id, label: T(...label), nodes })
