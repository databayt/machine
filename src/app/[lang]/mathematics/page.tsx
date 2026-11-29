import PageView from "@/components/web/page"
import type { Locale } from "@/components/local/config"

export const metadata = { title: "Mathematics" }

// kun's docs are English-only routes; the Arabic text of the page is its `.ar` file.
export default async function Page({ params }: { params: Promise<{ lang: string }> }) {
  const { lang } = await params
  const url = `https://kun.databayt.org/en/docs/mathematics${lang === "ar" ? ".ar" : ""}`
  return <PageView lang={lang as Locale} id="mathematics" url={url} title={lang === "ar" ? "الرياضيات" : "Mathematics"} />
}
