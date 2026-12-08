import { Suspense } from "react"

import Calendar from "@/components/calendar/content"
import CalendarLoading from "@/components/calendar/loading"
import type { Locale } from "@/components/local/config"

export const metadata = { title: "Calendar" }

export default async function Page({ params }: { params: Promise<{ lang: string }> }) {
  const { lang } = await params
  return (
    <Suspense fallback={<CalendarLoading />}>
      <Calendar lang={lang as Locale} />
    </Suspense>
  )
}
