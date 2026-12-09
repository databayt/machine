import { Suspense } from "react"

import InstallRoute from "@/components/setup/route"
import SetupLoading from "@/components/setup/loading"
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
