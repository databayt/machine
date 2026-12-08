import { Suspense } from "react"

import SettingsLoading from "@/components/settings/loading"
import SettingsRoute from "@/components/settings/route"
import type { Locale } from "@/components/local/config"

export const metadata = { title: "Settings" }

interface PageProps {
  params: Promise<{ lang: string }>
}

export default async function SettingsPage({ params }: PageProps) {
  const { lang } = await params
  return (
    <Suspense fallback={<SettingsLoading />}>
      <SettingsRoute lang={lang as Locale} />
    </Suspense>
  )
}
