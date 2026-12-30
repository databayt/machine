"use client"

// `/meeting/` — Google Meet's two faces inside the office: no `?uid` is the home (new meeting, join, today),
// with `?uid=<event uid>&t=<title>` it is the room. The page beside the mailbox column, no list column.
import { useSearchParams } from "next/navigation"

import type { Locale } from "@/components/local/config"

import { useOffice } from "../office/state"
import { OpenInMachine } from "../shell/content"
import MeetingLoading from "./loading"
import { MeetingLanding } from "./landing"
import { MeetingRoom } from "./room"

export default function Meeting({ lang }: { lang: Locale }): React.JSX.Element {
  const { inApp } = useOffice()
  const params = useSearchParams()
  const uid = params.get("uid") ?? ""

  if (inApp === null) return <MeetingLoading />
  if (!inApp)
    return (
      <div className="flex min-w-0 flex-1 items-center justify-center p-6">
        <OpenInMachine lang={lang} />
      </div>
    )
  return uid ? <MeetingRoom key={uid} lang={lang} uid={uid} title={params.get("t") ?? ""} fresh={params.get("new") === "1"} /> : <MeetingLanding lang={lang} />
}
