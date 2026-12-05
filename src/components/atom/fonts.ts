import { Bricolage_Grotesque, Geist_Mono as FontMono, Geist as FontSans, IBM_Plex_Sans_Arabic, Inter, Rubik, Space_Grotesk } from "next/font/google"

import { cn } from "@/lib/utils"

export const fontSans = FontSans({ subsets: ["latin"], variable: "--font-sans" })

// Code and ids only (request cards, turns, install, terminal): never in the first paint, so loaded when used.
export const fontMono = FontMono({ subsets: ["latin"], variable: "--font-mono", weight: ["400"], preload: false })

// Rubik carries the Arabic script.
export const fontRubik = Rubik({
  subsets: ["latin", "arabic"],
  weight: ["300", "400", "500", "600", "700"],
  variable: "--font-rubik",
  display: "swap",
  // Only the docs' Arabic fallback: nothing on the home's first paint, so it loads when the docs ask.
  preload: false,
})

// The home greeting's face, as the seek agent's welcome: Bricolage Grotesque, IBM Plex Sans Arabic for Arabic.
export const fontBricolage = Bricolage_Grotesque({ subsets: ["latin"], variable: "--font-bricolage", display: "swap" })

export const fontPlexArabic = IBM_Plex_Sans_Arabic({
  subsets: ["arabic"],
  weight: ["700"],
  variable: "--font-plex-arabic",
  display: "swap",
})

// The docs face, as the order-chain artifact: Space Grotesk for titles and figures, Inter for text. Docs only, so not preloaded.
export const fontGrotesk = Space_Grotesk({ subsets: ["latin"], weight: ["500", "600", "700"], variable: "--font-grotesk", display: "swap", preload: false })

export const fontInter = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap", preload: false })

export const fontVariables = cn(
  fontSans.variable,
  fontMono.variable,
  fontRubik.variable,
  fontBricolage.variable,
  fontPlexArabic.variable,
  fontGrotesk.variable,
  fontInter.variable,
)
