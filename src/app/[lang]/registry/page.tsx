import { Suspense } from "react"

import Machines from "@/components/registry/content"
import MachinesLoading from "@/components/registry/loading"
import { type Locale } from "@/components/local/config"

export const metadata = {
  title: "Registry",
}

export default async function RegistryPage({ params }: { params: Promise<{ lang: string }> }) {
  const { lang } = await params
  return (
    <Suspense fallback={<MachinesLoading />}>
      <Machines lang={lang as Locale} />
    </Suspense>
  )
}
