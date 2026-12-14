// docs/guide/office — the Office folder: Messages, Calendar, Notes, Contacts and Meetings, one page each.
// Written from messages (the mail), calendar, notes, contacts, meeting and office/crumbs.tsx. Button labels are the feature copy files' labels.
import type { Page } from "../config.ts"
import { B, C, S, T } from "../stations/helpers.ts"

const OFFICE_PAGE: Page = {
  id: "office",
  title: T("Office", "المكتب"),
  lead: T("Mail, calendar, notes, contacts and video meetings: the company office, inside the app.", "البريد والتقويم والملاحظات وجهات الاتصال واجتماعات الفيديو: مكتب الشركة داخل التطبيق."),
  blocks: [
    {
      head: T("Inside Office", "داخل المكتب"),
      cards: [
        C("messages", "Mail", "Read and write the company mail.", "اقرأ بريد الشركة واكتب فيه."),
        C("calendar", "CalendarDays", "See and plan events with guests.", "شاهد الأحداث وخطّط لها مع المدعوين."),
        C("notes", "NotebookPen", "Plain notes the whole team shares.", "ملاحظات بسيطة يشاركها الفريق كله."),
        C("contacts", "Users", "The company address books.", "دفاتر عناوين الشركة."),
        C("meetings", "Video", "A video room from a calendar event.", "غرفة فيديو من حدث في التقويم."),
      ],
    },
    {
      head: T("Moving between them", "التنقل بينها"),
      items: [
        T("Open the office from the envelope in the tools row. A dot on it means unread mail.", "افتح المكتب من أيقونة المغلف في صف الأدوات. النقطة عليها تعني بريداً غير مقروء."),
        T("The line at the top is the way across. Its first menu switches between Messages, Calendar, Notes and Contacts.", "السطر العلوي هو طريق التنقل. قائمته الأولى تنقلك بين الرسائل والتقويم والملاحظات وجهات الاتصال."),
      ],
    },
  ],
}

const MESSAGES_PAGE: Page = {
  id: "messages",
  parent: "office",
  title: T("Messages", "الرسائل"),
  lead: T("The company mailboxes, inside the app.", "بريد الشركة داخل التطبيق."),
  blocks: [
    {
      head: T("Connect a mailbox", "اربط صندوق بريد"),
      flow: [
        S("start", "Open the account menu of hi@ or sales@ under Office", "افتح قائمة حساب hi@ أو sales@ تحت «المكتب»"),
        S("step", "Press Connect and type the mailbox password", "اضغط «اربط» واكتب كلمة مرور البريد"),
        S("ask", "Does the mail server accept it?", "هل يقبلها خادم البريد؟", undefined, undefined, [
          B("no", "لا", [S("fail", "You see an error and the mailbox stays disconnected", "يظهر خطأ ويبقى الصندوق غير مربوط")]),
          B("yes", "نعم", [S("step", "The password is kept in this computer's secure store, never on screen", "تُحفظ كلمة المرور في المخزن الآمن لهذا الجهاز دون أن تظهر على الشاشة")]),
        ]),
        S("end", "The green dot shows it is connected", "تدل النقطة الخضراء على أنه مربوط"),
      ],
    },
    {
      head: T("What you do here", "ما تفعله هنا"),
      items: [
        T("Read the mail of General (hi@databayt.org, support too) and Sales (sales@databayt.org).", "اقرأ بريد «عام» (hi@databayt.org ويشمل الدعم) و«المبيعات» (sales@databayt.org)."),
        T("Pick a folder on the left: Inbox, Sent, Drafts, Archive, Junk or Trash.", "اختر مجلداً من اليسار: الوارد أو المرسل أو المسودات أو الأرشيف أو المزعج أو المحذوفات."),
        T("Press New message to write, Reply to answer, then Send.", "اضغط «رسالة جديدة» للكتابة، أو «ردّ» للإجابة، ثم «أرسل»."),
        T("Type a few letters in To, Cc or an event's guests and the company address books suggest names. Use the arrows and Enter, or click one.", "اكتب بضعة أحرف في «إلى» أو «نسخة» أو في مدعوي حدث، فتقترح دفاتر عناوين الشركة أسماء. استخدم الأسهم وEnter أو اضغط على اقتراح."),
        T("On a message from someone new, press Add to contacts to put them in the address book.", "على رسالة من شخص جديد، اضغط «أضف إلى جهات الاتصال» لتضيفه إلى دفتر العناوين."),
        T("Press the note button on a message to start a note tied to it.", "اضغط زر الملاحظة على رسالة لتبدأ ملاحظة مرتبطة بها."),
      ],
    },
    {
      head: T("Good to know", "للعلم"),
      items: [
        T("Disconnect forgets the password on this computer only.", "«افصل» تنسى كلمة المرور على هذا الجهاز فقط."),
        T("Images from the internet are hidden until you press Show images.", "صور الإنترنت مخفية حتى تضغط «أظهر الصور»."),
        T("Messages opens only in the Kun app.", "تُفتح الرسائل في تطبيق كن فقط."),
      ],
    },
  ],
}

