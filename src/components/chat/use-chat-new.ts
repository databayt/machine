"use client";

// chat — New chat, and the menu's events that reach the open chat
import { clearChatLong } from "./chat-long";
import { clearChatPay } from "./chat-pay";
import { clearChatMode } from "./permission-mode";
import { CHAT_DELETED_EVENT, NEW_CHAT_EVENT } from "../menu/config";
import { clearChatPick } from "./target-pure";
import { resetThread } from "./seat-thread-pure";
import { useEffect, useRef } from "react";
import type { Bag7 } from "./chat-bag";

export function useChatNew(s: Bag7) {
  const {
    busy, starter, cardAt, setMessages, setSession, setResumed, stageChat, stationRef, sourceRef, lastFill,
    sessionDept, sessionCtx, frontSkip, busAnswers, chatDirs, chatRepo, chatPrivate, chatCites, setCitesChat, setPrivChat, busJobs,
    lastRunLane, setPinned, resume, seatOpen, router, lang, session, intent,
  } = s;
  const newChat = () => {
    if (busy) return;
    starter.clear();
    cardAt.current = null;
    setMessages([]);
    setSession(null);
    setResumed(null);
    stageChat.current = null;
    stationRef.current = null;
    sourceRef.current = null;
    lastFill.current = null;
    sessionDept.current = null;
    sessionCtx.current = null;
    frontSkip.current = null;
    busAnswers.current = [];
    chatDirs.current = [];
    chatRepo.current = null;
    chatPrivate.current = false;
    chatCites.current = false;
    setCitesChat(false);
    setPrivChat(false);
    // What `s` in the model picker set for this chat goes with it.
    clearChatPick();
    clearChatMode();
    clearChatPay();
    clearChatLong();
    // …and the seat conversation: the next seat message opens a new one.
    resetThread();
    // A late result of the chat just left must not land in this one.
    busJobs.current.clear();
    lastRunLane.current = null;
    setPinned(null);
    intent.set(null);
    if (resume || seatOpen) router.replace(`/${lang}/`);
  };

  // The menu's "New chat" and its delete both reach the open chat through window events.
  const newChatRef = useRef(newChat);
  newChatRef.current = newChat;
  const sessionRef = useRef(session);
  sessionRef.current = session;
  useEffect(() => {
    const onNew = () => newChatRef.current();
    const onDeleted = (e: globalThis.Event) => {
      if ((e as CustomEvent<string>).detail === sessionRef.current)
        newChatRef.current();
    };
    window.addEventListener(NEW_CHAT_EVENT, onNew);
    window.addEventListener(CHAT_DELETED_EVENT, onDeleted);
    return () => {
      window.removeEventListener(NEW_CHAT_EVENT, onNew);
      window.removeEventListener(CHAT_DELETED_EVENT, onDeleted);
    };
  }, []);
  return {
    newChat, newChatRef, sessionRef,
  };
}
