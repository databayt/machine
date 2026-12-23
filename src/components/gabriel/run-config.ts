// gabriel — the words of a plan that runs, ar + en.
import type { RunState } from "./types.ts"

export const runCopy = {
  acceptRun: { en: "Accept and run", ar: "اقبل وشغّل" },
  openOnly: { en: "Open issues only", ar: "افتح المشكلات فقط" },
  run: { en: "Run the steps", ar: "شغّل الخطوات" },
  next: { en: "Run the next step", ar: "شغّل الخطوة التالية" },
  again: { en: "Run again", ar: "شغّل مرة أخرى" },
  join: { en: "Join the answers", ar: "اجمع الإجابات" },
  stop: { en: "Stop", ar: "إيقاف" },
  /** A step GitHub shows as running, that this app does not run. */
  free: { en: "Nothing runs it, free it", ar: "لا شيء يشغّلها، حرّرها" },
  /** Under the buttons, before the press. */
  note: {
    all: { en: "The steps run two at a time where they cannot meet, and push to main. Publishing, production, spending, messages and deleting still wait for you.", ar: "تعمل خطوتان معا حين لا تتعارضان، وتدفع الخطوات إلى main. أما النشر والإنتاج والإنفاق والرسائل والحذف فتنتظرك." },
    step: { en: "Each step waits for your press, then pushes to main. Publishing, production, spending, messages and deleting still wait for you.", ar: "تنتظر كل خطوة ضغطتك ثم تدفع إلى main. أما النشر والإنتاج والإنفاق والرسائل والحذف فتنتظرك." },
    open: { en: "The chat is in plan mode, so only the issues are opened.", ar: "المحادثة في وضع الخطة، لذلك تُفتح المشكلات فقط." },
  },
  /** Said to the chat about a plan (control-pure.ts). */
  changed: { en: "Step {n} is changed. Its run will read it.", ar: "عُدّلت الخطوة {n}، وسيقرؤها تشغيلها." },
  unchanged: {
    running: { en: "Step {n} is running, so it was not changed. Stop it first.", ar: "الخطوة {n} قيد التنفيذ، فلم تتغير. أوقفها أولا." },
    review: { en: "Step {n} has run already and is in review, so it was not changed.", ar: "عملت الخطوة {n} وهي قيد المراجعة، فلم تتغير." },
    closed: { en: "Step {n} is done, so it was not changed.", ar: "انتهت الخطوة {n}، فلم تتغير." },
    missing: { en: "This plan has no step {n}.", ar: "لا توجد خطوة {n} في هذه الخطة." },
    private: { en: "That may not go on a public issue, so step {n} was not changed.", ar: "لا يصح نشر هذا في مشكلة عامة، فلم تتغير الخطوة {n}." },
    github: { en: "GitHub did not take the change to step {n}.", ar: "لم يقبل GitHub تعديل الخطوة {n}." },
  },
  state: {
    running: { en: "Running", ar: "قيد التنفيذ" },
    waiting: { en: "The step is done. The next one waits for you.", ar: "انتهت الخطوة. والتالية تنتظرك." },
    done: { en: "Every step is done.", ar: "انتهت كل الخطوات." },
    failed: { en: "The step failed.", ar: "فشلت الخطوة." },
    held: { en: "The step ran, but its acceptance does not hold yet.", ar: "عملت الخطوة، لكن شرط قبولها لم يتحقق بعد." },
    "needs-owner": { en: "What is left needs you.", ar: "ما بقي يحتاجك." },
    busy: { en: "A step of this plan is marked as running elsewhere.", ar: "خطوة من هذه الخطة معلّمة كأنها تعمل في مكان آخر." },
    blocked: { en: "Nothing can run yet.", ar: "لا شيء يمكن تشغيله بعد." },
    stopped: { en: "Stopped.", ar: "أُوقفت." },
  } satisfies Record<RunState, { en: string; ar: string }>,
} as const
