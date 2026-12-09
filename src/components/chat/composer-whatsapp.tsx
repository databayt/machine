import { ChevronLeftIcon, LoaderIcon, MessageCircleIcon, SearchIcon, UsersIcon } from "lucide-react";

import { copy } from "./config";
import { fromWhatsApp, type Attachment } from "./attach";
import { ROW } from "./composer-config";
import type { T } from "./composer-env";
import type { WaState } from "./use-composer-attach";

/** + → WhatsApp: a search box over the chat list; a tap attaches the chat. */
export function ComposerWhatsApp({ wa, setWa, t, add, close }: {
  wa: WaState;
  setWa: (f: (w: WaState) => WaState) => void;
  t: T;
  add: (more: Attachment[]) => void;
  close: () => void;
}) {
  return (
      <div className="flex flex-col gap-1">
        <div className="flex items-center gap-1">
          <button type="button" onClick={() => setWa((w) => ({ ...w, open: false, query: "" }))} aria-label={t(copy.back)} className="flex size-8 shrink-0 items-center justify-center rounded-full hover:bg-muted">
            <ChevronLeftIcon className="size-4 rtl:rotate-180" aria-hidden />
          </button>
          <label className="flex min-w-0 flex-1 items-center gap-2 rounded-lg border border-border px-2.5 py-1.5 focus-within:border-foreground/40">
            <SearchIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
            <input
              autoFocus
              value={wa.query}
              onChange={(e) => setWa((w) => ({ ...w, query: e.target.value }))}
              placeholder={t(copy.searchChats)}
              className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
            />
          </label>
        </div>
        {wa.chats === null ? (
          <p className="flex items-center gap-2 px-3 py-2 text-sm text-muted-foreground"><LoaderIcon className="size-4 animate-spin" aria-hidden /></p>
        ) : wa.failed ? (
          <p className="px-3 py-2 text-sm text-muted-foreground">{t(copy.chatsDenied)}</p>
        ) : (
          <ul className="max-h-72 overflow-y-auto">
            {wa.chats
              .filter((c) => !wa.query.trim() || c.name.toLowerCase().includes(wa.query.trim().toLowerCase()))
              .slice(0, 80)
              .map((c) => (
                <li key={c.id}>
                  <button
                    type="button"
                    onClick={() => {
                      add([fromWhatsApp(c)]);
                      close();
                    }}
                    className={ROW}
                  >
                    {c.group ? <UsersIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden /> : <MessageCircleIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden />}
                    <span dir="auto" className="min-w-0 flex-1 truncate">{c.name}</span>
                  </button>
                </li>
              ))}
            {wa.chats.length === 0 && <li className="px-3 py-2 text-sm text-muted-foreground">{t(copy.noChats)}</li>}
          </ul>
        )}
      </div>
  );
}
