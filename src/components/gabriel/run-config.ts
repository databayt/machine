// gabriel — the words of a plan that runs, ar + en.
import type { RunState } from "./types.ts"

export const runCopy = {
  acceptRun: { en: "Accept and run", ar: "اقبل وشغّل" },
  openOnly: { en: "Open issues only", ar: "افتح المشكلات فقط" },
  run: { en: "Run the steps", ar: "شغّل الخطوات" },
  next: { en: "Run the next step", ar: "شغّل الخطوة التالية" },
  again: { en: "Run again", ar: "شغّل مرة أخرى" },
  stop: { en: "Stop", ar: "إيقاف" },
  /** A step GitHub shows as running, that this app does not run. */
  free: { en: "Nothing runs it, free it", ar: "لا شيء يشغّلها، حرّرها" },
  /** Under the buttons, before the press. */
  note: {
    all: { en: "The steps run one after another and push to main. Publishing, production, spending, messages and deleting still wait for you.", ar: "تعمل الخطوات واحدة بعد أخرى وتدفع إلى main. أما النشر والإنتاج والإنفاق والرسائل والحذف فتنتظرك." },
    step: { en: "Each step waits for your press, then pushes to main. Publishing, production, spending, messages and deleting still wait for you.", ar: "تنتظر كل خطوة ضغطتك ثم تدفع إلى main. أما النشر والإنتاج والإنفاق والرسائل والحذف فتنتظرك." },
    open: { en: "The chat is in plan mode, so only the issues are opened.", ar: "المحادثة في وضع الخطة، لذلك تُفتح المشكلات فقط." },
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
