import { Suspense } from "react"

import Needs from "@/components/needs/content"
import NeedsLoading from "@/components/needs/loading"
import type { Locale } from "@/components/local/config"

export const metadata = { title: "Needs you" }

export default async function Page({ params }: { params: Promise<{ lang: string }> }) {
  const { lang } = await params
  return (
    <Suspense fallback={<NeedsLoading />}>
      <Needs lang={lang as Locale} />
    </Suspense>
  )
}
