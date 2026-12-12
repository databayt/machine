"use client"

// `/memory/` moved into Settings (`/settings/?view=memory`); old links and bookmarks land here and move on.
import { useEffect } from "react"
import { useRouter, useSearchParams } from "next/navigation"

import type { Locale } from "@/components/local/config"

import MemoryLoading from "./loading"
import { memoryHref } from "./pure"

export default function MemoryRedirect({ lang }: { lang: Locale }): React.JSX.Element {
  const router = useRouter()
  const item = useSearchParams().get("item")
  useEffect(() => {
    router.replace(memoryHref(lang, item))
  }, [router, lang, item])
  return <MemoryLoading />
}
