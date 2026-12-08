import { Suspense } from "react"

import IssuesLoading from "@/components/issues/loading"
import IssuesPage from "@/components/menu/issues-page"
import type { Locale } from "@/components/local/config"

export const metadata = { title: "Issues" }

export default async function Page({ params }: { params: Promise<{ lang: string }> }) {
  const { lang } = await params
  return (
    <Suspense fallback={<IssuesLoading />}>
      <IssuesPage lang={lang as Locale} />
    </Suspense>
  )
}
