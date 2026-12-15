// docs/guide/issues: the Issues folder: taking an issue, and replying to one.
// Written from menu/home.tsx, menu/banner.tsx, menu/for-issue.tsx, menu/issue-line.ts, tasks/issues-view.tsx and tasks/rust (ghissues.rs).
import type { Page } from "../config.ts"
import { B, C, S, T } from "../stations/helpers.ts"

const ISSUES_PAGE: Page = {
  id: "issues",
  title: T("Issues", "المهام"),
  lead: T("The work waiting for you, one issue at a time.", "العمل الذي ينتظرك، مهمة بعد مهمة."),
  blocks: [
    {
      head: T("Inside Issues", "داخل المهام"),
      cards: [
        C("issue", "ListChecks", "Read it, take it, send it to an agent.", "اقرأها وخذها وأرسلها إلى وكيل."),
        C("issues-reply", "MessageSquareReply", "Comment on GitHub, or hand it to someone.", "علّق على GitHub أو أسندها إلى شخص."),
      ],
    },
  ],
}

const ISSUE_PAGE: Page = {
  id: "issue",
  parent: "issues",
  title: T("Take", "الأخذ"),
  lead: T("Issues shows the newest issue for your department and repo, one card at a time.", "تعرض المهام أحدث مهمة لقسمك ومستودعك، بطاقة بطاقة."),
  blocks: [
    {
      head: T("From a card to the work", "من البطاقة إلى العمل"),
      flow: [
        S("start", "Open Issues and read the card", "افتح المهام واقرأ البطاقة"),
        S("ask", "Do you want to read it on GitHub first?", "هل تريد قراءتها على GitHub أولاً؟", undefined, undefined, [
          B("yes", "نعم", [S("step", "Press Open to see it in your browser", "اضغط «افتح» لتراها في المتصفح")]),
          B("no", "لا", [S("step", "Use the arrows to pick the issue you want", "استخدم الأسهم لتختار المهمة التي تريدها")]),
        ]),
        S("step", "Press Take. The issue is assigned to you on GitHub", "اضغط «خذها». تُسند المهمة إليك على GitHub"),
        S("end", "The chat opens with the issue already written. Send it", "تفتح المحادثة والمهمة مكتوبة فيها. أرسلها"),
      ],
    },
    {
      head: T("On the card", "على البطاقة"),
      items: [
        T("Click the title and the chat opens with the issue written in it.", "اضغط على العنوان فتفتح المحادثة والمهمة مكتوبة فيها."),
        T("Queue issues, at the end of the side column, lists what waits on you. Press an issue and it opens there as on GitHub, with a box to comment.", "«مهام الطابور» في آخر العمود الجانبي تعرض ما ينتظرك. اضغط مهمة فتُفتح هناك كما على GitHub، ومعها مربع للتعليق."),
        T("The issue's labels are on the card, under the title.", "وسوم المهمة على البطاقة، تحت العنوان."),
        T("Once the issue is yours, Take becomes Continue.", "حين تصير المهمة لك يتحول «خذها» إلى «تابع»."),
        T("Under the card, For this issue shows the definition of work done, who does it, linked issues and what is useful here.", "تحت البطاقة، «لهذه المسألة» تعرض تعريف اكتمال العمل ومن ينفّذها والمسائل المرتبطة وما يفيد هنا."),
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
  title: T("Reply", "الرد"),
  lead: T("Reply writes a comment on the issue on GitHub, in your name.", "«ردّ» يكتب تعليقاً على المهمة في GitHub باسمك."),
  blocks: [
    {
      head: T("Write a reply", "اكتب رداً"),
      flow: [
        S("start", "Open the gear beside the chat box", "افتح الترس بجانب مربع المحادثة"),
        S("step", "Choose the Issues tab, if your department has one", "اختر تبويب المهام، إن كان لقسمك تبويب"),
        S("step", "On a row, open ⋯ and press Reply", "على صف، افتح ⋯ واضغط «ردّ»"),
        S("step", "Write your comment in the box", "اكتب تعليقك في المربع"),
        S("ask", "Ready to post?", "هل أنت جاهز للنشر؟", undefined, undefined, [
          B("no", "لا", [S("end", "Press Cancel. Nothing is posted", "اضغط «إلغاء». لا يُنشر شيء")]),
          B("yes", "نعم", [S("end", "Press Send. The comment appears on the GitHub issue", "اضغط «أرسل». يظهر التعليق في مهمة GitHub")]),
        ]),
      ],
    },
    {
      head: T("On the list", "في القائمة"),
      items: [
        T("The filters All, Mine and Free show when the list holds more than one kind of issue.", "تظهر المرشّحات «الكل» و«مسائلي» و«غير مسندة» حين تضم القائمة أكثر من نوع من المهام."),
        T("A free row has Take, and one that is yours has Continue.", "في الصف غير المسند «خذها»، وفي صفك «تابع»."),
        T("The same ⋯ menu has Open on GitHub and Assign. Assign hands the issue to one of the people GitHub lists for the repo.", "في القائمة ⋯ نفسها «افتح على GitHub» و«أسند». و«أسند» يعطي المهمة لأحد الأشخاص الذين يعرضهم GitHub للمستودع."),
      ],
    },
    {
      head: T("Limits", "الحدود"),
      items: [
        T("Reply only comments. The app has no button that closes an issue.", "«ردّ» يعلّق فقط. وليس في التطبيق زر يغلق مهمة."),
        T("Closing happens on GitHub, or when the work is accepted outside the app.", "يتم الإغلاق في GitHub، أو حين يُقبل العمل خارج التطبيق."),
        T("If GitHub refuses the comment, the error shows under the box and nothing is posted.", "إن رفض GitHub التعليق ظهر الخطأ تحت المربع ولا يُنشر شيء."),
      ],
    },
  ],
}

export const ISSUES: Page[] = [ISSUES_PAGE, ISSUE_PAGE, REPLY_PAGE]
