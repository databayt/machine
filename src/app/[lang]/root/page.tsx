import { Suspense } from "react"

import CatalogRoute from "@/components/catalog/route"
import { type Locale } from "@/components/local/config"

export const metadata = {
  title: "Root",
}

export default async function RootPage({ params }: { params: Promise<{ lang: string }> }) {
  const { lang } = await params
  return (
    <Suspense fallback={null}>
      <CatalogRoute lang={lang as Locale} />
    </Suspense>
  )
}
