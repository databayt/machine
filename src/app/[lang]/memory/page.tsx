import { Suspense } from "react"

import type { Locale } from "@/components/local/config"
import MemoryLoading from "@/components/memory/loading"
import MemoryRedirect from "@/components/memory/redirect"

export const metadata = { title: "Memory" }

// Static export: no server redirect, so the page hands over to Settings on the client.
export default async function Page({ params }: { params: Promise<{ lang: string }> }) {
  const { lang } = await params
  return (
    <Suspense fallback={<MemoryLoading />}>
      <MemoryRedirect lang={lang as Locale} />
    </Suspense>
  )
}
