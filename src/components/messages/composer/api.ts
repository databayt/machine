// composer — the mail commands this screen needs beyond what the page already imports: the per-account settings
// (display name, signature) and the rich send.
import * as actions from "../actions"
import type { Replace, SendOutcome } from "../types"

export interface MailSetting {
  address: string
  displayName: string
  signatureHtml: string
  signatureText: string
  useOnNew: boolean
  useOnReply: boolean
  connected: boolean
}

export type MailSettingPatch = Omit<MailSetting, "address" | "connected">

export async function loadMailSettings(): Promise<MailSetting[]> {
  try {
    return (await actions.mailSettingsGet()) ?? []
  } catch {
    return []
  }
}

export const hasMailSettings = (): boolean => true

export async function saveMailSettings(address: string, patch: MailSettingPatch): Promise<void> {
  await actions.mailSettingsSet(address, patch)
}

export interface SendArgs {
  address: string
  to: string[]
  cc: string[]
  bcc: string[]
  replyTo: string[]
  subject: string
  body: string
  html: string
  inReplyTo?: number
  inReplyFolder?: string
  attachments: string[]
  replace?: Replace
}

export function sendMail(args: SendArgs): Promise<SendOutcome> {
  const { replyTo, ...rest } = args
  // Rust takes one Reply-To address.
  return actions.mailSend({ ...rest, replyTo: replyTo[0] || undefined })
}
