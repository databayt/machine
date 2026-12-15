"use client"

// docs/slots — what a card's dialog adds below its Settings: the switches of its step, the message as it stands there, and the line that
// starts a chat about it.
import { useRouter } from "next/navigation"

import type { Locale } from "@/components/local/config"

import { handOffHome } from "../chat/handoff"
import { loadSettings } from "../settings/actions"
import { useInMachine } from "../shell/content"
import type { FlowStep, Page, Text } from "./config"
import { Discuss } from "./discuss"
import { DISCUSS_REPO, discussPrompt, pagePrompt } from "./discuss-pure"
import type { StepSlots } from "./flow"
import { MessageView } from "./message-view"
import type { StepDetail } from "./stations/chat-detail"
import { LoopControls } from "./loop-controls"
import { Switches } from "./switches"

/** Discuss: a plan-only Kun chat about this step, in the machine repo, with the settings as they are stored now. */
function DiscussStep({ step, part, detail, lang }: { step: FlowStep; part: Text; detail: StepDetail; lang: Locale }) {
  const router = useRouter()
  const inApp = useInMachine()
  const start = async (text: string) => {
    const settings = await loadSettings().catch(() => null)
    if (!settings) return false
    const name = lang === "ar" ? step.text.ar : step.text.en
    handOffHome(router, lang, {
      prompt: discussPrompt(step, part, detail, settings, text),
      sentence: text || (lang === "ar" ? `ناقش: ${name}` : `Discuss: ${name}`),
      plan: { repo: DISCUSS_REPO },
    })
    return true
  }
  return <Discuss lang={lang} onSend={start} disabled={inApp !== true} />
}

/** Discuss a whole page (the Compute pages): the same plan-only chat, with the page as its context. */
export function DiscussPage({ page, lang }: { page: Page; lang: Locale }) {
  const router = useRouter()
  const inApp = useInMachine()
  const start = async (text: string) => {
    handOffHome(router, lang, {
      prompt: pagePrompt(page, text),
      sentence: text || (lang === "ar" ? `ناقش: ${page.title.ar}` : `Discuss: ${page.title.en}`),
      plan: { repo: DISCUSS_REPO },
    })
    return true
  }
  return (
    <div className="w-80 shrink-0">
      <Discuss lang={lang} onSend={start} disabled={inApp !== true} />
    </div>
  )
}

/** `slots` for `<Flow>`: asked only for the card whose dialog is up, so nothing is read before a dialog opens. */
export function chatSlots(lang: Locale): (step: FlowStep, part: Text, detail: StepDetail) => StepSlots {
  return (step, part, detail) => ({
    message: (
      <>
        <Switches card={step.text.en} lang={lang} />
        <LoopControls card={step.text.en} lang={lang} />
        <MessageView card={step.text.en} lang={lang} />
      </>
    ),
    discuss: <DiscussStep step={step} part={part} detail={detail} lang={lang} />,
  })
}
