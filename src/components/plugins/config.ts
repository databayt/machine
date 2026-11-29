// plugins page — every string the page shows, ar + en.
import type { Copy } from "../chat/config.ts"

export const copy = {
  title: { en: "Plugins", ar: "الإضافات" },
  all: { en: "All", ar: "الكل" },
  top: { en: "Top", ar: "الأبرز" },
  add: { en: "Add", ar: "أضف" },
  remove: { en: "Remove", ar: "أزل" },
  manage: { en: "Manage", ar: "إدارة" },
  more: { en: "More for", ar: "خيارات" },
  open: { en: "Open", ar: "افتح" },
  empty: { en: "Nothing matches.", ar: "لا نتائج مطابقة." },
  notFound: { en: "Not found.", ar: "غير موجود." },
  keywords: { en: "Say any of these and the prompt routes here", ar: "اذكر أياً منها فيتجه الطلب إلى هنا" },
  howToConnect: { en: "How to connect", ar: "كيف تتصل" },
  mcpNames: { en: "MCP names", ar: "أسماء MCP" },
  department: { en: "Department", ar: "القسم" },
  needsDecision: { en: "Paid, optional", ar: "مدفوع، اختياري" },
  setUp: { en: "Set up", ar: "إعداد" },
  everyone: { en: "Everyone", ar: "للجميع" },
} satisfies Record<string, Copy>
