// docs/stations/net-scene — the departments, their parts and repos, and a few blocks, for the selects over the chat network. The real
// lists are kun's packs; net-pure.test.ts holds this copy to gate/packs.fixture.json.
import type { Text } from "../config.ts"
import { T } from "./helpers.ts"

export interface Dept {
  id: string
  title: Text
  /** Its work is private: it runs on your own Claude or not at all. */
  priv: boolean
  subs: { id: string; title: Text }[]
  repos: string[]
}

const sub = (id: string, en: string, ar: string) => ({ id, title: T(en, ar) })

export const DEPTS: Dept[] = [
  { id: "tech", title: T("Technology", "التقنية"), priv: true, repos: ["kun", "hogwarts", "codebase", "mkan"], subs: [sub("web", "Web", "الويب"), sub("mobile", "Mobile", "الجوال"), sub("infra", "Infrastructure", "البنية التحتية"), sub("desktop", "Desktop", "تطبيق سطح المكتب"), sub("quality", "Quality", "ضمان الجودة")] },
  { id: "business", title: T("Business", "الأعمال"), priv: true, repos: ["kun"], subs: [sub("vision", "Vision", "الرؤية"), sub("rhythm", "Rhythm", "الإيقاع"), sub("finance", "Finance", "المالية")] },
  { id: "sales", title: T("Sales", "المبيعات"), priv: true, repos: ["kun", "hogwarts", "mkan"], subs: [sub("leads", "Leads", "العملاء المحتملون"), sub("outreach", "Outreach", "التواصل"), sub("chat", "Chat", "المحادثات"), sub("deals", "Deals", "الصفقات"), sub("payments", "Payments", "التحصيل"), sub("jobs", "Opportunities", "الفرص")] },
  { id: "marketing", title: T("Marketing", "التسويق"), priv: false, repos: ["kun", "hogwarts", "mkan"], subs: [sub("social", "Social", "السوشيال ميديا"), sub("content", "Content", "المحتوى"), sub("brand", "Brand", "الهوية"), sub("campaigns", "Campaigns", "الحملات")] },
  { id: "support", title: T("Support", "الدعم"), priv: true, repos: ["hogwarts", "kun", "mkan"], subs: [sub("desk", "Support desk", "مكتب الدعم"), sub("knowledge", "Knowledge", "المعرفة"), sub("incidents", "Incidents", "الحوادث"), sub("success", "Success", "نجاح العملاء")] },
  { id: "rnd", title: T("R&D", "البحث والتطوير"), priv: false, repos: ["kun", "catalog", "codebase"], subs: [sub("research", "Research", "البحث"), sub("product", "Product", "المنتج"), sub("benchmark", "Benchmark", "القياس"), sub("curriculum", "Curriculum", "المناهج")] },
  { id: "video", title: T("Video", "الفيديو"), priv: false, repos: ["kun", "hogwarts", "mkan"], subs: [sub("production", "Production", "الإنتاج"), sub("script", "Script", "السكربت"), sub("voiceover", "Voiceover", "التعليق الصوتي"), sub("edit", "Editing", "المونتاج"), sub("capture", "Capture", "التصوير")] },
  { id: "image", title: T("Image", "الصور"), priv: false, repos: ["kun", "hogwarts", "mkan"], subs: [sub("graphics", "Graphic design", "التصميم الجرافيكي"), sub("screenshots", "Screenshots", "لقطات الشاشة")] },
]

/** Some blocks of a repo, to try the select with. The home screen reads the whole list from the repo itself. */
export const BLOCKS: Record<string, string[]> = {
  hogwarts: ["admission", "attendance", "exams", "finance", "grades", "library", "timetable"],
  mkan: ["booking", "hosting", "listings", "onboarding"],
}

export const deptOf = (id: string): Dept => DEPTS.find((d) => d.id === id) ?? DEPTS[0]!
