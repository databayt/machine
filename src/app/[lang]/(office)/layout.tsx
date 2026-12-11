import type { Locale } from "@/components/local/config"
import { OfficeShell } from "@/components/office/shell"

// The office (mail, notes, calendar, contacts, meetings) is one app: this layout keeps the mailbox
// column mounted while column two and the content change underneath it.
export default async function OfficeLayout({ children, params }: { children: React.ReactNode; params: Promise<{ lang: string }> }) {
  const { lang } = await params
  return <OfficeShell lang={lang as Locale}>{children}</OfficeShell>
}
