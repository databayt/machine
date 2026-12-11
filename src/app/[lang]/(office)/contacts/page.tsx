import { Suspense } from "react"

import type { Locale } from "@/components/local/config"
import Contacts from "@/components/contacts/content"
import ContactsLoading from "@/components/contacts/loading"

export const metadata = { title: "Contacts" }

export default async function Page({ params }: { params: Promise<{ lang: string }> }) {
  const { lang } = await params
  return (
    <Suspense fallback={<ContactsLoading />}>
      <Contacts lang={lang as Locale} />
    </Suspense>
  )
}
