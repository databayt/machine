// docs/stations/department/video - the Video folder: its four parts, the film line, the work orders and the loose requests.
// Written from kun/departments/video/pack.json, its formulas and the produce skill.
import type { Page } from "../../config.ts"
import { C, T } from "../helpers.ts"
import { ID } from "./video-phrases.ts"
import { VIDEO_EDIT } from "./video-edit.ts"
import { VIDEO_LOOSE } from "./video-loose.ts"
import { VIDEO_PRODUCTION } from "./video-production.ts"
import { VIDEO_SCRIPT } from "./video-script.ts"

export const VIDEO: Page[] = [
  {
    id: ID,
    parent: "order-department",
    title: T("Video", "الفيديو"),
    lead: T(
      "Video records, edits and generates films, reels and demos, and checks them before anything goes out.",
      "الفيديو يسجّل الأفلام والريلز والعروض ويحرّرها ويولّدها، ويفحصها قبل أن يخرج أي شيء.",
    ),
    blocks: [
      {
        head: T("Inside Video", "داخل الفيديو"),
        cards: [
          C(`${ID}-production`, "Film", "Plan, run and follow a whole film.", "خطّط لفيلم كامل ونفّذه وتابعه."),
          C(`${ID}-voiceover`, "Mic", "The narration of a film.", "التعليق الصوتي للفيلم."),
          C(`${ID}-script`, "ScrollText", "Research, brief, script and shot list, before any heavy stage.", "البحث والملخص والسكربت وقائمة اللقطات، قبل أي مرحلة ثقيلة."),
          C(`${ID}-edit`, "Scissors", "Cut, caption, render and animate.", "قص وترجمة وإخراج ورسوم متحركة."),
          C(`${ID}-capture`, "Video", "Real footage of the product.", "لقطات حقيقية من المنتج."),
          C(`${ID}-line`, "Route", "How one film goes, gate by gate.", "كيف يمضي فيلم، بوابة بوابة."),
          C(`${ID}-orders`, "ClipboardCheck", "Work orders for a teammate.", "أوامر عمل لزميل."),
          C(`${ID}-stage`, "MessageSquare", "Talk through one stage of a film.", "ناقش مرحلة واحدة من فيلم."),
          C(`${ID}-tools`, "Wrench", "Are the video tools ready?", "هل أدوات الفيديو جاهزة؟"),
          C(`${ID}-pickup`, "Inbox", "Do a work order given to you.", "نفّذ أمر عمل أُسند إليك."),
        ],
      },
      {
        head: T("Always true here", "ما يسري هنا دائماً"),
        items: [
          T("Claims come only from real captures. Generated scenes are marked as illustrative.", "الادعاءات من لقطات حقيقية فقط. والمشاهد المولّدة تُعلَّم بأنها توضيحية."),
          T("No real student or parent data appears. The brand name is the one the viewer sees.", "لا تظهر بيانات طالب أو ولي أمر حقيقية. واسم العلامة هو ما يراه المشاهد."),
          T("It stops at every human gate: script, look, version and publish. It never approves.", "يتوقف عند كل بوابة بشرية: السكربت والشكل والنسخة والنشر. ولا يعتمد أبداً."),
          T("A banned or wrong file name is never written, not even to say it is banned.", "لا يُكتب اسم ملف محظور أو خاطئ أبداً، ولا حتى للقول إنه محظور."),
        ],
      },
      {
        head: T("Where it works", "أين يعمل"),
        items: [
          T("Repos: kun, hogwarts and mkan.", "المستودعات: kun وhogwarts وmkan."),
          T("Its data is its own: when Claude is unavailable, another agent may take over.", "بياناته ملكه: وحين لا يتوفر Claude قد يتولاه وكيل آخر."),
        ],
      },
    ],
  },

  ...VIDEO_PRODUCTION,
  ...VIDEO_SCRIPT,
  ...VIDEO_EDIT,
  ...VIDEO_LOOSE,
]
