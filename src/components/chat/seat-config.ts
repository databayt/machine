// chat — the words of the seat hand-off, ar + en (the style of config.ts).
export const seatCopy = {
  build: { en: "Build with Claude Code", ar: "نفّذ مع Claude Code" },
  noClaude: { en: "Claude Code is not installed here, so there is nothing to hand this to. Nothing was sent.", ar: "Claude Code غير مثبّت هنا، فلا يوجد من يتسلّم العمل. لم يُرسل شيء." },
  noThread: { en: "There is no conversation with the seat to build from yet. Nothing was sent.", ar: "لا توجد محادثة مع المقعد لننفّذ منها بعد. لم يُرسل شيء." },
  failed: { en: "The hand-off failed. Nothing was sent; try again.", ar: "تعذّر التسليم. لم يُرسل شيء؛ حاول مرة أخرى." },
} satisfies Record<string, { en: string; ar: string }>
