// docs/slots — what a card's dialog adds below its Settings: the switches of its step and the message as it stands there. The discuss slot
// stays empty until the chat's handoff is wired.
import type { Locale } from "@/components/local/config"

import type { FlowStep } from "./config"
import type { StepSlots } from "./flow"
import { MessageView } from "./message-view"
import { Switches } from "./switches"

/** `slots` for `<Flow>`: asked only for the card whose dialog is up, so nothing is read before a dialog opens. */
export function chatSlots(lang: Locale): (step: FlowStep, key: string) => StepSlots {
  return (step) => ({
    message: (
      <>
        <Switches card={step.text.en} lang={lang} />
        <MessageView card={step.text.en} lang={lang} />
      </>
    ),
  })
}
