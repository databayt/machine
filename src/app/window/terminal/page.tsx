import { Suspense } from "react"

import { TerminalWindow } from "@/components/terminal/window"

// The terminal's own window (src/components/terminal/window.rs opens it). Outside [lang]: that layout is the app's shell.
export default function TerminalWindowPage() {
  return (
    <Suspense fallback={null}>
      <TerminalWindow />
    </Suspense>
  )
}
