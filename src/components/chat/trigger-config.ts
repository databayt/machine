// chat — every string of the composer's trigger characters, ar + en (the style of config.ts): "$" skills, "@model", "@session",
// "#" issues, Cite and the Claude Code commands. `{x}` marks a value filled in by `fill` (command-config.ts).
// Names and numbers are never left bare in a sentence: `isolate` (command-parse.ts) wraps them in the rows so Arabic cannot flip them.
export const trigger = {
  // "$": skills only
  skillsLabel: { en: "Skills", ar: "المهارات" },

  // "@model"
  modelsGroup: { en: "Models", ar: "النماذج" },
  modelHint: { en: "Name it in the message; the chat keeps its model", ar: "اذكره في الرسالة؛ تبقى المحادثة على نموذجها" },

  // "@session"
  sessionsGroup: { en: "Sessions", ar: "الجلسات" },
  sessionLive: { en: "Live", ar: "جارية" },
  sessionHint: { en: "Cited by reference, never pasted", ar: "يُشار إليها بمرجع، لا تُلصق" },
  /** The line a sent message carries for a session: `{title}`, then the transcript path when there is one. */
  sessionRead: { en: "(session {title}: read it with the sessions tool)", ar: "(الجلسة {title}: اقرأها بأداة الجلسات)" },
  sessionReadFile: { en: "(session {title}: read it with the sessions tool or the transcript {path})", ar: "(الجلسة {title}: اقرأها بأداة الجلسات أو من النص المحفوظ {path})" },

  // "#"
  issuesLabel: { en: "Open issues", ar: "المشكلات المفتوحة" },
  issuesGroup: { en: "Issues", ar: "المشكلات" },
  issuesNone: { en: "No open issue matches", ar: "لا توجد مشكلة مفتوحة مطابقة" },
  issuesError: { en: "The issues cannot be read:", ar: "تعذرت قراءة المشكلات:" },

  // Cite
  cite: { en: "Cite", ar: "اقتباس" },
  citeLabel: { en: "Quote in your message", ar: "اقتبس في رسالتك" },
  citeComment: { en: "Add a note (optional)", ar: "أضف ملاحظة (اختياري)" },
  citeRemove: { en: "Remove the quote", ar: "أزل الاقتباس" },

  // Claude Code's own commands, sent as they are
  descGoal: { en: "Claude Code: keep working until the goal is met", ar: "Claude Code: واصل العمل حتى يتحقق الهدف" },
  descCompact: { en: "Claude Code: shrink the conversation to free room", ar: "Claude Code: اختصر المحادثة لتوفير مساحة" },
  descClear: { en: "Claude Code: clear the conversation", ar: "Claude Code: امسح المحادثة" },
} satisfies Record<string, { en: string; ar: string }>
