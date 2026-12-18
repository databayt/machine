import ReadAloudContent from "@/components/voice/read-aloud"
import type { Locale } from "@/components/local/config"

export const metadata = { title: "Read aloud" }

interface PageProps {
  params: Promise<{ lang: string }>
}

export default async function Page({ params }: PageProps) {
  const { lang } = await params
  return <ReadAloudContent lang={lang as Locale} />
}
