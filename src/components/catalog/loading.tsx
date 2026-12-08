// root — the outline of the folder tiles (the page's first screen). Also the route's fallback, so the page never opens blank.
import { Skeleton } from "@/components/ui/skeleton"

import { PageShell } from "../shell/page"
import { TileGrid } from "./tile"

/** Tiles of a folder: an icon and a name under it, in the same grid the real tiles use. */
export function TilesSkeleton({ count = 12, flush }: { count?: number; flush?: boolean }) {
  return (
    <TileGrid flush={flush}>
      {Array.from({ length: count }, (_, i) => (
        <li key={i} aria-hidden className="flex w-14 flex-col items-center gap-1.5 py-2 sm:w-16">
          <Skeleton className="size-14 rounded-lg sm:size-16" />
          <Skeleton className="h-3 w-12" />
        </li>
      ))}
    </TileGrid>
  )
}

export default function CatalogLoading() {
  return (
    <PageShell title="Root" aside={<Skeleton className="h-6 w-12" />}>
      <TilesSkeleton flush />
    </PageShell>
  )
}
