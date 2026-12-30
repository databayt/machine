import type { Locale } from "@/components/local/config"
import SpaceContent from "@/components/space/content"

export const metadata = { title: "Who Kun works for" }

interface PageProps {
  params: Promise<{ lang: string }>
}

export default async function SpacePage({ params }: PageProps) {
  const { lang } = await params
  return <SpaceContent lang={lang as Locale} />
}
