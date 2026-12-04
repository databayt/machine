import DocsContent from "@/components/docs/content"
import type { Locale } from "@/components/local/config"

export const metadata = { title: "Docs" }

// The guide is built in (typed data in components/docs/config.ts): no webview, no fetch.
export default async function Page({ params }: { params: Promise<{ lang: string }> }) {
  const { lang } = await params
  return <DocsContent lang={lang as Locale} />
}
