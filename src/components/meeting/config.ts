// meeting — copy (en + ar). The room, the token and the server live in rust (mod.rs); LiveKit does the media.

export interface Text {
  en: string
  ar: string
}

export const copy = {
  title: { en: "Meeting", ar: "اجتماع" },
  defaultTitle: { en: "Meeting", ar: "اجتماع" },
  kunMeeting: { en: "Kun meeting", ar: "اجتماع كن" },
  join: { en: "Join the meeting", ar: "انضم إلى الاجتماع" },
  joining: { en: "Joining…", ar: "جارٍ الانضمام…" },
  mic: { en: "Microphone", ar: "الميكروفون" },
  camera: { en: "Camera", ar: "الكاميرا" },
  share: { en: "Share screen", ar: "شارك الشاشة" },
  copyGuestLink: { en: "Copy guest link", ar: "انسخ رابط الضيف" },
  guestLinkCopied: { en: "Guest link copied", ar: "تم نسخ رابط الضيف" },
  guestLine: { en: "Join from a browser:", ar: "للانضمام من المتصفح:" },
  leave: { en: "Leave", ar: "غادر" },
  you: { en: "You", ar: "أنت" },
  unsupported: { en: "Meetings are not supported on this computer.", ar: "الاجتماعات غير مدعومة على هذا الجهاز." },
  openInApp: { en: "Meetings open in the Kun app.", ar: "تُفتح الاجتماعات في تطبيق كن." },
  notSetUp: { en: "Meetings are not set up on kun yet.", ar: "الاجتماعات غير مفعّلة على كن بعد." },
  failed: { en: "Could not join the meeting. Try again.", ar: "تعذّر الانضمام إلى الاجتماع. حاول مجدداً." },
  /** The calendar's switch and the event's buttons. */
  switchLabel: { en: "Kun meeting", ar: "اجتماع كن" },
  switchHint: { en: "A video room opens from this event.", ar: "تُفتح غرفة فيديو من هذا الحدث." },
  headline: { en: "Video calls for the team", ar: "مكالمات فيديو للفريق" },
  sub: { en: "Start a meeting now or join one with a link or code.", ar: "ابدأ اجتماعاً الآن أو انضم إلى اجتماع برابط أو رمز." },
  newMeeting: { en: "New meeting", ar: "اجتماع جديد" },
  creating: { en: "Creating…", ar: "جارٍ الإنشاء…" },
  codePlaceholder: { en: "Enter a link or code", ar: "أدخل رابطاً أو رمزاً" },
  joinBtn: { en: "Join", ar: "انضم" },
  today: { en: "Today", ar: "اليوم" },
  noMeetings: { en: "No meetings today", ar: "لا اجتماعات اليوم" },
  allDay: { en: "All day", ar: "طوال اليوم" },
  noMailbox: { en: "Connect a mailbox to start meetings.", ar: "اربط صندوق بريد لبدء الاجتماعات." },
  createFailed: { en: "Could not create the meeting. Try again.", ar: "تعذّر إنشاء الاجتماع. حاول مجدداً." },
  boxes: { en: "Mailboxes", ar: "صناديق البريد" },
  /** The transcript: the bar's switch, the banner everyone sees and the panel of the person transcribing. */
  transcribe: { en: "Transcribe", ar: "تفريغ نصي" },
  transcribeStop: { en: "Stop transcribing", ar: "أوقف التفريغ النصي" },
  transcribeBusy: { en: "Someone else is transcribing this meeting", ar: "شخص آخر يفرّغ هذا الاجتماع نصياً" },
  transcribing: { en: "This meeting is being transcribed", ar: "يجري تفريغ هذا الاجتماع نصياً" },
  transcriptTitle: { en: "Transcript", ar: "النص" },
  transcriptListening: { en: "Listening…", ar: "جارٍ الاستماع…" },
  transcriptStarting: { en: "Starting…", ar: "جارٍ البدء…" },
  transcriptSaving: { en: "Saving the transcript…", ar: "جارٍ حفظ النص…" },
  transcriptSaved: { en: "The transcript is saved in the meeting's note.", ar: "حُفظ النص في ملاحظة الاجتماع." },
  transcriptFailed: { en: "The transcript could not be saved.", ar: "تعذّر حفظ النص." },
  transcriptPrivate: { en: "This department is private: the transcript is shown here and is not saved in the note.", ar: "هذا القسم خاص: يُعرض النص هنا ولا يُحفظ في الملاحظة." },
  transcriptLocal: { en: "Transcribed on this computer. It will be added to the meeting's note when you stop.", ar: "يجري التفريغ على هذا الجهاز، ويُضاف إلى ملاحظة الاجتماع عند الإيقاف." },
  limitTime: { en: "The transcript stopped after two hours.", ar: "توقف التفريغ بعد ساعتين." },
  limitSize: { en: "The transcript stopped: the note cannot hold more.", ar: "توقف التفريغ: لا تتسع الملاحظة لأكثر من ذلك." },
  tooMany: { en: "The transcript follows 12 voices at most; one more is not included.", ar: "يتابع التفريغ ١٢ صوتاً على الأكثر؛ صوت إضافي لم يُدرج." },
  close: { en: "Close", ar: "إغلاق" },
}
