// docs/guide/wallet/share — what a person is owed, and the rules that keep it fair.
import type { Page } from "../../config.ts"
import { B, S, T } from "../../stations/helpers.ts"

const OWED_PAGE: Page = {
  id: "wallet-owed",
  parent: "wallet",
  title: T("Share", "الحصة"),
  heading: T("What you are owed", "ما تستحقه"),
  lead: T(
    "Up to your salary, your share comes from the equal rounds. Above every salary, it follows your points.",
    "حتى راتبك تأتي حصتك من الجولات المتساوية. وفوق كل الرواتب تتبع حصتك نقاطك.",
  ),
  blocks: [
    {
      head: T("Where your money comes from", "من أين يأتي مالك"),
      flow: [
        S("start", "A month closes and its money is counted", "ينتهي الشهر ويُحسب ماله"),
        S("ask", "Is every salary met?", "هل اكتملت كل الرواتب؟", undefined, undefined, [
          B("not yet", "ليس بعد", [S("end", "You get your part of the equal rounds, up to your salary", "تأخذ نصيبك من الجولات المتساوية حتى راتبك")]),
          B("yes", "نعم", [
            S("step", "You get your salary", "تأخذ راتبك"),
            S("end", "You also get your points over everyone's points, times what is left", "وتأخذ أيضاً نقاطك على نقاط الجميع مضروبة في ما تبقّى"),
          ]),
        ]),
      ],
    },
    { head: T("Your points now", "نقاطك الآن"), live: "owed" },
    {
      head: T("Good to know", "للعلم"),
      items: [
        T("No one is shown an invented amount. No money has been shared yet, so you see points and a percentage.", "لا يُعرض لأحد مبلغ مختلق. لم يُقسَم مال بعد، فترى النقاط والنسبة فقط."),
        T("Salaries are private. They are kept on the owner's computer and never on GitHub.", "الرواتب خاصة. تُحفظ على حاسوب المالك ولا توضع على GitHub أبداً."),
        T("The rule can only pay a salary that is written down. Make sure yours is.", "لا تدفع القاعدة إلا راتباً مكتوباً. تأكد أن راتبك مكتوب."),
      ],
    },
  ],
}

const FAIR_PAGE: Page = {
  id: "wallet-fair",
  parent: "wallet",
  title: T("Fairness", "العدالة"),
  lead: T("Four rules that keep the money fair and the rules in the open.", "أربع قواعد تبقي المال عادلاً والقواعد في العلن."),
  blocks: [
    {
      head: T("The rules, step by step", "القواعد خطوة خطوة"),
      flow: [
        S("start", "A task is planned", "تُخطَّط مهمة"),
        S("step", "The company sets the task's points first", "تحدّد الشركة نقاط المهمة أولاً"),
        S("step", "Points, weights and the ledger are open to every member", "النقاط والأوزان والسجلّ مفتوحة لكل عضو"),
        S("step", "A rule changes only in the open, for later work only", "لا تتغيّر قاعدة إلا علناً، ولعمل لاحق فقط"),
        S("ask", "Do you disagree with a result?", "هل تختلف مع نتيجة؟", undefined, undefined, [
          B("no", "لا", [S("end", "Nothing more to do", "لا شيء آخر تفعله")]),
          B("yes", "نعم", [
            S("step", "Open an issue on the task", "افتح قضية على المهمة"),
            S("step", "The reply is on GitHub, in writing, with the reason", "الردّ على GitHub مكتوباً مع السبب"),
            S("end", "A fix is a new ledger line, never an edit to an old one", "التصحيح سطر جديد في السجلّ، لا تعديل لسطر قديم"),
          ]),
        ]),
      ],
    },
    {
      head: T("Good to know", "للعلم"),
      items: [
        T("The company sets the rate of a task before the work starts. A person cannot raise their own rate.", "تحدّد الشركة نقاط المهمة قبل بدء العمل. لا يرفع أحد نقاطه بنفسه."),
        T("What you can see about someone else is what they can see about you.", "ما تراه عن غيرك يراه غيرك عنك."),
      ],
    },
  ],
}

export const OWED = OWED_PAGE
export const FAIR = FAIR_PAGE
