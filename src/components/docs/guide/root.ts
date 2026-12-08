// docs/guide/root — the Root folder: the .claude folder and the cloned repos. Written from catalog/{route,home,claude,folder,item,finder}.tsx, files/{browser,preview}.tsx, files/mod.rs and repos/.
import type { Page } from "../config.ts"
import { B, C, S, T } from "../stations/helpers.ts"

const ROOT_PAGE: Page = {
  id: "root",
  title: T("Root", "الجذر"),
  lead: T("Root is your home folder as the agents see it: their folders and your cloned repos.", "الجذر هو مجلدك الرئيسي كما يراه الوكلاء: مجلداتهم ومستودعاتك المستنسخة."),
  blocks: [
    {
      head: T("Inside Root", "داخل الجذر"),
      cards: [
        C("root-claude", "Folder", "Skills, agents, rules, hooks, departments.", "المهارات والوكلاء والقواعد والخطافات والأقسام."),
        C("root-repos", "FolderGit2", "Clone, pull or remove a repository.", "استنسخ مستودعاً أو اسحبه أو احذفه."),
      ],
    },
  ],
}

const CLAUDE_PAGE: Page = {
  id: "root-claude",
  parent: "root",
  title: T(".claude", "مجلد ‎.claude"),
  lead: T("The folder where your agents keep what they read: five folders and three loose files.", "المجلد الذي يحفظ فيه وكلاؤك ما يقرؤونه: خمسة مجلدات وثلاثة ملفات."),
  blocks: [
    {
      head: T("Manage an item", "أدر عنصراً"),
      flow: [
        S("start", "You open Root and press .claude", "تفتح الجذر وتضغط ‎.claude"),
        S("step", "Open one of the five folders", "افتح أحد المجلدات الخمسة"),
        S("step", "Press an item to see its files and version", "اضغط عنصراً لترى ملفاته وإصداره"),
        S("ask", "What does the item need?", "ماذا يحتاج العنصر؟", undefined, undefined, [
          B("missing", "ناقص", [S("end", "Press Install, or Install pack for a department", "اضغط «تثبيت»، أو «تثبيت الحزمة» للقسم")]),
          B("newer", "أحدث", [S("end", "Press Update", "اضغط «تحديث»")]),
          B("on or off", "تشغيل أو إيقاف", [S("end", "Use its switch. Uninstall asks before it removes", "استخدم مفتاحه. و«إزالة» تسأل قبل أن تحذف")]),
        ]),
      ],
    },
    {
      head: T("The five folders", "المجلدات الخمسة"),
      items: [
        T("Skills: what an agent knows how to do.", "المهارات: ما يعرف الوكيل أن يفعله."),
        T("Agents: the helpers that take a task.", "الوكلاء: المساعدون الذين يتولون مهمة."),
        T("Rules: what every agent must follow.", "القواعد: ما يلتزم به كل وكيل."),
        T("Hooks: small scripts that run on an event.", "الخطافات: نصوص صغيرة تعمل عند حدث."),
        T("Departments: the packs of a whole department.", "الأقسام: حزم القسم كاملاً."),
      ],
    },
    {
      head: T("Around the folders", "حول المجلدات"),
      items: [
        T("Root opens as tiles, one folder per agent. Press .claude. The other four open the Agents page.", "يفتح الجذر كمربعات، مجلد لكل وكيل. اضغط ‎.claude. والأربعة الأخرى تفتح صفحة الوكلاء."),
        T("CLAUDE.md, settings.json and .env sit beside the folders. Each opens Config.", "تجاور المجلدات ملفات CLAUDE.md وsettings.json و‎.env. وكل منها يفتح التهيئة."),
      ],
    },
    {
      head: T("Good to know", "جيد أن تعرف"),
      items: [
        T("Only skills, agents and rules have a switch. Hooks and departments have none.", "للمهارات والوكلاء والقواعد مفتاح فقط. أما الخطافات والأقسام فلا مفتاح لها."),
        T("An item marked “Yours” is something you made. The app never deletes it. You can only switch it off.", "العنصر المعلَّم «ملكك» صنعتَه أنت. لا يحذفه التطبيق أبداً. تستطيع إيقافه فقط."),
        T("The Columns button in the corner works like Finder. It previews text up to 1 MB and images up to 5 MB. Reading never changes a file.", "زر «أعمدة» في الزاوية يعمل مثل Finder. يعاين النص حتى 1 ميغابايت والصور حتى 5 ميغابايت. والقراءة لا تغيّر أي ملف."),
        T("Outside the app, Root shows a Get machine button instead.", "خارج التطبيق يعرض الجذر زر «حمّل machine» بدلاً من ذلك."),
      ],
    },
  ],
}

const REPOS_PAGE: Page = {
  id: "root-repos",
  parent: "root",
  title: T("Repos", "المستودعات"),
  lead: T("A Finder over the databayt repositories: clone one, pull it, or remove it from this computer.", "واجهة Finder فوق مستودعات databayt: استنسخ مستودعاً أو اسحبه أو احذفه من هذا الجهاز."),
  blocks: [
    {
      head: T("Removing a clone", "حذف نسخة"),
      flow: [
        S("start", "You press Remove on a cloned repo", "تضغط «حذف» على مستودع مستنسخ"),
        S("step", "The page asks “Remove this clone?”", "تسأل الصفحة «حذف هذه النسخة؟»"),
        S("ask", "Do you press Yes, remove?", "هل تضغط «نعم، احذف»؟", undefined, undefined, [
          B("no", "لا", [S("end", "Nothing changes", "لا يتغير شيء")]),
          B("yes", "نعم", [
            S("ask", "Would it lose work that exists only here?", "هل سيضيع عمل موجود هنا فقط؟", undefined, undefined, [
              B("no", "لا", [S("end", "The clone is removed", "تُحذف النسخة")]),
              B("yes", "نعم", [S("fail", "It stops and lists what would be lost", "يتوقف ويعدّد ما سيضيع")]),
            ]),
          ]),
        ]),
      ],
    },
    {
      head: T("What you do", "ما تفعله"),
      items: [
        T("On the Root tiles, a repo that is not on this computer is dimmed. Press any repo tile to open Repos.", "في مربعات الجذر يظهر المستودع غير الموجود على هذا الجهاز باهتاً. اضغط أي مربع مستودع لتفتح المستودعات."),
        T("Press a repo. Its column shows the branch, how far behind or ahead it is, and clean or uncommitted changes.", "اضغط مستودعاً. يعرض عموده الفرع وكم هو متأخر أو متقدم، ونظيف أو بتغييرات غير محفوظة."),
        T("Clone brings a missing repo here. Pull brings in new work. Open on GitHub opens its page.", "«استنساخ» يجلب المستودع الناقص إلى هنا. و«سحب» يجلب العمل الجديد. و«افتح على GitHub» يفتح صفحته."),
      ],
    },
    {
      head: T("Good to know", "جيد أن تعرف"),
      items: [
        T("Pull only fast-forwards. It never rewrites your work.", "السحب يتقدم فقط. ولا يعيد كتابة عملك أبداً."),
        T("Remove never throws work away: it counts changed files, new files, commits no remote has, and stashes.", "الحذف لا يرمي عملاً أبداً: فهو يعدّ الملفات المعدّلة والجديدة والإيداعات التي لا يملكها أي خادم، والمخابئ (stash)."),
        T("Repos works only inside the app.", "المستودعات تعمل داخل التطبيق فقط."),
      ],
    },
  ],
}

export const ROOT: Page[] = [ROOT_PAGE, CLAUDE_PAGE, REPOS_PAGE]
