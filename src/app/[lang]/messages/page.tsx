import { Suspense } from "react"

import Messages from "@/components/mail/content"
import type { Locale } from "@/components/local/config"

export const metadata = { title: "Messages" }

export default async function Page({ params }: { params: Promise<{ lang: string }> }) {
  const { lang } = await params
  return (
    <Suspense fallback={null}>
      <Messages lang={lang as Locale} />
    </Suspense>
  )
}
