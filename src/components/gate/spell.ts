// gate — live spelling, split by what it does: spell-terms.ts (the known terms), spell-fix.ts (autocorrect, autocomplete),
// spell-detect.ts (the terms a text names, the voice-edit diff). This file keeps the old path.
export * from "./spell-terms.ts"
export * from "./spell-fix.ts"
export * from "./spell-detect.ts"
// Named here too: the station docs cite these two by this path.
export { fixWord } from "./spell-fix.ts"
export { detectTerms } from "./spell-detect.ts"
