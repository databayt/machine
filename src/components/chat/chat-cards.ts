"use client";

// chat — the cards and panels that are not on the first paint: each loads when a turn first needs it
import dynamic from "next/dynamic";

// Cards and panels that are not on the first paint: each loads when a turn first needs it (and warms in idle time below).
export const PlanCard = dynamic(() => import("../production/plan-card").then((m) => m.PlanCard));
export const RememberCard = dynamic(() => import("./remember-card").then((m) => m.RememberCard));
export const EndingCard = dynamic(() => import("../ending/card").then((m) => m.EndingCard));
export const SpecCard = dynamic(() => import("./stage-turn").then((m) => m.SpecCard));
export const StageTurn = dynamic(() => import("./stage-turn").then((m) => m.StageTurn));
export const ContinueIn = dynamic(() => import("./continue").then((m) => m.ContinueIn));
export const SplitPlanCard = dynamic(() => import("../gabriel/plan-card").then((m) => m.PlanCard));
export const FiledCheck = dynamic(() => import("./filed-check").then((m) => m.FiledCheck));
export const Wizard = dynamic(() => import("./wizard").then((m) => m.Wizard));
export const RequestCards = dynamic(() => import("../network/request-cards"));
export const SubmitWork = dynamic(() => import("../tasks/submit-work").then((m) => m.SubmitWork));
export const ClaudeStatus = dynamic(() => import("./activity").then((m) => m.ClaudeStatus));
/** After the first paint, in idle time: fetch what a first message will need, so it never waits on a chunk. */
export const warmCards = () => {
  void import("./activity");
  void import("./stage-turn");
  void import("./wizard");
  void import("./remember-card");
  void import("../ending/card");
  void import("./continue");
  void import("./filed-check");
  void import("../production/plan-card");
  void import("../gabriel/plan-card");
  void import("../network/request-cards");
  void import("../tasks/submit-work");
};

