import { Suspense } from "react"

import Notifications from "@/components/notifications/content"
import type { Locale } from "@/components/local/config"

export const metadata = { title: "Notifications" }

export default async function Page({ params }: { params: Promise<{ lang: string }> }) {
  const { lang } = await params
  return (
    <Suspense fallback={null}>
      <Notifications lang={lang as Locale} />
    </Suspense>
  )
}
