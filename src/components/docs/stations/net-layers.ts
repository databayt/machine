// docs/stations/net-layers — the chat network's layers in order, and the look-ups over them. The nodes are in net-layers-in.ts (from
// the door to the first reader) and net-layers-out.ts (from the lane to the ending).
import { LAYERS_IN } from "./net-layers-in.ts"
import { LAYERS_OUT } from "./net-layers-out.ts"
import type { NetLayer, NetNode } from "./net-types.ts"

export const NET: NetLayer[] = [...LAYERS_IN, ...LAYERS_OUT]
export const NODES: ReadonlyMap<string, NetNode> = new Map(NET.flatMap((l) => l.nodes.map((n) => [n.id, n])))
