"use client";

// chat — sends the messages of a rehearsal one after the other, as a person would (a developer's build with KUN_REHEARSE; nothing else)
import { useEffect, useRef } from "react";
import { type Step, isDone, isOver, outcomeOf, stepsOf } from "./rehearsal-pure";
import { rehearsal, rehearsed } from "./actions";
import { pressable } from "./rehearsal-press";
import { setChatPick } from "./target-pure";
import { sayEnded } from "../gabriel/ended";
import { useDepartment } from "../menu/use-department";
import type { Message } from "./message";

interface Now {
  messages: Message[];
  busy: boolean;
  dept: string;
  /** The packs are read: before that a message is sent without its department. */
  ready: boolean;
  newChat: () => void;
  submit: (text: string, source: "typed" | "voice") => void;
  stop: () => void;
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function Rehearsal(props: Now) {
  const now = useRef(props);
  now.current = props;
  const { choose } = useDepartment();
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const until = async (ok: () => boolean, ms: number) => {
      const t0 = Date.now();
      while (!ok() && Date.now() - t0 < ms) await wait(100);
      return ok();
    };
    const play = async (step: Step) => {
      if (step.dept && step.dept !== now.current.dept) {
        await choose(step.dept);
        await until(() => now.current.dept === step.dept, 5000);
      }
      if (!step.reply) {
        now.current.newChat();
        await until(() => now.current.messages.length === 0, 3000);
      }
      if (step.target) setChatPick(step.target);
      await wait(1000); // the page settles on the new chat (its routes, the picker), as it does before a person types
      const from = now.current.messages.length;
      const t0 = Date.now();
      let first: number | null = null;
      const left = [...(step.press ?? [])];
      const pressed: { name: string; ms: number }[] = [];
      let quietFrom = t0;
      let ended = t0;
      if (step.ended) sayEnded({ parent: step.ended, ask: step.text });
      else now.current.submit(step.text, step.source ?? "typed");
      const over = await until(() => {
        const last = now.current.messages[now.current.messages.length - 1];
        if (first === null && now.current.messages.length > from && last?.role === "assistant" && last.text) first = Date.now() - t0;
        const name = left[0];
        // A card of the turn before is still on the page until this one is drawn.
        const mine = now.current.messages.length > from;
        const button = mine && name && Date.now() - quietFrom > 400 ? pressable(name) : null;
        if (name && button) {
          button.click();
          left.shift();
          quietFrom = Date.now();
          pressed.push({ name, ms: quietFrom - t0 });
        }
        const again = mine && !left.length && step.always && Date.now() - quietFrom > 400 ? pressable(step.always) : null;
        if (again) {
          again.click();
          quietFrom = Date.now();
          pressed.push({ name: step.always!, ms: quietFrom - t0 });
        }
        const over = isOver(now.current.messages, from, now.current.busy);
        if (!over) {
          ended = Date.now();
          quietFrom = Math.max(quietFrom, ended - 500);
        }
        return isDone(over, left.length, Date.now() - quietFrom, pressed.length > 0);
      }, (step.limit ?? 240) * 1000);
      const all = (over ? ended : Date.now()) - t0;
      if (!over) {
        now.current.stop();
        await until(() => !now.current.busy, 15000);
      }
      await rehearsed(outcomeOf(step, now.current.messages, from, { first, all, cut: !over, pressed, missed: left }));
    };
    void (async () => {
      const steps = stepsOf(await rehearsal());
      if (!steps.length) return;
      await until(() => now.current.ready, 30000);
      for (const step of steps) await play(step);
      await rehearsed({ done: steps.length });
    })();
  }, [choose]);

  return null;
}
