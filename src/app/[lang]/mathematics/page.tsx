import { MathematicsView } from "@/components/points/content"
import type { Locale } from "@/components/local/config"

export const metadata = { title: "Mathematics" }

// kun's docs are English-only routes; the Arabic text of the page is its `.ar` file. `?view=points` shows the Points view instead
// (read in the client: a static export cannot read the query here).
export default async function Page({ params }: { params: Promise<{ lang: string }> }) {
  const { lang } = await params
  const url = `https://kun.databayt.org/en/docs/mathematics${lang === "ar" ? ".ar" : ""}`
  return <MathematicsView lang={lang as Locale} url={url} title={lang === "ar" ? "الرياضيات" : "Mathematics"} />
}
