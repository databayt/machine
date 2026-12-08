// docs/guide/issues: the Issues folder: taking an issue, and replying to one.
// Written from menu/home.tsx, menu/banner.tsx, menu/for-issue.tsx, menu/issue-line.ts, tasks/issues-view.tsx and tasks/rust (ghissues.rs).
import type { Page } from "../config.ts"
import { B, S, T } from "../stations/helpers.ts"

const ISSUES_PAGE: Page = {
  id: "issues",
  title: T("Issues", "المهام"),
  lead: T("The work waiting for you, one issue at a time.", "العمل الذي ينتظرك، مهمة بعد مهمة."),
  blocks: [
    {
      head: T("The pages", "الصفحات"),
      items: [
        T("Take an issue: read it, take it, and send it to an agent.", "خذ مهمة: اقرأها وخذها وأرسلها إلى وكيل."),
        T("Reply to an issue: write a comment on GitHub, or hand it to someone.", "الرد على مهمة: اكتب تعليقاً على GitHub أو أسندها إلى شخص."),
      ],
    },
  ],
}

const ISSUE_PAGE: Page = {
  id: "issue",
  parent: "issues",
  title: T("Take an issue", "خذ مهمة"),
  lead: T("Issues shows the newest issue for your department and repo, one card at a time.", "تعرض المهام أحدث مهمة لقسمك ومستودعك، بطاقة بطاقة."),
  blocks: [
    {
      head: T("From a card to the work", "من البطاقة إلى العمل"),
      flow: [
        S("start", "Open Issues and read the card", "افتح المهام واقرأ البطاقة"),
        S("ask", "Do you want to read it on GitHub first?", "هل تريد قراءتها على GitHub أولاً؟", undefined, undefined, [
          B("yes", "نعم", [S("input", "Press Open to see it in your browser", "اضغط «افتح» لتراها في المتصفح")]),
          B("no", "لا", [S("input", "Use the arrows to move to another issue", "استخدم الأسهم للانتقال إلى مهمة أخرى")]),
        ]),
        S("input", "Press Take. The issue is assigned to you on GitHub", "اضغط «خذها». تُسند المهمة إليك على GitHub"),
        S("end", "The chat opens with the issue already written. Send it", "تفتح المحادثة والمهمة مكتوبة فيها. أرسلها"),
      ],
    },
    {
      head: T("On the card", "على البطاقة"),
      items: [
        T("Click the title and the chat opens with the issue written in it.", "اضغط على العنوان فتفتح المحادثة والمهمة مكتوبة فيها."),
        T("Once the issue is yours, Take becomes Continue.", "حين تصير المهمة لك يتحول «خذها» إلى «تابع»."),
        T("Under the card, For this issue shows the plan, who does it, linked issues and what is useful here.", "تحت البطاقة، «لهذه المسألة» تعرض الخطة ومن ينفّذها والمسائل المرتبطة وما يفيد هنا."),
        T("Press a step of the plan and the chat opens for only that step.", "اضغط خطوة من الخطة فتفتح المحادثة لهذه الخطوة وحدها."),
        T("Split into steps asks Kun to cut a big issue into smaller ones.", "«قسّمها إلى خطوات» يطلب من كن تقطيع مهمة كبيرة إلى أجزاء أصغر."),
      ],
    },
    {
      head: T("Good to know", "جيد أن تعرف"),
      items: [
        T("The list comes from GitHub through gh, so gh must be signed in.", "تأتي القائمة من GitHub عبر gh، فيجب أن يكون gh مسجّلاً."),
        T("The card holds at most eight issues. Department and repo come from Settings, with no filter on the page.", "تحمل البطاقة ثماني مهام على الأكثر. القسم والمستودع من الإعدادات، ولا مرشّح في الصفحة."),
        T("If Take cannot reach GitHub, the chat still opens.", "إن تعذّر على «خذها» الوصول إلى GitHub فتفتح المحادثة مع ذلك."),
      ],
    },
  ],
}

const REPLY_PAGE: Page = {
  id: "issues-reply",
  parent: "issues",
  title: T("Reply to an issue", "الرد على مهمة"),
  lead: T("Reply writes a comment on the issue on GitHub, in your name.", "«ردّ» يكتب تعليقاً على المهمة في GitHub باسمك."),
  blocks: [
    {
      head: T("Where to find it", "أين تجده"),
      items: [
        T("Open the gear beside the chat box and choose the Issues tab, when your department has one.", "افتح الترس بجانب مربع المحادثة واختر تبويب المهام، إن كان لقسمك تبويب."),
        T("Each row has a ⋯ menu with Open on GitHub, Assign and Reply.", "لكل صف قائمة ⋯ فيها «افتح على GitHub» و«أسند» و«ردّ»."),
        T("The filters All, Mine and Free narrow the list. A free row has Take, and one that is yours has Continue.", "المرشّحات «الكل» و«مسائلي» و«غير مسندة» تضيّق القائمة. في الصف غير المسند «خذها»، وفي صفك «تابع»."),
      ],
    },
    {
      head: T("Write a reply", "اكتب رداً"),
      flow: [
        S("start", "Open ⋯ and press Reply", "افتح ⋯ واضغط «ردّ»"),
        S("input", "Write your comment in the box", "اكتب تعليقك في المربع"),
        S("ask", "Ready to post?", "هل أنت جاهز للنشر؟", undefined, undefined, [
          B("no", "لا", [S("end", "Press Cancel. Nothing is posted", "اضغط «إلغاء». لا يُنشر شيء")]),
          B("yes", "نعم", [S("end", "Press Send. The comment appears on the GitHub issue", "اضغط «أرسل». يظهر التعليق في مهمة GitHub")]),
        ]),
      ],
    },
    {
      head: T("Limits", "الحدود"),
      items: [
        T("Reply only comments. The app has no button that closes an issue.", "«ردّ» يعلّق فقط. وليس في التطبيق زر يغلق مهمة."),
        T("Closing happens on GitHub, or when the work is accepted outside the app.", "يتم الإغلاق في GitHub، أو حين يُقبل العمل خارج التطبيق."),
        T("Assign, in the same menu, hands the issue to one of the people GitHub lists for the repo.", "«أسند» في القائمة نفسها يعطي المهمة لأحد الأشخاص الذين يعرضهم GitHub للمستودع."),
        T("If GitHub refuses the comment, the error shows under the box and nothing is posted.", "إن رفض GitHub التعليق ظهر الخطأ تحت المربع ولا يُنشر شيء."),
      ],
    },
  ],
}

export const ISSUES: Page[] = [ISSUES_PAGE, ISSUE_PAGE, REPLY_PAGE]
