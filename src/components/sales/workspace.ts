// sales — which CRM workspaces the board can switch between. kun serves each one (its own Twenty key lives on the Worker, never here);
// this only decides which one is on screen: the gear's repo until a person picks another, and the pick drops when the gear moves.
export const WORKSPACES = ["hogwarts", "mkan"] as const
export type Workspace = (typeof WORKSPACES)[number]

/** The workspaces the selector offers: the two CRM products, plus the gear's own repo when it is another board (kun). */
export function workspaceChoices(gearRepo: string): string[] {
  return (WORKSPACES as readonly string[]).includes(gearRepo) ? [...WORKSPACES] : [...WORKSPACES, gearRepo]
}

/** The workspace on screen: a pick that is still on offer, else the gear's repo. */
export function activeWorkspace(gearRepo: string, picked: string | null): string {
  return picked !== null && workspaceChoices(gearRepo).includes(picked) ? picked : gearRepo
}
