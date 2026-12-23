// Invented papers for the tests of reference papers. Planner-owned: no piece edits this file.
import type { ReadDocument, ReadPage } from '../reading/contract'
import type { PaperEntry, ReferencePaper } from './contract'

export const AT = '2031-03-01T10:00:00.000Z'
export const LATER = '2031-03-02T10:00:00.000Z'
export const uuid = (n: number): string => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
export const print = (letter: string): string => letter.repeat(64)

export const paper = (over: Partial<ReferencePaper> = {}): ReferencePaper => ({
  v: 1, id: uuid(1), name: 'invented-paper.pdf', source: 'pdf', fingerprint: print('a'), addedAt: AT,
  unitKind: 'page', unitCount: 150,
  unread: [{ n: 12, status: 'scanned' }, { n: 13, status: 'scanned' }, { n: 88, status: 'unreadable' }],
  decisions: [], setAside: [], ...over,
})
export const entry = (one: ReferencePaper): PaperEntry => ({ kind: 'paper', key: one.id, paper: one })

/** A document of `count` pages; the pages named in `scanned` hold no text. */
export const documentOf = (count: number, scanned: readonly number[] = [], name = 'invented-paper.pdf'): ReadDocument => ({
  name, source: 'pdf',
  pages: Array.from({ length: count }, (_, at): ReadPage => (scanned.includes(at + 1)
    ? { ref: { kind: 'page', n: at + 1 }, status: 'scanned', text: '' }
    : { ref: { kind: 'page', n: at + 1 }, status: 'read', text: `Invented words of page ${at + 1}.` })),
})
