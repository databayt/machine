// terminal — the look of the terminal window: the header colours, the font, and the light xterm theme.

/** JetBrains' Terminal tool window, measured off its screenshot. */
export const HEADER_BG = "#f7f8fa"
export const HEADER_BORDER = "#ebecf0"
export const ACCENT = "#3574f0"
export const MUTED = "#6c707e"
export const FONT = '"JetBrains Mono Variable", "JetBrains Mono", ui-monospace, "SF Mono", Menlo, monospace'

/** Light theme. Every ANSI colour is set, not just the background: the defaults (yellow, white,
 *  bright cyan…) are made for dark and vanish on white, and the agents colour a lot. */
export const LIGHT = {
  background: "#ffffff",
  foreground: "#1f2328",
  cursor: "#1f2328",
  cursorAccent: "#ffffff",
  selectionBackground: "#0969da33",
  black: "#24292f",
  red: "#cf222e",
  green: "#116329",
  yellow: "#7d4e00",
  blue: "#0969da",
  magenta: "#8250df",
  cyan: "#1b7c83",
  white: "#6e7781",
  brightBlack: "#57606a",
  brightRed: "#a40e26",
  brightGreen: "#1a7f37",
  brightYellow: "#633c01",
  brightBlue: "#218bff",
  brightMagenta: "#a475f9",
  brightCyan: "#3192aa",
  brightWhite: "#8c959f",
  // shadcn ScrollArea thumb: bg-border (oklch 0.922 0 0 ≈ #e5e5e5), a step darker on hover/drag.
  scrollbarSliderBackground: "#e5e5e5",
  scrollbarSliderHoverBackground: "#d4d4d4",
  scrollbarSliderActiveBackground: "#a3a3a3",
}
