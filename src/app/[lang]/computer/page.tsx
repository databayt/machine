import ComputerContent from "@/components/computer/content"
import type { Locale } from "@/components/local/config"

export const metadata = { title: "Computer" }

interface PageProps {
  params: Promise<{ lang: string }>
}

export default async function Page({ params }: PageProps) {
  const { lang } = await params
  return <ComputerContent lang={lang as Locale} />
}
