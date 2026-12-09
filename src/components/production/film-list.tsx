"use client"

import { CheckIcon, PlusIcon } from "lucide-react"

import { cn } from "@/lib/utils"
import type { T } from "../support/parts"
import { copy } from "./config"
import type { Film } from "./film"
import { ListButton } from "./row-button"
import type { FilmSummary } from "./types"

/** The Film tab: "New film", then the films of the repo; the selected one shows its progress. */
export function FilmList({ films, film, id, t, onNew, onPick }: { films: FilmSummary[]; film: Film | null; id: string | null; t: T; onNew: () => void; onPick: (id: string) => void }) {
  return (
    <ul className="flex flex-col divide-y divide-foreground/10 font-sans">
      <li>
        <ListButton
          active={id === null}
          onClick={onNew}
          className="items-center gap-2.5 py-1.5"
        >
          <PlusIcon aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
          <span className="flex min-w-0 flex-1 flex-col text-start">
            <span className={cn("truncate text-sm", id === null && "font-medium")}>{t(copy.newFilm)}</span>
            <span className="truncate text-xs text-muted-foreground">{t(copy.newFilmHint)}</span>
          </span>
          {id === null && <CheckIcon aria-hidden className="size-3.5 shrink-0" />}
        </ListButton>
      </li>
      {films.map((f) => {
        const on = f.id === id
        const done = on && film ? film.stages.filter((s) => s.done).length : null
        const total = film?.stages.length ?? 0
        return (
          <li key={f.id}>
            <ListButton
              active={on}
              onClick={() => onPick(f.id)}
              className="items-center gap-2.5 py-1.5"
            >
              <span className="flex min-w-0 flex-1 flex-col gap-1 text-start">
                <span className={cn("truncate text-start text-sm", on && "font-medium")}>
                  <bdi dir="ltr">{f.slug}</bdi>
                </span>
                <span className="truncate text-start text-xs text-muted-foreground">
                  <bdi dir="ltr">{f.version}
                  {" · "}
                  {on && done !== null && film ? `${done}/${total} · ${film.next ? film.next.name : t(copy.done)}` : f.next ?? ""}</bdi>
                </span>
                {on && done !== null && total > 0 && (
                  <span aria-hidden className="h-1 w-full overflow-hidden rounded-full bg-muted">
                    <span className="block h-full rounded-full bg-foreground" style={{ width: `${Math.round((done / total) * 100)}%` }} />
                  </span>
                )}
              </span>
              {on && <CheckIcon aria-hidden className="size-3.5 shrink-0" />}
            </ListButton>
          </li>
        )
      })}
    </ul>
  )
}
