import { Suspense } from "react"

import Install from "@/components/install/content"
import type { Locale } from "@/components/local/config"

export const metadata = { title: "Install" }

export default async function InstallPage({ params }: { params: Promise<{ lang: string }> }) {
  const { lang } = await params
  return (
    <Suspense fallback={null}>
      <Install lang={lang as Locale} />
    </Suspense>
  )
}
