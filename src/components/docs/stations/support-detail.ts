// docs/stations/support-detail — what the dialog of each card of the Support line tells, one record per page (support-chart*.ts).
// Keyed by the card's English text (unique in its page); pure.test.ts checks that every card has an entry and none is left over.
import { DIAGNOSE_DETAIL, DRAFT_DETAIL, SEND_DETAIL } from "./support-detail-back.ts"
import { KNOWLEDGE_DETAIL, LEDGER_DETAIL } from "./support-detail-close.ts"
import { DOORS_DETAIL, INBOX_DETAIL, TRIAGE_DETAIL } from "./support-detail-front.ts"
import { MCP_DETAIL, SUBS_DETAIL } from "./support-detail-more.ts"

export { DIAGNOSE_DETAIL, DOORS_DETAIL, DRAFT_DETAIL, INBOX_DETAIL, KNOWLEDGE_DETAIL, LEDGER_DETAIL, MCP_DETAIL, SEND_DETAIL, SUBS_DETAIL, TRIAGE_DETAIL }
