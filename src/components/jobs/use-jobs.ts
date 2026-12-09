"use client"

// jobs — the list loads once the app is known, then stays current: Rust recomputes it every minute while this window
// holds a lease and sends `jobs://live` only when it changed. After an action the page calls `reload`.
import { useInMachine } from "../shell/content"
import { useLive } from "@/lib/use-live"
import { jobsList, jobsWatch, type JobList } from "./actions"

const REFRESH_MS = 60_000

export function useJobs() {
  const inApp = useInMachine()
  const { value, loaded, now, reload } = useLive<JobList>({
    event: "jobs://live",
    load: jobsList,
    watch: jobsWatch,
    renewMs: REFRESH_MS,
    enabled: inApp === true,
  })
  return { inApp, list: value, failed: loaded && value === null, now, reload }
}
