"use client";

// chat — where the questions go: why the message could not run, and the presses that fix it. Once fixed, the message runs.
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { XIcon } from "lucide-react";
import { openExternal } from "../brainstorm/actions";
import type { BlockedFix } from "../driver/blocked_fix";
import { claudeSigninCode } from "./actions";
import { useBlockedFix } from "./blocked-fix";
import { dropHeld, holdMessage } from "./blocked-held";
import { type Blocked, blockedCopy as c, blockedTitle, fixLabel, once, runsItself } from "./blocked-pure";
import { setChatPay } from "./chat-pay";
import type { Target } from "./target-pure";

const MAIN = "h-[42px] rounded-full bg-[color:var(--ask-ink)] px-5 text-[15px] font-medium text-[color:var(--ask-card)] disabled:opacity-50";
const QUIET = "h-[42px] rounded-full px-3 text-[15px] text-[color:var(--ask-muted)] hover:text-[color:var(--ask-ink)] disabled:opacity-50";
const PLANS = "https://claude.ai/upgrade";

export function BlockedCard({ blocked, text, lang, isAr, retry, sendOn, onClose }: {
  blocked: Blocked;
  /** The message, kept over a restart; null when it must not be written down (a CRM record is in it). */
  text: string | null;
  lang: string;
  isAr: boolean;
  retry: () => void;
  sendOn: (target: Target) => void;
  onClose: () => void;
}) {
  const router = useRouter();
  const [code, setCode] = useState("");
  const [again, setAgain] = useState(false);
  const t = (k: { en: string; ar: string }) => (isAr ? k.ar : k.en);
  const latest = useRef({ retry, sendOn });
  latest.current = { retry, sendOn };
  const gate = useRef<ReturnType<typeof once> | null>(null);
  const target = useRef<Target | null>(null);
  gate.current ??= once(() => {
    dropHeld();
    if (target.current) latest.current.sendOn(target.current);
    else latest.current.retry();
  });
  const resume = (on: Target | null = null) => {
    target.current = on;
    gate.current!();
  };
  const fix = useBlockedFix(isAr, () => resume());

  useEffect(() => {
    if (text) holdMessage(text);
  }, [text]);

  const press: Record<BlockedFix, () => void> = {
    install: () => void fix.install(),
    login: () => void fix.login(),
    seat: () => blocked.seat && void fix.seat(blocked.seat),
    billing: () => {
      void openExternal(PLANS).catch(() => {});
      setAgain(true);
    },
    free: () => {
      fix.cancel();
      setChatPay("free");
      resume();
    },
    claude: () => {
      setChatPay("paid");
      resume("agent:claude");
    },
    pool: () => router.push(`/${lang}/model/`),
  };
  const sendCode = async () => {
    fix.clear();
    if (await claudeSigninCode(code).catch(() => false)) setCode("");
  };
  const close = () => {
    fix.cancel();
    dropHeld();
    onClose();
  };

  return (
    <div
      role="group"
      aria-label={t(c.label)}
      dir={isAr ? "rtl" : "ltr"}
      className="mt-3 flex w-full flex-col rounded-3xl border border-[color:var(--ask-edge)] bg-[color:var(--ask-card)] px-6 pb-4 pt-4 font-sans text-[color:var(--ask-ink)] shadow-[0_0_0_1px_var(--ask-ring),0_12px_32px_-12px_rgba(0,0,0,0.12)]"
    >
      <div className="flex items-start justify-between gap-3">
        <p dir="auto" className="pt-2 text-[21px] font-medium leading-7 tracking-[-0.02em]">
          {t(blockedTitle[blocked.why])}
        </p>
        <button type="button" aria-label={t(c.close)} onClick={close} className="-me-2 flex size-11 shrink-0 items-center justify-center rounded-full bg-[color:var(--ask-close)]">
          <XIcon className="size-[22px]" strokeWidth={1.5} aria-hidden />
        </button>
      </div>
      <p dir="auto" role="status" className="mt-2 text-[15px] leading-6 text-[color:var(--ask-muted)]">
        {fix.busy ?? t(runsItself(blocked.fixes) ? c.held : c.heldHand)}
      </p>
      {fix.link && (
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <input
            value={code}
            onChange={(e) => setCode(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && code.trim() && void sendCode()}
            dir="ltr"
            spellCheck={false}
            autoComplete="off"
            aria-label={t(c.code)}
            placeholder={t(c.code)}
            className="h-[42px] min-w-0 flex-1 border-b border-[color:var(--ask-divider)] bg-transparent text-[16px] outline-none placeholder:text-[color:var(--ask-muted)]"
          />
          <button type="button" className={QUIET} onClick={() => void openExternal(fix.link!).catch(() => {})}>
            {t(c.page)}
          </button>
        </div>
      )}
      {fix.failed && (
        <p role="alert" dir="auto" className="mt-3 text-[15px] leading-6 text-destructive">
          {fix.failed}
        </p>
      )}
      <div className="flex flex-wrap items-center justify-end gap-2 pt-5">
        {blocked.fixes
          .map((f, i) => (
            <button key={f} type="button" className={i === 0 && !again ? MAIN : QUIET} disabled={!!fix.busy && f !== "free"} onClick={press[f]}>
              {t(fixLabel[f])}
            </button>
          ))
          .reverse()}
        {again && (
          <button type="button" className={MAIN} onClick={() => resume()}>
            {t(c.again)}
          </button>
        )}
      </div>
    </div>
  );
}
