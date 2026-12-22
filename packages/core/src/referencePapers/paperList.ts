// P1-2 LIST. Contract: ./contract.ts.
// Pure: no I/O, no clock. Every function returns a new list and changes nothing it was given.
import { REFERENCE_PAPER_VERSION } from './contract'
import type { AddPaperFn, ApplyNewReadingFn, MoveEntryFn, PaperEntry, PaperFromDocumentFn,
  ReferencePaper, RemoveEntryFn, ReplacePaperFn, SameFileFn, UnreadUnit } from './contract'

type StoredPaper = Extract<PaperEntry, { kind: 'paper' }>

export const paperFromDocument: PaperFromDocumentFn = ({ doc, fingerprint, id, at }) => {
  const pages = doc.pages
  const first = pages[0]
  if (!first) return { ok: false, reason: 'no_pages' }
  const unread = pages
    .filter((page) => page.status !== 'read')
    .map((page): UnreadUnit => ({ n: page.ref.n, status: page.status as UnreadUnit['status'] }))
    .sort((one, two) => one.n - two.n)
  return {
    ok: true,
    paper: {
      v: REFERENCE_PAPER_VERSION,
      id,
      name: doc.name,
      source: doc.source,
      fingerprint,
      addedAt: at,
      unitKind: first.ref.kind,
      unitCount: pages.length,
      unread,
      decisions: [],
      setAside: [],
    },
  }
}

// A file is its bytes: the fingerprint decides, never the name. A held entry has no fingerprint to compare.
const holderOf = (entries: readonly PaperEntry[], fingerprint: string, exceptKey?: string): StoredPaper | undefined =>
  entries.find((one): one is StoredPaper =>
    one.kind === 'paper' && one.key !== exceptKey && one.paper.fingerprint === fingerprint)

export const addPaper: AddPaperFn = (entries, paper) => {
  const holder = holderOf(entries, paper.fingerprint)
  if (holder) return { ok: false, reason: 'same_file', key: holder.key }
  return { ok: true, entries: [...entries, { kind: 'paper', key: paper.id, paper }] }
}

export const removeEntry: RemoveEntryFn = (entries, key) => entries.filter((one) => one.key !== key)

export const moveEntry: MoveEntryFn = (entries, key, by) => {
  const from = entries.findIndex((one) => one.key === key)
  const to = from + by
  if (from < 0 || to < 0 || to >= entries.length) return [...entries]
  const moved = entries[from]
  const other = entries[to]
  if (!moved || !other) return [...entries]
  const next = [...entries]
  next[from] = other
  next[to] = moved
  return next
}

const paperAt = (entries: readonly PaperEntry[], key: string): { at: number; entry: StoredPaper } | null => {
  const at = entries.findIndex((one) => one.key === key)
  const one = entries[at]
  if (!one || one.kind !== 'paper') return null
  return { at, entry: one }
}

// Decision 4: another file may number its units differently, so no decision carries over. They wait in setAside,
// oldest file first. The id and the time added stay with the place in the list.
const replaced = (old: ReferencePaper, next: ReferencePaper): ReferencePaper => ({
  ...next,
  id: old.id,
  addedAt: old.addedAt,
  decisions: [],
  setAside: [...old.setAside, ...old.decisions],
})

export const replacePaper: ReplacePaperFn = (entries, key, next) => {
  const found = paperAt(entries, key)
  if (!found) return { ok: false, reason: 'unknown_paper' }
  const clash = holderOf(entries, next.fingerprint)
  if (clash) return { ok: false, reason: 'same_file', key: clash.key }
  const out = [...entries]
  out[found.at] = { kind: 'paper', key: found.entry.key, paper: replaced(found.entry.paper, next) }
  return { ok: true, entries: out }
}

export const applyNewReading: ApplyNewReadingFn = (entries, key, next) => {
  const found = paperAt(entries, key)
  if (!found || found.entry.paper.fingerprint !== next.fingerprint) return { ok: false, reason: 'unknown_paper' }
  // The same bytes sit in this entry by design; only another entry holding them is a clash.
  const clash = holderOf(entries, next.fingerprint, key)
  if (clash) return { ok: false, reason: 'same_file', key: clash.key }
  const out = [...entries]
  out[found.at] = { kind: 'paper', key: found.entry.key, paper: replaced(found.entry.paper, next) }
  return { ok: true, entries: out }
}

export const sameFile: SameFileFn = (stored, fresh) => {
  if (stored.fingerprint !== fresh.fingerprint) return 'other_file'
  if (stored.unitKind !== fresh.unitKind || stored.unitCount !== fresh.unitCount) return 'read_differently'
  if (stored.unread.length !== fresh.unread.length) return 'read_differently'
  for (let at = 0; at < stored.unread.length; at += 1) {
    const one = stored.unread[at]
    const two = fresh.unread[at]
    if (!one || !two || one.n !== two.n || one.status !== two.status) return 'read_differently'
  }
  return 'same'
}
