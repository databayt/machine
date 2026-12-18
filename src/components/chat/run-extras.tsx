"use client";

// chat — beside the lane, from the first message: which plan this chat runs on, and whether the next message is a long run. Long asks
// first, every time: it files a GitHub issue and works on it without the person.
import { CalendarClockIcon, CreditCardIcon, GiftIcon, MoonIcon, PlayIcon, SlidersHorizontalIcon } from "lucide-react";
import { useState, useSyncExternalStore } from "react";
import { longStartGoal } from "../long/actions";
import { chatLong, clearChatLong, onChatLong, setChatLong } from "./chat-long";
import { type Pay, chatPay, clearChatPay, onChatPay, setChatPay } from "./chat-pay";
import { tr } from "./config";
import { MenuSelect } from "./department-select";
import { extras as copy } from "./run-extras-config";

const ICON = "size-4 shrink-0 text-muted-foreground";
const noPay = () => null;
const noLong = { on: false, held: null };

export function RunExtras({ isAr, priv, repo }: {
  isAr: boolean;
  /** The chat holds a client record: it stays on Claude, and it is never a goal. */
  priv: boolean;
  repo: string | null;
}) {
  const t = tr(isAr);
  const pay = useSyncExternalStore(onChatPay, chatPay, noPay);
  const long = useSyncExternalStore(onChatLong, chatLong, () => noLong);
  const icons: Record<Pay, React.ReactNode> = { paid: <CreditCardIcon className={ICON} aria-hidden />, free: <GiftIcon className={ICON} aria-hidden /> };
  const auto = <SlidersHorizontalIcon className={ICON} aria-hidden />;
  const one = <PlayIcon className={ICON} aria-hidden />;
  const moon = <MoonIcon className={ICON} aria-hidden />;
  const why = priv ? t(copy.whyPrivate) : long.on && !repo ? t(copy.whyRepo) : null;
  return (
    <div dir={isAr ? "rtl" : "ltr"} className="flex min-w-0 flex-wrap items-center gap-x-1 px-2 pt-1 text-xs text-muted-foreground">
        <MenuSelect
          isAr={isAr}
          label={t(copy.pay)}
          icon={pay ? icons[pay] : auto}
          allIcon={auto}
          allLabel={t(copy.payAuto)}
          options={(priv ? (["paid"] as const) : (["paid", "free"] as const)).map((key) => ({ key, label: t(copy[key]), icon: icons[key] }))}
          value={pay}
          onChange={(v) => (v ? setChatPay(v as Pay) : clearChatPay())}
        />
        <MenuSelect
          noAll
          isAr={isAr}
          label={t(copy.length)}
          icon={long.on && !priv ? moon : one}
          allIcon={one}
          allLabel={t(copy.once)}
          options={[{ key: "once", label: t(copy.once), icon: one }, { key: "long", label: t(copy.long), icon: moon }]}
          value={long.on && !priv ? "long" : "once"}
          onChange={(v) => setChatLong(v === "long")}
          disabled={priv}
        />
        {why && <span>{why}</span>}
    </div>
  );
}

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