const CALENDAR_PAGE: Page = {
  id: "calendar",
  parent: "office",
  title: T("Calendar", "التقويم"),
  lead: T("The company mailboxes' calendars, inside the app.", "تقويمات بريد الشركة داخل التطبيق."),
  blocks: [
    {
      head: T("Look at, plan or answer an event", "اطّلع على حدث أو خطّط له أو ردّ عليه"),
      flow: [
        S("start", "You open Calendar", "تفتح التقويم"),
        S("step", "Pick Day, Week or Month, then General or Sales", "اختر يوماً أو أسبوعاً أو شهراً، ثم «عام» أو «المبيعات»"),
        S("ask", "What do you want to do?", "ماذا تريد أن تفعل؟", undefined, undefined, [
          B("see an event", "عرض حدث", [
            S("step", "Click it to see who is invited and what they answered", "اضغطه لترى من دُعي وبماذا ردّ"),
            S("end", "Press Edit, or Delete (it asks first)", "اضغط «تعديل» أو «احذف» (يسأل أولاً)"),
          ]),
          B("plan one", "تخطيط حدث", [
            S("step", "Click an empty slot and write the event", "اضغط خانة فارغة واكتب الحدث"),
            S("step", "Add guests by address", "أضف المدعوين بعناوينهم"),
            S("end", "Press Save: the server emails the invitations for you", "اضغط «احفظ»: يرسل الخادم الدعوات بالبريد عنك"),
          ]),
          B("answer one", "الرد على دعوة", [
            S("end", "In the invitation in your mail press Accept, Maybe or Decline", "في الدعوة التي وصلتك بالبريد اضغط «قبول» أو «ربما» أو «رفض»"),
          ]),
        ]),
      ],
    },
    {
      head: T("Keys", "المفاتيح"),
      items: [
        T("The arrows beside the date, or the keys ← and →, move one step. In Arabic the keys are mirrored.", "الأسهم بجوار التاريخ، أو المفتاحان ← و→، تنقلك خطوة. وفي العربية تنعكس المفاتيح."),
        T("T goes to today and N starts a new event.", "T يذهب إلى اليوم وN يبدأ حدثاً جديداً."),
      ],
    },
    {
      head: T("Good to know", "للعلم"),
      items: [
        T("Your answer to an invitation goes back to the organizer from the server.", "يعود ردّك على الدعوة إلى المنظّم من الخادم."),
        T("The calendar uses the same login as Messages, so connect the mailbox there first.", "يستخدم التقويم تسجيل الدخول نفسه الذي تستخدمه الرسائل، فاربط البريد هناك أولاً."),
        T("An event that repeats changes for every occurrence when you edit it.", "الحدث المتكرر يتغير في كل تكراراته حين تعدّله."),
        T("A calendar or event can be read-only for you.", "قد يكون التقويم أو الحدث للقراءة فقط لك."),
      ],
    },
  ],
}

const NOTES_PAGE: Page = {
  id: "notes",
  parent: "office",
  title: T("Notes", "الملاحظات"),
  lead: T("Plain notes the whole team shares, kept as files on your computer.", "ملاحظات بسيطة يشاركها الفريق كله، محفوظة كملفات على جهازك."),
  blocks: [
    {
      head: T("Write, sync or remove a note", "اكتب ملاحظة أو زامنها أو احذفها"),
      flow: [
        S("start", "You open Notes and see your notes as tiles, newest first", "تفتح الملاحظات وترى ملاحظاتك بطاقات، الأحدث أولاً"),
        S("ask", "What do you want to do?", "ماذا تريد أن تفعل؟", undefined, undefined, [
          B("write", "كتابة", [
            S("step", "Press New note and write", "اضغط «ملاحظة جديدة» واكتب"),
            S("end", "It saves by itself a moment after you stop typing", "تُحفظ وحدها بعد توقفك عن الكتابة بلحظة"),
          ]),
          B("sync", "مزامنة", [
            S("end", "Press Sync now. Notes also sync on their own", "اضغط «زامن الآن». وتزامن الملاحظات وحدها أيضاً"),
          ]),
          B("remove", "حذف", [
            S("step", "Press Delete note", "اضغط «احذف الملاحظة»"),
            S("end", "Press Yes, delete: it is removed for everyone", "اضغط «نعم، احذف»: وتُحذف عند الجميع"),
          ]),
        ]),
      ],
    },
    {
      head: T("Notes tied to mail and events", "ملاحظات مرتبطة بالبريد والأحداث"),
      items: [
        T("In Messages, the note button on a message starts a note tied to it.", "في الرسائل يبدأ زر الملاحظة على الرسالة ملاحظة مرتبطة بها."),
        T("In Calendar, an event has the same button. Those notes are listed on the message or the event.", "وفي التقويم للحدث الزر نفسه. وتظهر هذه الملاحظات على الرسالة أو الحدث."),
      ],
    },
    {
      head: T("Good to know", "للعلم"),
      items: [
        T("If two people edit the same note, the app keeps both: your version and a copy marked with a small split icon.", "إذا عدّل شخصان الملاحظة نفسها يحتفظ التطبيق بالنسختين: نسختك ونسخة عليها أيقونة انقسام صغيرة."),
      ],
    },
  ],
}

