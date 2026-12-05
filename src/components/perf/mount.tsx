"use client"

import * as React from "react"

import { install } from "./probe"

// Mounted once in the shell; installs the invoke timer when it is switched on (probe.ts).
export function PerfProbe() {
  React.useEffect(() => install(), [])
  return null
}
