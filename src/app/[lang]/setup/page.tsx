import { Suspense } from "react"

import InstallRoute from "@/components/readiness/route"
import SetupLoading from "@/components/readiness/loading"
import type { Locale } from "@/components/local/config"

export const metadata = { title: "Setup" }

export default async function InstallPage({ params }: { params: Promise<{ lang: string }> }) {
  const { lang } = await params
  return (
    <Suspense fallback={<SetupLoading />}>
      <InstallRoute lang={lang as Locale} />
    </Suspense>
  )
}
