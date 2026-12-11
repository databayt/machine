export const EVENT_ASK = "secret://ask"
export const EVENT_DONE = "secret://done"

export const COPY = {
  en: {
    title: "A key is needed",
    from: (agent: string) => `${agent} asks for`,
    value: "Paste the key here",
    env: (name: string) => `For ${name}`,
    note: "It goes straight to your Keychain. The agent never sees it.",
    save: "Save securely",
    decline: "Decline",
    saving: "Saving…",
    failed: "Could not save. Try again or decline.",
  },
  ar: {
    title: "مطلوب مفتاح",
    from: (agent: string) => `${agent} يطلب`,
    value: "ألصق المفتاح هنا",
    env: (name: string) => `للمتغيّر ${name}`,
    note: "يُحفظ مباشرة في سلسلة المفاتيح. لا يراه الوكيل أبداً.",
    save: "حفظ آمن",
    decline: "رفض",
    saving: "جارٍ الحفظ…",
    failed: "تعذّر الحفظ. حاول مجدداً أو ارفض.",
  },
} as const
