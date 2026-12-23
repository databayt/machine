"use client";

// chat — one question to several agents (`/ask codex, opencode …`, or in plain words): all are asked at once and only read, their
// answers show, and one Claude turn joins them into the chat's answer. No issue is opened.
import { askPanel } from "../door/actions";
import type { PanelAnswer } from "../door/types";
import { stopLine } from "./chat-local";
import { command as commandCopy, fill as fillText } from "./command-config";
import { type Several, joinPrompt, whoLine } from "./join-pure";
import type { Message } from "./message";
import { answerPrivate, hasCrm, privacyStop } from "./private-pure";
import { readTarget } from "./target-pure";
import type { Bag17 } from "./chat-bag";

export function chatJoin(s: Bag17) {
  const { busy, messages, chatPrivate, chatCites, markPrivate, say, isAr, t, setJobId, setMessages, scrollToBottom, sessionDept, ctx, chatRepo, patchLast, stoppedRef, send } = s;
  const runSeveral = async (typed: string, several: Several) => {
    if (busy) return;
    const priv = answerPrivate(hasCrm(typed), chatPrivate.current);
    // Everyone named must be allowed to read it: one that may not stops the whole question, before anything starts.
    const stop = several.targets.map((x) => privacyStop({ priv, command: "ask", askTarget: x.target, target: readTarget() })).find(Boolean);
    if (stop) return say(typed, stopLine(stop, isAr));
    if (priv || hasCrm(typed)) markPrivate();
    const id = crypto.randomUUID();
    const names = several.targets.map((x) => x.name).join(isAr ? "، " : ", ");
    const local = { tools: [], live: null, local: true, front: "answer", command: true } as const;
    const user: Message = { ...local, tools: [], role: "user", text: typed, ...(chatCites.current ? { private: true } : {}) };
    setJobId(id);
    setMessages([...messages, user, { ...local, tools: [], role: "assistant", text: "", live: fillText(t(commandCopy.askRunning), { name: names }), streaming: true }]);
    requestAnimationFrame(() => scrollToBottom());
    let answers: PanelAnswer[] = [];
    let failure: string | null = null;
    try {
      answers = await askPanel({ jobId: id, prompt: several.prompt, targets: several.targets.map((x) => x.target), repo: (chatRepo.current ?? ctx.repo) || null, department: sessionDept.current ?? ctx.dept, private: chatCites.current });
    } catch (err) {
      failure = String(err instanceof Error ? err.message : err);
    }
    const stopped = stoppedRef.current.delete(id) || failure === "stopped";
    setJobId(null);
    const some = answers.some((a) => a.ok);
    if (stopped || failure || !some) {
      const text = stopped ? t(commandCopy.stopped) : whoLine(answers, isAr);
      return patchLast((m) => ({ ...m, streaming: false, live: null, text, error: stopped ? undefined : (failure ?? t(commandCopy.joinNone)) }));
    }
    const shown: Message[] = [
      { ...local, tools: [], role: "assistant", text: whoLine(answers, isAr) },
      ...answers.filter((a) => a.ok).map((a): Message => ({ role: "assistant", text: a.text, tools: [], live: null, local: true, result: { source: a.name, title: "" } })),
    ];
    // The joining turn is an ordinary one: it is kept in the session, may be stopped, and the chat goes on from it.
    await send(t(commandCopy.joinAsk), [...messages, user, ...shown], null, { askAs: joinPrompt(several.prompt, answers) }, { target: "agent:claude", words: several.prompt });
  };
  return { runSeveral };
}
