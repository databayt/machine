import { Suspense } from "react"

import type { Locale } from "@/components/local/config"
import Repositories from "@/components/repositories/content"

export const metadata = { title: "Repos" }

export default async function Page({ params }: { params: Promise<{ lang: string }> }) {
  const { lang } = await params
  return (
    <Suspense fallback={null}>
      <Repositories lang={lang as Locale} />
    </Suspense>
  )
}
