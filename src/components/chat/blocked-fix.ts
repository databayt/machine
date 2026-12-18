"use client";

// chat — the blocked card's fixes that take time: installing Claude Code, signing in to it, signing in to a web chat.
import { useEffect, useRef, useState } from "react";
import { webSignin } from "../brainstorm/actions";
import { readinessFix, readinessRun, readinessState } from "../setup/actions";
import { resultText } from "../setup/signin";
import { claudeSignin, claudeSigninCancel } from "./actions";
import { blockedCopy as c, claudeStep } from "./blocked-pure";

const LOOK_MS = 5_000;
const LOOKS = 120; // ten minutes
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** `done` is called once, when the thing that was missing is there. Leaving the card stops the watching, not an install. */
export function useBlockedFix(isAr: boolean, done: () => void) {
  const [busy, setBusy] = useState<string | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [link, setLink] = useState<string | null>(null);
  const here = useRef(true);
  const t = (k: { en: string; ar: string }) => (isAr ? k.ar : k.en);
  useEffect(() => {
    here.current = true;
    return () => void (here.current = false);
  }, []);

  const run = async (line: string, work: () => Promise<string | null>) => {
    setBusy(line);
    setFailed(null);
    const why = await work().catch((e) => String(e instanceof Error ? e.message : e));
    if (!here.current) return;
    setBusy(null);
    setLink(null);
    if (why === null) done();
    else if (why) setFailed(why);
  };

  const install = () =>
    run(t(c.installing), async () => {
      const id = claudeStep(((await readinessState())?.steps ?? []).map((s) => s.id));
      if (!id) return t(c.installFailed);
      const out = await readinessFix(id);
      if (!out.ok) return out.message ?? t(c.installFailed);
      if (out.kind !== "auto") setBusy(t(c.terminal));
      for (let i = 0; i < (out.kind === "auto" ? 1 : LOOKS) && here.current; i++) {
        await readinessRun("check", undefined, [id]);
        if ((await readinessState())?.steps.find((s) => s.id === id)?.status === "pass") return null;
        if (out.kind !== "auto") await wait(LOOK_MS);
      }
      return t(c.installFailed);
    });

  const login = () =>
    run(t(c.browser), async () => {
      const ok = await claudeSignin((e) => {
        if (!here.current) return;
        if (e.kind === "link") setLink(e.url);
        else if (e.kind === "badcode") setFailed(t(c.badCode));
      });
      return ok ? null : t(c.loginFailed);
    });

  const seat = (id: string) =>
    run(t(c.signingIn), async () => {
      const r = await webSignin(id);
      return r.ok ? null : resultText(r, isAr);
    });

  return { busy, failed, link, install, login, seat, cancel: () => void claudeSigninCancel(), clear: () => setFailed(null) };
}
