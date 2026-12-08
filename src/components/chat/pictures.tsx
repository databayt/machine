"use client"

// chat — the pictures a turn carries (a `/image` result, a bus result): each read through `bus_picture` as a data URL, drawn rounded
// with a limited height and alt text, the file path in small left-to-right text below. A picture that cannot be read shows its path only.
import { useEffect, useState } from "react"

import { busPicture } from "../door/actions"
import { command as commandCopy, fill } from "./command-config"
import { baseName } from "./bus-result-pure"

function Picture({ path, isAr }: { path: string; isAr: boolean }) {
  const [src, setSrc] = useState<string | null | undefined>(undefined)
  useEffect(() => {
    let live = true
    void busPicture(path).then((u) => live && setSrc(u && u.startsWith("data:image/") ? u : null))
    return () => {
      live = false
    }
  }, [path])
  const alt = fill(isAr ? commandCopy.pictureAlt.ar : commandCopy.pictureAlt.en, { name: baseName(path) })
  return (
    <figure className="space-y-1.5">
      {/* eslint-disable-next-line @next/next/no-img-element -- a data: URL read from a local file */}
      {src && <img src={src} alt={alt} className="max-h-80 w-auto max-w-full rounded-2xl object-contain" />}
      <figcaption dir="ltr" className="truncate text-start text-xs text-muted-foreground" title={path}>
        {path}
      </figcaption>
    </figure>
  )
}

export function Pictures({ files, isAr }: { files: string[]; isAr: boolean }) {
  return (
    <div className="space-y-3">
      {files.map((f) => (
        <Picture key={f} path={f} isAr={isAr} />
      ))}
    </div>
  )
}
