import { Suspense } from "react"

import Messages from "@/components/messages/content"
import MailLoading from "@/components/messages/loading"
import type { Locale } from "@/components/local/config"

export const metadata = { title: "Messages" }

export default async function Page({ params }: { params: Promise<{ lang: string }> }) {
  const { lang } = await params
  return (
    <Suspense fallback={<MailLoading />}>
      <Messages lang={lang as Locale} />
    </Suspense>
  )
}
