"use client"

import { useSearchParams } from "next/navigation"

import type { Locale } from "@/components/local/config"

import ChatContent from "./content"

/** The home route: the query (`s`/`session`, `title`, `prompt`, `task`) is read here, in the client, because the page is a static export. */
export default function ChatRoute({ lang }: { lang: Locale }) {
  const q = useSearchParams()
  const resume = q.get("s") ?? q.get("session") ?? undefined
  const prompt = q.get("prompt") ?? undefined
  const task = q.get("task") ?? undefined
  const title = q.get("title") ?? undefined
  const seat = q.get("seat") ?? undefined
  const thread = q.get("thread") ?? undefined
  // Keyed by the resumed session and the starter, so opening another from the menu starts that chat fresh.
  return <ChatContent key={`${resume ?? "new"}|${prompt ?? ""}|${thread ?? ""}`} lang={lang} session={resume} title={title} prompt={prompt} task={task} seat={seat} thread={thread} />
}
