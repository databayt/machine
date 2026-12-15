"use client";

// chat — results an app, plugin or tool sends back into the chat, and the bus's posts
import { type ChatResult, emitChatResult, onChatResult } from "./result";
import { busView, isMine, validBusResult } from "./bus-result-pure";
import { command as commandCopy } from "./command-config";
import { onBusResult } from "../door/actions";
import { useCallback, useEffect, useRef } from "react";
import { mergeTalk, type TalkLine } from "./voice-lines-pure";
import type { Bag10 } from "./chat-bag";

export function useChatResults(s: Bag10) {
  const {
    jobId, messages, draft, setFill, fillN, setMessages, scrollToBottom, sessionRef, pendingResults, busJobs,
    isArRef,
  } = s;
  // Results an app, plugin or tool sent back into the chat (`kun:chat-result`) join the open conversation. While a run
  // is streaming they wait: the stream patches the last message.
  const busyNow = jobId !== null;
  const busyRef = useRef(busyNow);
  busyRef.current = busyNow;
  const emptyRef = useRef(true);
  emptyRef.current = messages.length === 0;
  const addResult = useCallback(
    (r: ChatResult) => {
      // The home becomes the transcript and its box is a new one: the text being typed goes along.
      if (emptyRef.current && draft.current.trim()) setFill({ text: draft.current, focus: false, n: ++fillN.current });
      setMessages((all) => [
        ...all,
        { role: "assistant", text: r.body, tools: [], live: null, local: true, result: { source: r.source, title: r.title }, trace: r.trace, files: r.files },
      ]);
      requestAnimationFrame(() => scrollToBottom());
    },
    [scrollToBottom],
  );
  // The words of a voice conversation join the chat as they are said, under the voice screen, streaming run or not.
  const voiceLines = useCallback((talk: string, lines: TalkLine[]) => {
    if (emptyRef.current && lines.length && draft.current.trim()) setFill({ text: draft.current, focus: false, n: ++fillN.current });
    setMessages((all) => mergeTalk(all, talk, lines));
  }, []);
  useEffect(
    () =>
      onChatResult((r) => {
        if (r.session && sessionRef.current && r.session !== sessionRef.current) return;
        if (busyRef.current) pendingResults.current.push(r);
        else addResult(r);
      }),
    [addResult],
  );
  // What the bus puts into the chat: a post, an answer or a picture from a run this chat started. Shown as text (never HTML, and
  // no card opens); it joins like any other result, so it waits while a run streams. Nothing here is queued as a bus answer:
  // an answer already went back to the agent that asked, and a post only displays.
  useEffect(() => {
    let off: (() => void) | null = null;
    let gone = false;
    void onBusResult((payload) => {
      const r = validBusResult(payload);
      if (!r || !isMine(busJobs.current, r)) return;
      const v = busView(r, (isArRef.current ? commandCopy.imageFailed.ar : commandCopy.imageFailed.en));
      // A result needs a title or a body to be shown: a picture with no words is titled by who made it.
      emitChatResult({ session: null, source: v.source, title: v.title || (v.body ? "" : v.source), body: v.body, files: v.files });
    }).then((un) => (gone ? un() : (off = un)));
    return () => {
      gone = true;
      off?.();
    };
  }, []);
  useEffect(() => {
    if (busyNow || !pendingResults.current.length) return;
    const list = pendingResults.current.splice(0);
    for (const r of list) addResult(r);
  }, [busyNow, addResult]);
  return {
    busyNow, busyRef, emptyRef, addResult, voiceLines,
  };
}
