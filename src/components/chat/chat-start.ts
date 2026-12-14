"use client";

// chat — what the box needs for live spelling, and what a started request reads of this chat
import { stationFocus } from "./focus";
import { usableRepo } from "./start-pure";
import type { Bag20 } from "./chat-bag";
import { voiceChat } from "./voice-chat-pure";

export function chatStart(s: Bag20) {
  const {
    spellKit, ctx, focusHere, startIn, isAr, pack, busyRef, messagesRef, setMessages, scrollToBottom, draft,
    setBoxHas, slotsFor, focusRef, tapRef, lastFill, stationRef, stageChat, task, setSession, setFiling, send,
    sendRouted, routes, chatRepo, setSettingsOpen, gear, newChatRef, setFill, fillN, privChat, chatPrivate,
  } = s;
  /** What the box needs for live spelling, dictation and "focus here". */
  const liveProps = { spell: spellKit, voice: { dept: ctx.dept, repo: ctx.repo, sub: ctx.sub, block: ctx.block, private: privChat, chat: () => voiceChat(messagesRef.current, chatPrivate.current) }, block: ctx.block, onFocusHere: focusHere };
  startIn.current = {
    isAr,
    dept: ctx.dept,
    repo: ctx.repo,
    repos: ctx.repos,
    packDept: pack?.department ?? null,
    chooseDept: ctx.chooseDept,
    busy: () => busyRef.current,
    messages: () => messagesRef.current,
    setMessages,
    scrollToBottom: () => scrollToBottom(),
    draft,
    setBoxHas,
    slotsFor,
    focus: () => stationFocus(focusRef.current),
    tapped: () => void (tapRef.current = Date.now()),
    remember: (id, slots, prompt) => void (lastFill.current = { id, set: slots, prompt }),
    setStation: (v) => void (stationRef.current = v),
    stage: stageChat,
    task: !!task,
    setSession,
    setFiling,
    send: (prompt, base, route, extra, opts) => send(prompt, base, route, extra, opts),
    sendRouted: (text, source, picks, dirs, route) => sendRouted(text, source, picks, dirs, route),
    routeIds: () => routes.map((r) => r.id),
    planRoute: () => routes.find((r) => r.mode === "plan")?.id ?? null,
    setChatRepo: (repo) => void (chatRepo.current = repo && usableRepo(repo, ctx.local, ctx.profile) ? repo : repo === null ? null : ""),
    setSettingsOpen,
    gear,
    newChat: () => newChatRef.current(),
    fillBox: (text) => setFill({ text, focus: true, n: ++fillN.current }),
  };
  return {
    liveProps,
  };
}
