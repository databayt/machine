import PageView from "@/components/web/page"
import type { Locale } from "@/components/local/config"

export const metadata = { title: "Help" }

// kun's docs are English-only: both languages show the English docs.
export default async function Page({ params }: { params: Promise<{ lang: string }> }) {
  const { lang } = await params
  return <PageView lang={lang as Locale} id="help" url="https://kun.databayt.org/en/docs" title={lang === "ar" ? "المساعدة" : "Help"} />
}
