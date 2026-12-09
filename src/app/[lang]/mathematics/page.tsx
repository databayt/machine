import WalletContent from "@/components/mathematics/content"
import type { Locale } from "@/components/local/config"

export const metadata = { title: "Wallet" }

// The Wallet: what you did, how it is scored, what you are owed, the ledger, fairness. Built in; no webview. The route keeps its
// old name so the sidebar and `?view=points` keep working.
export default async function Page({ params }: { params: Promise<{ lang: string }> }) {
  const { lang } = await params
  return <WalletContent lang={lang as Locale} />
}
