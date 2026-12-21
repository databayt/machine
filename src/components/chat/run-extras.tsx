"use client";

// chat — the question a long run asks first, every time: it files a GitHub issue and works on it without the person. Long itself is a
// stop of shift+tab (mode-line.tsx).
import { CalendarClockIcon } from "lucide-react";
import { useState, useSyncExternalStore } from "react";
import { longStartGoal } from "../long/actions";
import { chatLong, clearChatLong, onChatLong } from "./chat-long";
import { chatPay, onChatPay } from "./chat-pay";
import { tr } from "./config";
import { extras as copy } from "./run-extras-config";

const noPay = () => null;
const noLong = { on: false, held: null };

/** The question a held goal asks, under the box. Nothing is filed before Start. */
export function LongAsk({ isAr, priv, own, say, restore }: {
  isAr: boolean;
  /** The chat holds a client record. */
  priv: boolean;
  /** The department's data is private: the issue goes to the private repo and only Claude runs it. Rust decides the same again. */
  own: boolean;
  say: (typed: string, body: string) => void;
  /** Puts the held words back in the box. */
  restore: (text: string) => void;
}) {
  const t = tr(isAr);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { held } = useSyncExternalStore(onChatLong, chatLong, () => noLong);
  const pay = useSyncExternalStore(onChatPay, chatPay, noPay);
  if (!held || priv) return null;
  const refused = own && pay === "free";
  async function start() {
    if (!held || busy || refused) return;
    setBusy(true);
    setError(null);
    try {
      const out = await longStartGoal({ goal: held.goal, repo: held.repo, department: held.dept, pay });
      setBusy(false);
      clearChatLong();
      say(held.goal, `${t(copy.started)} ${out.url}`);
    } catch (e) {
      setError(String(e));
      setBusy(false);
    }
  }
  return (
    <div dir={isAr ? "rtl" : "ltr"} role="group" aria-label={t(copy.askTitle)} className="mx-2 mt-2 flex flex-col gap-2 rounded-2xl bg-foreground/5 p-4 text-sm text-foreground">
      <p className="flex items-center gap-2 font-medium">
        <CalendarClockIcon className="size-4 shrink-0" aria-hidden />
        {t(copy.askTitle)}
      </p>
      <p dir="auto" className="line-clamp-4 whitespace-pre-wrap">{held.goal}</p>
      <p className="text-muted-foreground">{t(own ? copy.askPrivate : copy.ask).replace("{repo}", `databayt/${held.repo}`)}</p>
      <p className={refused ? "text-destructive" : "text-muted-foreground"}>{t(refused ? copy.noFree : own || pay === "paid" ? copy.byPaid : copy.byFree)}</p>
      {held.left && <p className="text-muted-foreground">{t(copy.left)}</p>}
      {error && <p className="text-destructive">{error}</p>}
      <div className="flex gap-2">
        <button type="button" disabled={busy || refused} onClick={() => void start()} className="rounded-full bg-foreground px-3 py-1.5 font-medium text-background disabled:opacity-50">
          {t(busy ? copy.starting : copy.start)}
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => {
            clearChatLong();
            restore(held.goal);
          }}
          className="rounded-full bg-background px-3 py-1.5 font-medium disabled:opacity-50"
        >
          {t(copy.notNow)}
        </button>
      </div>
    </div>
  );
}
