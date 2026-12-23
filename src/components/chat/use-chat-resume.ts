"use client";

// chat — a resumed session: its title, department and sub-department
import { chatTranscript } from "./actions";
import { getSession } from "../sessions/actions";
import { seatThread } from "../brainstorm/actions";
import { laneOf, parseTarget, setChatPick, targetOfRun } from "./target-pure";
import { setThread, turnsToMessages, validThread } from "./seat-thread-pure";
import { packInfo } from "../pack/actions";
import { pastMessages } from "./past-pure";
import { useEffect } from "react";
import type { Bag5 } from "./chat-bag";

export function useChatResume(s: Bag5) {
  const { inApp, resume, seatOpen, setResumed, setMessages, resumeTitle, sessionCtx, sessionDept, setPinned, markPrivate } = s;
  useEffect(() => {
    if (!inApp || !resume) return;
    let live = true;
    // What was said and done comes back first; anything already sent here means the chat has moved on.
    void chatTranscript(resume).then((turns) => {
      if (live && turns.length) setMessages((all) => (all.length ? all : pastMessages(turns)));
    });
    void getSession(resume)
      .then((s) => {
        setResumed(s?.title ?? resumeTitle ?? null);
        // It cited a client's record before: the mark comes back with it, so it still files no public issue.
        if (live && s?.private) markPrivate();
        // The session keeps the department it started in (the gate may have sent it elsewhere than the one selected now):
        // later turns ask Rust for it again, and its routes are the ones accept and the follow-ups use.
        sessionCtx.current = s && (s.sub || s.block) ? { sub: s.sub ?? "", block: s.block ?? "" } : null;
        if (s?.department) {
          sessionDept.current = s.department;
          // An agent is a chat's own: one begun with Codex goes on with Codex.
          const agent = targetOfRun(s.driver, undefined);
          if (laneOf(agent) !== "claude" && parseTarget(agent) === agent) setChatPick(agent);
          void packInfo(s.department)
            .then((p) => p && setPinned({ dept: s.department, routes: p.routes, defaultRoute: p.default_route }))
            .catch(() => {});
        }
      })
      .catch(() => setResumed(resumeTitle ?? null));
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the title only names a session the app has no record of
  }, [inApp, resume]);
  // A saved seat conversation (Sessions): its turns come back, this chat goes to that seat, and the next message continues the
  // same conversation on the seat's page (the thread id is the one it was saved under).
  useEffect(() => {
    if (!inApp || !seatOpen || !validThread(seatOpen.thread)) return;
    let live = true;
    setThread(seatOpen.thread);
    void seatThread(seatOpen.thread).then((t) => {
      if (!live || !t) return;
      setChatPick(`seat:${t.seat}`);
      setMessages(turnsToMessages(t.turns));
      setResumed(t.title || null);
    });
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the chat is keyed by the thread: it opens once
  }, [inApp, seatOpen?.thread]);
}
