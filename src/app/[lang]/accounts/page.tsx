import { Suspense } from "react"

import AccountsContent from "@/components/accounts/content"
import AccountsLoading from "@/components/accounts/loading"
import type { Locale } from "@/components/local/config"

export const metadata = { title: "Accounts" }

interface PageProps {
  params: Promise<{ lang: string }>
}

export default async function Page({ params }: PageProps) {
  const { lang } = await params
  return (
    <Suspense fallback={<AccountsLoading />}>
      <AccountsContent lang={lang as Locale} />
    </Suspense>
  )
}
