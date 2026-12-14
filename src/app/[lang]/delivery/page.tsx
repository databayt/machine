import DeliveryContent from "@/components/delivery/content"
import type { Locale } from "@/components/local/config"

export const metadata = { title: "Delivery" }

interface PageProps {
  params: Promise<{ lang: string }>
}

export default async function Page({ params }: PageProps) {
  const { lang } = await params
  return <DeliveryContent lang={lang as Locale} />
}
