import HelpContent from "@/components/help/content"
import type { Locale } from "@/components/local/config"

export const metadata = { title: "Help" }

// The guide is built in (typed data in components/help/config.ts): no webview, no fetch.
export default async function Page({ params }: { params: Promise<{ lang: string }> }) {
  const { lang } = await params
  return <HelpContent lang={lang as Locale} />
}
