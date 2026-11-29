import { Suspense } from "react"

import Support from "@/components/support/content"
import { type Locale } from "@/components/local/config"

export const metadata = {
  title: "Support",
}

export default async function SupportPage({ params }: { params: Promise<{ lang: string }> }) {
  const { lang } = await params
  return (
    <Suspense fallback={null}>
      <Support lang={lang as Locale} />
    </Suspense>
  )
}
