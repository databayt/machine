import { Suspense } from "react"

import type { Locale } from "@/components/local/config"
import Notes from "@/components/notes/content"

export const metadata = { title: "Notes" }

export default async function Page({ params }: { params: Promise<{ lang: string }> }) {
  const { lang } = await params
  return (
    <Suspense fallback={null}>
      <Notes lang={lang as Locale} />
    </Suspense>
  )
}
