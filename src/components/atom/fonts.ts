import { Bricolage_Grotesque, Geist_Mono as FontMono, Geist as FontSans, IBM_Plex_Sans_Arabic, Rubik } from "next/font/google"

import { cn } from "@/lib/utils"

export const fontSans = FontSans({ subsets: ["latin"], variable: "--font-sans" })

export const fontMono = FontMono({ subsets: ["latin"], variable: "--font-mono", weight: ["400"] })

// Rubik carries the Arabic script.
export const fontRubik = Rubik({
  subsets: ["latin", "arabic"],
  weight: ["300", "400", "500", "600", "700"],
  variable: "--font-rubik",
  display: "swap",
})

// The home greeting's face, as the seek agent's welcome: Bricolage Grotesque, IBM Plex Sans Arabic for Arabic.
export const fontBricolage = Bricolage_Grotesque({ subsets: ["latin"], variable: "--font-bricolage", display: "swap" })

export const fontPlexArabic = IBM_Plex_Sans_Arabic({
  subsets: ["arabic"],
  weight: ["700"],
  variable: "--font-plex-arabic",
  display: "swap",
})

export const fontVariables = cn(
  fontSans.variable,
  fontMono.variable,
  fontRubik.variable,
  fontBricolage.variable,
  fontPlexArabic.variable,
)
