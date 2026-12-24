"use client"

// orderchain — a draft on screen: words in both languages, pictures, a film or a magazine. The clone says which; nothing here knows
// what a story is.
import { useEffect, useState } from "react"

import { Muted, Pill, type T } from "../support/parts"
import { openFile, pictureOf } from "./actions"
import { copy } from "./config"
import { type Block, stillOf } from "./pure"

function Picture({ file, alt, onOpen, t }: { file: string; alt: string; onOpen: () => void; t: T }) {
  const [src, setSrc] = useState<string | null | undefined>(undefined)
  useEffect(() => {
    let live = true
    void pictureOf(file).then((s) => live && setSrc(s))
    return () => {
      live = false
    }
  }, [file])
  if (src === null) return <Muted className="text-xs">{t(copy.noPicture)}</Muted>
  return (
    <button type="button" onClick={onOpen} aria-label={`${t(copy.open)}: ${alt}`} className="bg-muted block w-full overflow-hidden rounded-lg">
      {src ? <img src={src} alt={alt} className="h-auto w-full" /> : <span className="block aspect-[3/2]" />}
    </button>
  )
}

const Ar = ({ children }: { children: React.ReactNode }) => (
  <p dir="rtl" lang="ar" className="text-right text-sm leading-relaxed whitespace-pre-line">
    {children}
  </p>
)
const En = ({ children }: { children: React.ReactNode }) => (
  <p dir="ltr" lang="en" className="text-muted-foreground text-left text-sm leading-relaxed whitespace-pre-line">
    {children}
  </p>
)

export function Blocks({ blocks, t, onError }: { blocks: Block[]; t: T; onError: (e: string) => void }) {
  const open = (file: string) => void openFile(file).catch((e) => onError(String(e)))
  const pictures = blocks.filter((b): b is Extract<Block, { file: string }> => b.kind === "image")
  return (
    <div className="flex flex-col gap-4">
      {pictures.length ? (
        <div className={pictures.length > 1 ? "grid grid-cols-2 gap-2 sm:grid-cols-3" : "max-w-sm"}>
          {pictures.map((b) => (
            <figure key={b.file} className="flex min-w-0 flex-col gap-1">
              <Picture file={b.file} alt={b.label ? t(b.label) : t(copy.output)} onOpen={() => open(b.file)} t={t} />
              {b.label ? <figcaption className="text-muted-foreground text-xs">{t(b.label)}</figcaption> : null}
            </figure>
          ))}
        </div>
      ) : null}
      {blocks.map((b, i) => {
        if (b.kind === "image") return null
        if ("file" in b)
          return (
            <div key={b.file} className="flex max-w-sm flex-col items-start gap-2">
              {b.kind === "video" ? <Picture file={stillOf(b.file)} alt={t(copy.film)} onOpen={() => open(b.file)} t={t} /> : null}
              <Pill onClick={() => open(b.file)}>
                {t(copy.open)}: {b.label ? t(b.label) : t(b.kind === "video" ? copy.film : copy.pdf)}
              </Pill>
            </div>
          )
        return (
          <section key={i} className="flex flex-col gap-1">
            {b.label ? <h4 className="text-muted-foreground text-xs">{t(b.label)}</h4> : null}
            {b.kind === "text" ? (
              <>
                {b.ar ? <Ar>{b.ar}</Ar> : null}
                {b.en ? <En>{b.en}</En> : null}
              </>
            ) : (
              <>
                {b.ar.length ? <ul dir="rtl" lang="ar" className="flex flex-col gap-1">{b.ar.map((x, n) => <li key={n}><Ar>{x}</Ar></li>)}</ul> : null}
                {b.en.length ? <ul dir="ltr" lang="en" className="flex flex-col gap-1">{b.en.map((x, n) => <li key={n}><En>{x}</En></li>)}</ul> : null}
              </>
            )}
          </section>
        )
      })}
    </div>
  )
}
