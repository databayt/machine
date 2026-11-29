import { Suspense } from "react"

import IssuesPage from "@/components/menu/issues-page"
import type { Locale } from "@/components/local/config"

export const metadata = { title: "Issues" }

export default async function Page({ params }: { params: Promise<{ lang: string }> }) {
  const { lang } = await params
  return (
    <Suspense fallback={null}>
      <IssuesPage lang={lang as Locale} />
    </Suspense>
  )
}
