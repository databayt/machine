// docs/guide/wallet — the Wallet folder, one copy for two screens: Docs lists it, and the Wallet (route /mathematics) opens it as its own
// Finder with the live widgets drawn in the `live` places.
import type { Page } from "../../config.ts"
import { C, T } from "../../stations/helpers.ts"
import { COMPASSION } from "./compassion.ts"
import { COIN, CONTRACT } from "./contract.ts"
import { MODEL } from "./model.ts"
import { REFS } from "./refs.ts"
import { FAIR, OWED } from "./share.ts"
import { WORK } from "./work.ts"

const WALLET_PAGE: Page = {
  id: "wallet",
  title: T("Wallet", "المحفظة"),
  lead: T("How we record work and share what it earns. The model is in progress, and everything about it is in the open.", "كيف نسجّل العمل ونقسم ما يكسبه. النموذج قيد الإعداد، وكل ما فيه معلن."),
  blocks: [
    {
      head: T("Inside Wallet", "داخل المحفظة"),
      cards: [
        C("wallet-model", "Workflow", "In progress: the whole model as one chain.", "قيد الإعداد: النموذج كله كسلسلة واحدة."),
        C("wallet-compassion", "Handshake", "Equal parts until every salary is met.", "أنصبة متساوية حتى تكتمل كل الرواتب."),
        C("wallet-work", "ListChecks", "Every work is an issue, scored in the open.", "كل عمل قضية تُحتسب في العلن."),
        C("wallet-owed", "HandCoins", "What you are owed, and why.", "ما تستحقه، ولماذا."),
        C("wallet-coin", "Coins", "One accepted point is one coin.", "كل نقطة مقبولة عملة."),
        C("wallet-contract", "FileSignature", "The smart contract, written and not running yet.", "العقد الذكي، مكتوب ولم يعمل بعد."),
        C("wallet-fair", "Scale", "Who decides, disputes and what is visible.", "من يقرّر والخلافات وما هو مرئي."),
        C("wallet-refs", "Library", "The books and people behind it.", "الكتب والأشخاص وراءه."),
      ],
    },
  ],
}

export const WALLET: Page[] = [WALLET_PAGE, MODEL, COMPASSION, ...WORK, OWED, COIN, CONTRACT, FAIR, REFS]
