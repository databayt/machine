import { Suspense } from "react"

import type { Locale } from "@/components/local/config"
import Meeting from "@/components/meeting/content"

export const metadata = { title: "Meeting" }

export default async function Page({ params }: { params: Promise<{ lang: string }> }) {
  const { lang } = await params
  return (
    <Suspense fallback={null}>
      <Meeting lang={lang as Locale} />
    </Suspense>
  )
}
