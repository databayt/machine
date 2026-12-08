import { Suspense } from "react"

import Install from "@/components/install/content"
import InstallLoading from "@/components/install/loading"
import type { Locale } from "@/components/local/config"

export const metadata = { title: "Install" }

export default async function InstallPage({ params }: { params: Promise<{ lang: string }> }) {
  const { lang } = await params
  return (
    <Suspense fallback={<InstallLoading />}>
      <Install lang={lang as Locale} />
    </Suspense>
  )
}
