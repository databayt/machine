// docs/guide/plugins — the Plugins folder: connecting a plugin and the apps. Written from plugins/{content,card,detail,registry}.tsx and apps/{action,detail,registry}.ts.
import type { Page } from "../config.ts"
import { B, C, S, T } from "../stations/helpers.ts"

const PLUGINS_PAGE: Page = {
  id: "plugins",
  title: T("Plugins", "الإضافات"),
  lead: T("Plugins and apps are what your agents can use for you.", "الإضافات والتطبيقات هي ما يستطيع وكلاؤك استخدامه لأجلك."),
  blocks: [
    {
      head: T("Inside Plugins", "داخل الإضافات"),
      cards: [
        C("plugins-connect", "Plug", "Add a service so the agents can use it.", "أضف خدمة ليستخدمها الوكلاء."),
        C("plugins-apps", "Package", "The programs on this computer, and installing.", "البرامج على هذا الجهاز وتثبيتها."),
      ],
    },
  ],
}

const CONNECT_PAGE: Page = {
  id: "plugins-connect",
  parent: "plugins",
  title: T("Connect a plugin", "ربط إضافة"),
  lead: T("Each plugin is one card. You add it from the card, and the agents can use it from then on.", "كل إضافة بطاقة واحدة. تضيفها من البطاقة، ويستطيع الوكلاء استخدامها من حينها."),
  blocks: [
    {
      head: T("Adding one", "إضافتها"),
      flow: [
        S("start", "Open Plugins and find the card you want", "افتح الإضافات وابحث عن البطاقة التي تريدها"),
        S("step", "Press + on the card", "اضغط + على البطاقة"),
        S("ask", "Can the app add it on this computer?", "هل يستطيع التطبيق إضافتها على هذا الجهاز؟", undefined, undefined, [
          B("yes", "نعم", [S("step", "It is added as a local server", "تُضاف كخادم محلي")]),
          B("no", "لا", [S("step", "The service's own page opens. Connect it there", "تُفتح صفحة الخدمة نفسها. اربطها هناك")]),
        ]),
        S("end", "The card shows as installed once the agents can see it", "تظهر البطاقة مثبّتة حين يراها الوكلاء"),
      ],
    },
    {
      head: T("What you do", "ما تفعله"),
      items: [
        T("The Department filter starts on your department. Choose All to see everything.", "يبدأ مرشح القسم على قسمك. اختر «الكل» لترى كل شيء."),
        T("Press a card to read how to connect it and which words send a request to it.", "اضغط بطاقة لتقرأ كيف تربطها وأي كلمات توجّه الطلب إليها."),
        T("A paid plugin shows “Paid, optional” and its price, with a Set up button. Set up puts the request in the chat box. Nothing runs until you press Send.", "الإضافة المدفوعة تعرض «مدفوع، اختياري» وسعرها مع زر «إعداد». يضع الإعداد الطلب في مربع المحادثة. ولا يعمل شيء حتى تضغط إرسال."),
      ],
    },
    {
      head: T("Good to know", "جيد أن تعرف"),
      items: [
        T("On an installed card, press … for Remove and a link to the service's page. Remove appears only for servers added on this computer.", "على بطاقة مثبّتة اضغط … لتجد «أزل» ورابط صفحة الخدمة. يظهر «أزل» فقط للخوادم المضافة على هذا الجهاز."),
        T("Adding and removing work only inside the app. On the web the + opens the service's page.", "الإضافة والإزالة تعملان داخل التطبيق فقط. وعلى الويب يفتح + صفحة الخدمة."),
      ],
    },
  ],
}

const APPS_PAGE: Page = {
  id: "plugins-apps",
  parent: "plugins",
  title: T("Apps", "التطبيقات"),
  lead: T("Apps are the programs your agents need on this computer, one card each, below the plugins.", "التطبيقات هي البرامج التي يحتاجها وكلاؤك على هذا الجهاز، بطاقة لكل منها، تحت الإضافات."),
  blocks: [
    {
      head: T("Installing and signing in", "التثبيت وتسجيل الدخول"),
      flow: [
        S("start", "Open Plugins and find the app under the plugins", "افتح الإضافات وابحث عن التطبيق تحت الإضافات"),
        S("step", "Press + on an app that is not installed", "اضغط + على تطبيق غير مثبّت"),
        S("step", "The app installs on this computer", "يُثبَّت التطبيق على هذا الجهاز"),
        S("ask", "Does the app need you to sign in?", "هل يحتاج التطبيق إلى تسجيل دخولك؟", undefined, undefined, [
          B("no", "لا", [S("end", "The card shows Installed", "تعرض البطاقة «مثبّت»")]),
          B("yes", "نعم", [
            S("step", "A Sign in button appears on the card", "يظهر زر «سجّل الدخول» على البطاقة"),
            S("end", "Press it and finish the sign-in it opens", "اضغطه وأكمل تسجيل الدخول الذي يفتح"),
          ]),
        ]),
      ],
    },
    {
      head: T("What you do", "ما تفعله"),
      items: [
        T("The Apps section follows the same Department filter as the plugins.", "قسم «التطبيقات» يتبع مرشح القسم نفسه الذي تتبعه الإضافات."),
        T("Press a card to see whether the app is installed and what the last check said.", "اضغط بطاقة لترى هل التطبيق مثبّت وماذا قال آخر فحص."),
        T("To remove an app, press … and Uninstall.", "لإزالة تطبيق اضغط … ثم «أزل التثبيت»."),
      ],
    },
    {
      head: T("Good to know", "جيد أن تعرف"),
      items: [
        T("The apps are the foundation, agents and tools steps of the readiness check. Setup lists the other steps.", "التطبيقات هي خطوات الأساس والوكلاء والأدوات من فحص الجاهزية. ويعرض الإعداد بقية الخطوات."),
        T("An app that does not apply to this system or role is not listed.", "التطبيق الذي لا ينطبق على هذا النظام أو الدور لا يُعرض."),
        T("Only Codex, Hermes and opencode show Sign in on their card today.", "فقط Codex وHermes وopencode يعرض كل منها زر الدخول على بطاقته اليوم."),
      ],
    },
  ],
}

export const PLUGINS: Page[] = [PLUGINS_PAGE, CONNECT_PAGE, APPS_PAGE]
