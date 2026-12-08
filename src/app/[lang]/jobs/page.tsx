import { Suspense } from "react"

import JobsContent from "@/components/jobs/content"
import JobsLoading from "@/components/jobs/loading"
import type { Locale } from "@/components/local/config"

export const metadata = { title: "Jobs" }

interface PageProps {
  params: Promise<{ lang: string }>
}

export default async function Page({ params }: PageProps) {
  const { lang } = await params
  return (
    <Suspense fallback={<JobsLoading />}>
      <JobsContent lang={lang as Locale} />
    </Suspense>
  )
}
