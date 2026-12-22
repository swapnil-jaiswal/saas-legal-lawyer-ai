// P1-3 FILE. Contract: ../contractReferencePapers.ts. The reader is readDocumentFile, the list step is paperFromDocument.
import { MAX_DOCUMENT_BYTES } from '@arzi/core/reading/contract'
import type { ReadOutcome } from '@arzi/core/reading/contract'
import { paperFromDocument } from '@arzi/core/referencePapers/paperList'
import type { ReadPaperFile } from '../contractReferencePapers'
import { readDocumentFile } from '../reading/pdfRead'

// Fixed limits for reference papers: the plan's 150-page paper, never the reading panel's live pagesPerDocument.
// A literal on purpose: the reading default must not move the reference-paper limit when it changes.
export const REFERENCE_PAPERS_MAX_PAGES = 150
export const REFERENCE_PAPERS_LIMITS = { maxPages: REFERENCE_PAPERS_MAX_PAGES, maxBytes: MAX_DOCUMENT_BYTES } as const

const hexOf = (buffer: ArrayBuffer): string =>
  [...new Uint8Array(buffer)].map((one) => one.toString(16).padStart(2, '0')).join('')

export const readPaperFile: ReadPaperFile = async (file, limits, own, deps) => {
  // Taken first, because the reader may empty the bytes it is given.
  const fingerprint = hexOf(await crypto.subtle.digest('SHA-256', file.bytes.slice()))
  // A reader that throws is a damaged file, never a crash of the draft.
  const outcome = await readDocumentFile(file, limits, deps).catch((): ReadOutcome => ({ ok: false, reason: 'damaged' }))
  if (!outcome.ok) return outcome
  const made = paperFromDocument({ doc: outcome.doc, fingerprint, id: own.id, at: own.at })
  if (!made.ok) return made
  // Only the units that were read have text, and that text stays in memory.
  const texts = new Map<number, string>()
  for (const page of outcome.doc.pages) {
    if (page.status === 'read') texts.set(page.ref.n, page.text)
  }
  return { ok: true, paper: made.paper, texts }
}
