"use client"

import { useEffect } from "react"
import { useRouter } from "next/navigation"

/** An old address that now lives elsewhere (static export: the move happens in the client). */
export function Redirect({ to }: { to: string }) {
  const router = useRouter()
  useEffect(() => {
    router.replace(to)
  }, [router, to])
  return null
}
