import { Suspense } from "react"

import Notifications from "@/components/notifications/content"
import NotificationsLoading from "@/components/notifications/loading"
import type { Locale } from "@/components/local/config"

export const metadata = { title: "Notifications" }

export default async function Page({ params }: { params: Promise<{ lang: string }> }) {
  const { lang } = await params
  return (
    <Suspense fallback={<NotificationsLoading />}>
      <Notifications lang={lang as Locale} />
    </Suspense>
  )
}
