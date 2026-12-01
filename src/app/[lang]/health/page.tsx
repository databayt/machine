import { Suspense } from "react"

import HealthRoute from "@/components/settings/health"
import type { Locale } from "@/components/local/config"

export const metadata = { title: "Health" }

interface PageProps {
  params: Promise<{ lang: string }>
}

export default async function Page({ params }: PageProps) {
  const { lang } = await params
  return (
    <Suspense fallback={null}>
      <HealthRoute lang={lang as Locale} />
    </Suspense>
  )
}
