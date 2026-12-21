// Wire contract of stream S1: POST /v1/reading. Planner-owned: no piece edits this file. Decisions: reading/contract.ts.
// One document is ONE unit of the monthly summaryReview allowance, whatever the number of parts, the join, the retries
// and the follow-ups. docId is an opaque UUID made in the browser for the document; it is never a name or a file name.
import type { UsageCounter } from './types'

export const READING_PATH = '/v1/reading' as const
export type ReadingWireTask = 'reading_summary' | 'reading_review' | 'reading_followup' | 'reading_join'
export interface ReadingWirePage { ref: 'page' | 'para'; n: number; text: string }   // masked text of one read page
export interface ReadingRequest {
  task: ReadingWireTask
  docId: string                      // UUID, the same for every call on this document
  requestId: string                  // opaque, at most 128 characters
  part: { index: number; count: number }   // 0 <= index < count <= 8; a join and a follow-up send { 0, 1 }
  pages: ReadingWirePage[]           // at least one; reading_join sends none and uses partResults
  partResults?: unknown[]            // reading_join only: the masked outputs of the parts, as the relay gave them
  question?: string                  // reading_followup only: 1 to 1000 characters, masked
  purpose?: 'summary' | 'review'     // reading_join only: what the parts were for
  language?: 'hi'                    // answer in Hindi; absent means English
  // reading_summary only (and a summary join): the advocate's optional focus, 1 to MAX_FOCUS_CHARS (300) characters,
  // masked. The relay asks the model for the ratio on this point first. Any other task with this field is 400.
  focus?: string
  // reading_review only (decision 10, reading/contract.ts): the masked pages of the optional second paper, sent with
  // EVERY review part. At most READING_REFERENCE_MAX_CHARS of text, and pages + reference together at most
  // READING_PART_MAX_CHARS. Any other task with this field is 400 bad_request. Absent: today's request, byte for byte.
  reference?: ReadingWirePage[]
}
export interface ReadingResponse {
  task: ReadingWireTask; requestId: string; output: unknown; truncated: boolean
  summaryReview: UsageCounter        // the month's units after this call
  followUps: { used: number; limit: number; remaining: number }
}
/** The fixed message when the follow-up questions of a document are used up (429 quota_exceeded). */
export const FOLLOW_UPS_USED_MESSAGE = 'The follow-up questions for this document are used up.' as const
/** The fixed message when a reading prompt is missing (503 not_configured, nothing claimed). */
export const NO_READING_PROMPT_MESSAGE = 'Reading documents is not set up yet.' as const
