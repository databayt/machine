import { Suspense } from "react"

import Sales from "@/components/sales/content"
import { type Locale } from "@/components/local/config"

export const metadata = {
  title: "Sales",
}

export default async function SalesPage({ params }: { params: Promise<{ lang: string }> }) {
  const { lang } = await params
  return (
    <Suspense fallback={null}>
      <Sales lang={lang as Locale} />
    </Suspense>
  )
}
