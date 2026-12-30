import { Skeleton } from "@/components/ui/skeleton"
import { PageShell } from "../shell/page"

/** The shape of the page: the three choices, then the form. */
export function SpaceSkeleton({ title }: { title: string }) {
  return (
    <PageShell title={title}>
      <Skeleton className="h-12 rounded-full" />
      <Skeleton className="h-80 rounded-2xl" />
    </PageShell>
  )
}
