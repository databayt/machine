import { Redirect } from "@/components/settings/redirect"

export const metadata = { title: "General" }

interface PageProps {
  params: Promise<{ lang: string }>
}

/** Folded into Settings: this address still works and lands on its new home. */
export default async function Page({ params }: PageProps) {
  const { lang } = await params
  return <Redirect to={`/${lang}/settings/?view=general`} />
}