const CONTACTS_PAGE: Page = {
  id: "contacts",
  parent: "office",
  title: T("Contacts", "جهات الاتصال"),
  lead: T("The company address books, one list per mailbox.", "دفاتر عناوين الشركة، قائمة لكل بريد."),
  blocks: [
    {
      head: T("Find, add or remove a person", "ابحث عن شخص أو أضفه أو أزله"),
      flow: [
        S("start", "In the top line choose Contacts, then General or Sales", "في السطر العلوي اختر «جهات الاتصال» ثم «عام» أو «المبيعات»"),
        S("ask", "What do you want to do?", "ماذا تريد أن تفعل؟", undefined, undefined, [
          B("find", "بحث", [
            S("end", "Type in the top box to filter by name, email or company", "اكتب في الخانة العلوية للتصفية بالاسم أو البريد أو الشركة"),
          ]),
          B("add", "إضافة", [
            S("step", "Press New contact and type a name and an email", "اضغط «جهة اتصال جديدة» واكتب اسماً وبريداً"),
            S("end", "Press Save", "اضغط «حفظ»"),
          ]),
          B("remove", "إزالة", [
            S("step", "Press Remove contact beside the person", "اضغط «إزالة جهة الاتصال» بجانب الشخص"),
            S("end", "Press Yes, remove: it goes for everyone who shares the book", "اضغط «نعم، أزل»: ويزول عند كل من يشاركه الدفتر"),
          ]),
        ]),
      ],
    },
    {
      head: T("Good to know", "للعلم"),
      items: [
        T("Press Refresh to read the list again.", "اضغط «تحديث» لتقرأ القائمة من جديد."),
        T("The same contacts are suggested while you type in To when writing a message, and in an event's guests.", "تُقترح جهات الاتصال نفسها وأنت تكتب في «إلى» عند كتابة رسالة، وفي مدعوي الحدث."),
        T("An address book can be read-only for you.", "قد يكون دفتر العناوين للقراءة فقط لك."),
      ],
    },
  ],
}

const MEETINGS_PAGE: Page = {
  id: "meetings",
  parent: "office",
  title: T("Meetings", "الاجتماعات"),
  lead: T("A video room from any calendar event.", "غرفة فيديو من أي حدث في التقويم."),
  blocks: [
    {
      head: T("From an event to a note", "من الحدث إلى الملاحظة"),
      flow: [
        S("start", "Write an event in Calendar and turn on Kun meeting", "اكتب حدثاً في التقويم وفعّل «اجتماع كن»"),
        S("step", "Later, open the event and press Join the meeting", "لاحقاً افتح الحدث واضغط «انضم إلى الاجتماع»"),
        S("step", "Your microphone and camera start", "يبدأ الميكروفون والكاميرا"),
        S("step", "Everyone who joins the same event is in the same room", "كل من ينضم إلى الحدث نفسه يكون في الغرفة نفسها"),
        S("end", "Press Leave: a note for the meeting is made and opened", "اضغط «غادر»: تُنشأ ملاحظة للاجتماع وتُفتح"),
      ],
    },
    {
      head: T("In the room", "في الغرفة"),
      items: [
        T("The buttons at the bottom switch Microphone, Camera and Share screen.", "الأزرار في الأسفل تبدّل «الميكروفون» و«الكاميرا» و«شارك الشاشة»."),
        T("The red button, Leave, ends your call.", "الزر الأحمر «غادر» ينهي مكالمتك."),
        T("Copy guest link gives a link to join from a browser.", "«انسخ رابط الضيف» يعطي رابطاً للانضمام من المتصفح."),
      ],
    },
    {
      head: T("Good to know", "للعلم"),
      items: [
        T("On the Messages screen, today's events with a meeting have a Join button.", "في شاشة الرسائل، للأحداث التي فيها اجتماع اليوم زر «انضم»."),
        T("A computer without a camera still joins with its microphone.", "الحاسوب بلا كاميرا ينضم بالميكروفون."),
        T("Everyone who was in the call lands on the same meeting note.", "كل من كان في المكالمة يصل إلى ملاحظة الاجتماع نفسها."),
        T("Meetings open only in the Kun app.", "تُفتح الاجتماعات في تطبيق كن فقط."),
      ],
    },
  ],
}

export const OFFICE: Page[] = [OFFICE_PAGE, MESSAGES_PAGE, CALENDAR_PAGE, NOTES_PAGE, CONTACTS_PAGE, MEETINGS_PAGE]
