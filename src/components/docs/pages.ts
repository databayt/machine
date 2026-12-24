"use client"

// docs/pages — which pages the Finder, the article and the cards read. The guide by default; a host that shows its own
// folder with the same shell (the Wallet) passes its list.
import { createContext, use } from "react"

import { PAGES, type Page } from "./config"

export const PagesContext = createContext<Page[]>(PAGES)
export const usePages = (): Page[] => use(PagesContext)
