"use client"

import { Suspense, use } from "react"

import type { Locale } from "@/components/local/config"
import Brainstorm from "@/components/brainstorm/content"
import { WebLoading } from "@/components/brainstorm/loading"

export default function BrainstormPage({ params }: { params: Promise<{ lang: string }> }) {
  const { lang } = use(params)
  return (
    <Suspense fallback={<WebLoading full />}>
      <Brainstorm lang={lang as Locale} />
    </Suspense>
  )
}
