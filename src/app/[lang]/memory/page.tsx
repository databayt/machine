import { Suspense } from "react"

import type { Locale } from "@/components/local/config"
import Memory from "@/components/memory/content"
import MemoryLoading from "@/components/memory/loading"

export const metadata = { title: "Memory" }

export default async function Page({ params }: { params: Promise<{ lang: string }> }) {
  const { lang } = await params
  return (
    <Suspense fallback={<MemoryLoading />}>
      <Memory lang={lang as Locale} />
    </Suspense>
  )
}
