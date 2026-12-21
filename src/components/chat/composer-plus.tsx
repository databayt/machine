import { Fragment, type ReactNode } from "react";
import { isTauri } from "@tauri-apps/api/core";
import { LinkIcon, MessageCircleIcon, PlusIcon, SettingsIcon, SparklesIcon } from "lucide-react";

import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { type PlusRow, usablePlus } from "../gear/pure";
import { copy } from "./config";
import type { SlashEntry } from "./keywords";
import { ICON, PICKERS, ROW } from "./composer-config";
import { ComposerWhatsApp } from "./composer-whatsapp";
import type { Attach, T } from "./composer-env";

/** The + menu: one flat list of attach rows (images, videos, audio, documents, link, WhatsApp) and the rows kun sent. */
export function PlusMenu({ isAr, t, at, plusRows, extras, slashEntries, onPickFormula, onOpenSource, runAction }: {
  isAr: boolean;
  t: T;
  at: Pick<Attach, "plus" | "setPlus" | "wa" | "setWa" | "link" | "setLink" | "add" | "addFiles" | "addLink" | "openWhatsApp">;
  plusRows?: PlusRow[] | null;
  extras?: (close: () => void) => ReactNode;
  slashEntries?: SlashEntry[];
  onPickFormula?: (id: string) => Promise<string | null>;
  onOpenSource?: (source: string) => void;
  runAction: (id: string) => Promise<void>;
}) {
  const { plus, setPlus, wa, setWa, link, setLink, add, addFiles, addLink, openWhatsApp } = at;
  const inApp = typeof window !== "undefined" && isTauri();
  const pickers = PICKERS;
  const formulaTitle = (id: string) => slashEntries?.find((e) => e.kind === "formula" && e.id === id)?.title;
  const sourceLabel = (r: PlusRow) => (r.label ? (isAr ? r.label.ar : r.label.en) : r.id === "crm" ? t(copy.plusCrm) : r.id === "support-panel" ? t(copy.plusDesk) : r.id);
  /** The rows kun asked for that this box can handle; null when it sent none (today's rows). */
  const plusShown = plusRows
    ? usablePlus(plusRows, {
        attach: ["image", "video", "audio", "document", "link", ...(inApp ? ["whatsapp"] : [])],
        formulas: onPickFormula && slashEntries ? slashEntries.filter((e) => e.kind === "formula").map((e) => e.id) : [],
        source: !!onOpenSource,
      })
    : null;
  return (
    <Popover
      open={plus}
      onOpenChange={setPlus}
    >
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={t(copy.attach)}
          title={t(copy.attach)}
          className={cn(
            ICON,
            "text-foreground hover:bg-muted",
            plus && "bg-muted",
          )}
        >
          <PlusIcon
            className={cn(
              "size-6 transition-transform",
              plus && "rotate-45",
            )}
            strokeWidth={1.5}
            aria-hidden
          />
        </button>
      </PopoverTrigger>
      <PopoverContent
        side="bottom"
        align="start"
        sideOffset={14}
        collisionPadding={16}
        dir={isAr ? "rtl" : "ltr"}
        className="w-64 max-w-[calc(100vw-2rem)] rounded-2xl p-1.5"
      >
        {wa.open ? (
          <ComposerWhatsApp wa={wa} setWa={setWa} t={t} add={add} close={() => setPlus(false)} />
        ) : (
          <>
            {plusShown && plusShown.length > 0 ? (
              plusShown.map((r, i) => {
                // A thin line between the attach rows and the rest.
                const gap = i > 0 && plusShown[i - 1]!.kind === "attach" && r.kind !== "attach";
                return (
                  <Fragment key={`${r.kind}:${r.id}`}>
                    {gap && <div role="separator" className="mx-3 my-1 h-px bg-border/60" />}
                    {r.kind === "attach" ? (
                      r.id === "whatsapp" ? (
                        <button type="button" onClick={openWhatsApp} className={ROW}>
                          <MessageCircleIcon className="size-4 text-muted-foreground" aria-hidden />
                          {t(copy.attachWhatsApp)}
                        </button>
                      ) : r.id === "link" ? (
                        link.open ? (
                          <div className="flex flex-col gap-1 px-1 py-1">
                            <div className="flex items-center gap-1">
                              <label className="flex min-w-0 flex-1 items-center gap-2 rounded-lg border border-border px-2.5 py-1.5 focus-within:border-foreground/40">
                                <LinkIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                                <input
                                  autoFocus
                                  value={link.value}
                                  onChange={(e) => setLink({ open: true, value: e.target.value, bad: false })}
                                  onKeyDown={(e) => {
                                    if (e.key === "Enter") {
                                      e.preventDefault();
                                      addLink();
                                    }
                                  }}
                                  dir="ltr"
                                  inputMode="url"
                                  placeholder={t(copy.linkPlaceholder)}
                                  aria-label={t(copy.attachLink)}
                                  className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
                                />
                              </label>
                              <button type="button" onClick={addLink} disabled={!link.value.trim()} className="h-9 shrink-0 rounded-lg bg-foreground px-3 text-sm text-background disabled:opacity-40">
                                {t(copy.add)}
                              </button>
                            </div>
                            {link.bad && <p className="px-1 text-xs text-muted-foreground">{t(copy.linkInvalid)}</p>}
                          </div>
                        ) : (
                          <button type="button" onClick={() => setLink({ open: true, value: "", bad: false })} className={ROW}>
                            <LinkIcon className="size-4 text-muted-foreground" aria-hidden />
                            {t(copy.attachLink)}
                          </button>
                        )
                      ) : (
                        (() => {
                          const p = pickers.find((x) => x.kind === r.id);
                          return p ? (
                            <button type="button" onClick={() => void addFiles(p.kind)} className={ROW}>
                              <p.Icon className="size-4 text-muted-foreground" aria-hidden />
                              {t(copy[p.label])}
                            </button>
                          ) : null;
                        })()
                      )
                    ) : r.kind === "action" ? (
                      <button type="button" onClick={() => void runAction(r.id)} className={ROW}>
                        <SparklesIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                        <span dir="auto" className="min-w-0 flex-1 truncate">
                          {r.label ? (isAr ? r.label.ar : r.label.en) : (formulaTitle(r.id) ?? r.id)}
                        </span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setPlus(false);
                          onOpenSource?.(r.id);
                        }}
                        className={ROW}
                      >
                        <SettingsIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                        <span dir="auto" className="min-w-0 flex-1 truncate">{sourceLabel(r)}</span>
                      </button>
                    )}
                  </Fragment>
                );
              })
            ) : (
              <>
                {pickers.map(({ kind, label, Icon }) => (
                  <button key={kind} type="button" onClick={() => void addFiles(kind)} className={ROW}>
                    <Icon className="size-4 text-muted-foreground" aria-hidden />
                    {t(copy[label])}
                  </button>
                ))}
                {inApp && (
                  <button type="button" onClick={openWhatsApp} className={ROW}>
                    <MessageCircleIcon className="size-4 text-muted-foreground" aria-hidden />
                    {t(copy.attachWhatsApp)}
                  </button>
                )}
              </>
            )}
            {extras?.(() => setPlus(false))}
          </>
        )}
      </PopoverContent>
    </Popover>
  );
}
