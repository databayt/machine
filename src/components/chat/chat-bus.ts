"use client";

// chat — `/ask` and `/image`: a run on another agent or seat, as its own pair of turns
import { KUN, readTarget } from "./target-pure";
import type { Message } from "./message";
import { addBusAnswer } from "./bus-pure";
import { answerPrivate, hasCrm, privacyStop } from "./private-pure";
import { ask } from "./actions";
import { busImage } from "../door/actions";
import { command as commandCopy, fill as fillText } from "./command-config";
import { localRefs, mergeDirs } from "./mention-pure";
import { foldPart } from "./parts-pure";
import { parseTurn } from "./block-pure";
import { rememberJob } from "./bus-result-pure";
import { stopLine } from "./chat-local";
import { targetLabel } from "./ready-pure";
import { chatJoin } from "./chat-join";
import type { Bag17 } from "./chat-bag";

export function chatBus(s: Bag17) {
  const {
    busy, chatPrivate, chatCites, say, isAr, markPrivate, busJobs, setJobId, setMessages, scrollToBottom, ctx, sessionDept,
    chatDirs, patchLast, t, stoppedRef, busAnswers, imageJob,
  } = s;
  /**
   * `/ask`: one run on another agent or seat, as its own pair of turns. It moves nothing of this chat: not the target, the
   * session, the department or the title (the run is given its own target and no session). The answer waits as data for the
   * chat's next normal turn.
   */
  const runAsk = async (typed: string, row: { target: string; name: string }, prompt: string, dirs: string[] = []) => {
    if (busy) return;
    // A private chat asks Kun or Claude only: stopped before anything starts, the words stay in the turn.
    const priv = answerPrivate(hasCrm(typed), chatPrivate.current);
    const stop = privacyStop({ priv, command: "ask", askTarget: row.target, target: readTarget() });
    if (stop) return say(typed, stopLine(stop, isAr));
    if (priv || hasCrm(typed)) markPrivate();
    const id = crypto.randomUUID();
    rememberJob(busJobs.current, id);
    setJobId(id);
    setMessages((all) => [
      ...all,
      { role: "user", text: typed, tools: [], live: null, local: true, front: "answer", command: true, dirs: dirs.length ? dirs : undefined, ...(row.target.startsWith("seat:") && localRefs(typed).length ? { seatPath: true } : {}), ...(chatCites.current ? { private: true } : {}) },
      { role: "assistant", text: "", tools: [], live: null, streaming: true, local: true, front: "answer", command: true },
    ]);
    requestAnimationFrame(() => scrollToBottom());
    const from = row.target === KUN ? "kun" : row.target.slice(row.target.indexOf(":") + 1);
    let answer = "";
    let ok = false;
    let failure: string | null = null;
    let wasPrivate = false;
    let stopped = false;
    const settle = (m: Message): Message => (m.live ? { ...m, tools: [...m.tools, m.live], live: null } : m);
    try {
      await ask(prompt, { jobId: id, session: null, repo: ctx.repo || null, department: sessionDept.current, target: row.target, dirs: mergeDirs(chatDirs.current, dirs), private: chatCites.current }, (e) => {
        if (e.kind === "route") wasPrivate = e.data_class === "private";
        if (e.kind === "text") {
          answer = answer ? `${answer}\n\n${e.text}` : e.text;
          patchLast((m) => ({ ...settle(m), text: answer }));
        } else if (e.kind === "tool" || e.kind === "toolresult") patchLast((m) => ({ ...settle(m), live: e.kind === "tool" ? e.name : null, parts: foldPart(m.parts ?? [], e) }));
        else if (e.kind === "done") {
          ok = e.ok;
          if (e.ok && e.result) answer = e.result;
          if (e.result === "stopped" && !e.ok) stopped = true;
          if (!e.ok && e.result !== "stopped") failure = e.result || fillText(t(commandCopy.askFailed), { name: row.name });
        } else if (e.kind === "error" || e.kind === "blocked") failure = e.message;
      });
    } catch (err) {
      failure = String(err instanceof Error ? err.message : err);
    } finally {
      const text = parseTurn(answer).prose || answer;
      if (stoppedRef.current.delete(id)) stopped = true;
      if (ok && !failure && !stopped && answer.trim()) busAnswers.current = addBusAnswer(busAnswers.current, { from, text: answer, private: answerPrivate(wasPrivate, priv) });
      patchLast((m) => ({
        ...settle(m),
        streaming: false,
        live: null,
        parts: m.parts && foldPart(m.parts, { kind: "done", session: null, ok: ok && !stopped, result: null }),
        text: stopped ? [text, t(commandCopy.stopped)].filter(Boolean).join("\n\n") : ok && !failure ? `${text}\n\n${fillText(t(commandCopy.askFrom), { name: row.name })}` : text,
        error: failure ?? undefined,
      }));
      setJobId(null);
    }
  };
  /** A picture seat as a sentence says it ("OpenRouter"). */
  const seatName = (id: string | undefined) => (id ? targetLabel(`seat:${id}`) : "image");

  /**
   * `/image`: one picture through a seat, as its own pair of turns like `/ask`: nothing of the chat moves. The chat's department
   * goes along (Rust refuses a private one). It can take minutes: the turn shows a quiet working line and the normal Stop.
   * The file's path is queued as data for the next normal turn, so the agent can use the picture.
   */
  const runImage = async (typed: string, spec: { seat: string | null; ratio: string | null; prompt: string }) => {
    if (busy) return;
    // A picture goes through an outside seat: never from a private chat.
    const stop = privacyStop({ priv: answerPrivate(hasCrm(typed), chatPrivate.current), command: "image", target: readTarget() });
    if (stop) return say(typed, stopLine(stop, isAr));
    const id = crypto.randomUUID();
    imageJob.current = id;
    setJobId(id);
    setMessages((all) => [
      ...all,
      { role: "user", text: typed, tools: [], live: null, local: true, front: "answer", command: true },
      { role: "assistant", text: "", tools: [], live: t(commandCopy.imageWorking), streaming: true, local: true, front: "answer", command: true },
    ]);
    requestAnimationFrame(() => scrollToBottom());
    let outcome: Awaited<ReturnType<typeof busImage>> | null = null;
    let failure: string | null = null;
    try {
      outcome = await busImage({ jobId: id, prompt: spec.prompt, seat: spec.seat, ratio: spec.ratio, department: sessionDept.current ?? ctx.dept, repo: ctx.repo || null, private: chatPrivate.current });
    } catch (err) {
      failure = String(err instanceof Error ? err.message : err);
    } finally {
      const stopped = stoppedRef.current.delete(id);
      imageJob.current = null;
      const file = outcome?.ok && outcome.file ? outcome.file : null;
      if (file && !stopped) {
        busAnswers.current = addBusAnswer(busAnswers.current, {
          from: outcome!.seat || "image",
          text: fillText(commandCopy.imageLine.en, { seat: seatName(outcome!.seat), prompt: spec.prompt.slice(0, 200), file }),
        });
      }
      patchLast((m) => ({
        ...m,
        streaming: false,
        live: null,
        text: stopped ? t(commandCopy.stopped) : file ? fillText(t(commandCopy.imageDone), { seat: seatName(outcome!.seat) }) : "",
        files: file && !stopped ? [file] : undefined,
        error: stopped || file ? undefined : (failure ?? outcome?.error ?? t(commandCopy.imageFailed)),
      }));
      setJobId(null);
    }
  };
  return {
    runAsk, runImage, ...chatJoin(s),
  };
}
