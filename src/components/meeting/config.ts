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
}
