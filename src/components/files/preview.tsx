"use client"

import { useEffect, useState } from "react"

import { Button } from "@/components/ui/button"

import { read, reveal, type FileData } from "./actions"
import { copy, formatSize, tr } from "./config"
import { Markdown } from "./markdown"

const isMarkdown = (name: string) => /\.(md|mdx|markdown)$/i.test(name)

/** The right-hand pane: a file's content, rendered by what it is. Content never becomes HTML. */
export function Preview({ path, name, size, isAr }: { path: string; name: string; size: number; isAr: boolean }) {
  const t = tr(isAr)
  const [data, setData] = useState<FileData | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let alive = true
    setData(null)
    setError(null)
    read(path)
      .then((d) => alive && setData(d))
      .catch((e) => alive && setError(String(e)))
    return () => {
      alive = false
    }
  }, [path])

  return (
    <div className="flex min-w-0 flex-col gap-3 p-4">
      <h2 dir="ltr" className="text-start text-sm font-semibold break-all">
        {name}
      </h2>
      <p className="text-muted-foreground text-xs">{formatSize(data?.size ?? size)}</p>
      {error && <p className="text-destructive text-sm">{error}</p>}
      {!data && !error && <p className="text-muted-foreground text-sm">{t(copy.loading)}</p>}
      {data?.kind === "text" &&
        (isMarkdown(name) ? (
          <Markdown source={data.content} />
        ) : (
          <pre dir="ltr" className="bg-muted overflow-x-auto rounded-lg p-3 text-start font-mono text-xs leading-relaxed whitespace-pre">
            {data.content}
          </pre>
        ))}
      {data?.kind === "image" && (
        // eslint-disable-next-line @next/next/no-img-element -- a data: URI from the sandboxed reader
        <img src={`data:${data.mime};base64,${data.content}`} alt={name} className="bg-muted max-h-[60vh] max-w-full rounded-lg object-contain" />
      )}
      {data?.kind === "binary" && <p className="text-muted-foreground text-sm">{t(copy.bigOrBinary)}</p>}
      {(data?.kind === "binary" || data?.kind === "image" || error) && (
        <Button variant="outline" size="sm" className="w-fit rounded-full" onClick={() => void reveal(path).catch(() => {})}>
          {t(copy.reveal)}
        </Button>
      )}
    </div>
  )
}
