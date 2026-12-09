"use client";

// chat — a resumed session: its title, department and sub-department
import { getSession } from "../sessions/actions";
import { packInfo } from "../pack/actions";
import { useEffect } from "react";
import type { Bag5 } from "./chat-bag";

export function useChatResume(s: Bag5) {
  const { inApp, resume, setResumed, resumeTitle, sessionCtx, sessionDept, setPinned } = s;
  useEffect(() => {
    if (!inApp || !resume) return;
    void getSession(resume)
      .then((s) => {
        setResumed(s?.title ?? resumeTitle ?? null);
        // The session keeps the department it started in (the gate may have sent it elsewhere than the one selected now):
        // later turns ask Rust for it again, and its routes are the ones accept and the follow-ups use.
        sessionCtx.current = s && (s.sub || s.block) ? { sub: s.sub ?? "", block: s.block ?? "" } : null;
        if (s?.department) {
          sessionDept.current = s.department;
          void packInfo(s.department)
            .then((p) => p && setPinned({ dept: s.department, routes: p.routes, defaultRoute: p.default_route }))
            .catch(() => {});
        }
      })
      .catch(() => setResumed(resumeTitle ?? null));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the title only names a session the app has no record of
  }, [inApp, resume]);
}
