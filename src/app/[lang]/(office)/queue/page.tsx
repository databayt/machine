import { Suspense } from "react"

import type { Locale } from "@/components/local/config"
import Queue from "@/components/queue/content"
import QueueLoading from "@/components/queue/loading"

export const metadata = { title: "Queue" }

export default async function Page({ params }: { params: Promise<{ lang: string }> }) {
  const { lang } = await params
  return (
    <Suspense fallback={<QueueLoading />}>
      <Queue lang={lang as Locale} />
    </Suspense>
  )
}
