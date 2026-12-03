import { Suspense } from "react"

import type { Locale } from "@/components/local/config"
import Memory from "@/components/memory/content"

export const metadata = { title: "Brain" }

export default async function Page({ params }: { params: Promise<{ lang: string }> }) {
  const { lang } = await params
  return (
    <Suspense fallback={null}>
      <Memory lang={lang as Locale} />
    </Suspense>
  )
}
