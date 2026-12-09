import { Suspense } from "react"

import CatalogLoading from "@/components/root/loading"
import CatalogRoute from "@/components/root/route"
import { type Locale } from "@/components/local/config"

export const metadata = {
  title: "Root",
}

export default async function RootPage({ params }: { params: Promise<{ lang: string }> }) {
  const { lang } = await params
  return (
    <Suspense fallback={<CatalogLoading />}>
      <CatalogRoute lang={lang as Locale} />
    </Suspense>
  )
}
