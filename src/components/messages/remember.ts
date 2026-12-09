// messages — what the page remembers between visits, in localStorage: the mailbox pill and the repo filter. Never in Settings.

export const BOX_KEY = "kun.mail.box"
export const REPO_KEY = "kun.mail.repo"
export const remembered = (key: string): string => {
  try {
    return localStorage.getItem(key) || "all"
  } catch {
    return "all"
  }
}
export const remember = (key: string, value: string) => {
  try {
    if (value !== "all") localStorage.setItem(key, value)
    else localStorage.removeItem(key)
  } catch {
    // private mode: the pick lasts until the page closes
  }
}
