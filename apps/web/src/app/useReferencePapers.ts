// P1-4 HOOK. Contract: ../contractReferencePapers.ts. The texts read from a file live in state only, never in a store,
// the body or a log. A read that ends after the draft or the switch changed is dropped with its texts.
import { useEffect, useMemo, useRef, useState } from 'react'
import type { DecisionOutcome, PaperEntry, ReferencePaper } from '@arzi/core/referencePapers/contract'
import { addPaper, applyNewReading, moveEntry, removeEntry, replacePaper, sameFile } from '@arzi/core/referencePapers/paperList'
import { paperEntriesOf } from '@arzi/core/referencePapers/paperStore'
import type { PaperFileOutcome, PaperNotice, ReferencePapersView, UnitTexts, UseReferencePapers } from '../contractReferencePapers'

type Ok = Extract<PaperFileOutcome, { ok: true }>
// The fingerprint of the file the texts were read from. The texts count as loaded only for that same file.
type Texts = ReadonlyMap<string, { fingerprint: string; found: UnitTexts }>

// One session for each draft and switch setting. A read that ends in another session is dropped. Decisions read
// from a changed file wait in `pending` until they are accepted, and survive a switch change but not a draft change.
interface Session { draftId: string; enabled: boolean; pending: Map<string, Ok> }

const paperOf = (list: readonly PaperEntry[], key: string): ReferencePaper | null => {
  const one = list.find((entry) => entry.key === key)
  return one?.kind === 'paper' ? one.paper : null
}

const nameOf = (list: readonly PaperEntry[], key: string): string => paperOf(list, key)?.name ?? ''

const removeOne = (name: string) => (prev: string[]): string[] => {
  const at = prev.indexOf(name)
  return at < 0 ? prev : [...prev.slice(0, at), ...prev.slice(at + 1)]
}

const refusal = (name: string, outcome: Extract<PaperFileOutcome, { ok: false }>): PaperNotice =>
  outcome.pageCount === undefined
    ? { kind: 'refused', name, reason: outcome.reason }
    : { kind: 'refused', name, reason: outcome.reason, pageCount: outcome.pageCount }

const replaceAt = (list: readonly PaperEntry[], key: string, paper: ReferencePaper): PaperEntry[] =>
  list.map((one): PaperEntry => (one.key === key && one.kind === 'paper' ? { kind: 'paper', key, paper } : one))

const off: ReferencePapersView = {
  entries: [], loaded: new Set<string>(), reading: [], notices: [],
  add: async () => {}, remove: () => {}, move: () => {}, replace: async () => {}, chooseAgain: async () => {},
  acceptNewReading: () => {}, change: () => null, clearNotices: () => {},
}

export const useReferencePapers: UseReferencePapers = ({ enabled, draftId, stored, onEntries, limits, readPaperFile, now, newUuid }) => {
  const entries = useMemo(() => paperEntriesOf({ referencePapers: stored }), [stored])
  // The newest list, including writes not yet back in the body, so that files read one after another see each other.
  const known = useRef({ stored, list: entries })
  if (known.current.stored !== stored) known.current = { stored, list: entries }
  const session = useRef<Session>({ draftId, enabled, pending: new Map() })
  if (session.current.draftId !== draftId || session.current.enabled !== enabled) {
    session.current = { draftId, enabled, pending: session.current.draftId === draftId ? session.current.pending : new Map() }
  }
  const [scope, setScope] = useState({ draftId, enabled })
  const [texts, setTexts] = useState<Texts>(new Map())
  // The replacements in the order they were chosen, and the newest one kept for each paper: a file read late never takes
  // the place of one chosen after it. A later file that could not be used takes nobody's place.
  const picks = useRef(0)
  const newestKept = useRef(new Map<string, number>())
  const [reading, setReading] = useState<string[]>([])
  const [notices, setNotices] = useState<PaperNotice[]>([])
  // False after unmount, so that a reading which ends later writes nothing. Set true again when StrictMode re-runs the effect.
  const mounted = useRef(true)
  useEffect(() => {
    mounted.current = true
    return () => { mounted.current = false }
  }, [])
  if (scope.draftId !== draftId || scope.enabled !== enabled) {
    setScope({ draftId, enabled })
    setReading([])
    // A draft change clears the alerts. A switch change keeps them, so the advocate sees which file was dropped.
    if (scope.draftId !== draftId) {
      setTexts(new Map())
      setNotices([])
    }
  }

  const live = (mine: Session): boolean => mounted.current && session.current === mine
  // The switch flipped while this read ran, in the same draft: the file is dropped, and the advocate is told.
  const droppedBySwitch = (mine: Session): boolean =>
    mounted.current && session.current !== mine && session.current.draftId === mine.draftId
  const note = (one: PaperNotice): void => setNotices((prev) => [...prev, one])
  // A file of this name was read and kept, so the alert that it was dropped by the switch is over.
  const dropSwitchedOff = (name: string): void =>
    setNotices((prev) => prev.filter((one) => one.kind !== 'switched_off' || one.name !== name))
  const keepTexts = (key: string, fingerprint: string, found: UnitTexts): void =>
    setTexts((prev) => new Map(prev).set(key, { fingerprint, found }))
  const dropTexts = (key: string): void => setTexts((prev) => {
    if (!prev.has(key)) return prev
    const next = new Map(prev)
    next.delete(key)
    return next
  })
  // Every change is applied to the newest body. The same function is applied to `known`, so the next read sees it.
  const write = (change: (list: PaperEntry[]) => PaperEntry[]): void => {
    if (!mounted.current) return
    known.current.list = change(known.current.list)
    onEntries(change)
  }
  // Null when the draft, the account or the switch changed while the file was read: the late result is dropped.
  // A paper already stored is chosen again without the page limit, so a paper stored before the limit covered it still works.
  const readOne = async (file: File, mine: Session, read: typeof limits = limits): Promise<PaperFileOutcome | null> => {
    const own = { id: newUuid(), at: now() }
    let outcome: PaperFileOutcome
    try {
      const bytes = new Uint8Array(await file.arrayBuffer())
      if (!live(mine)) return null
      outcome = await readPaperFile({ name: file.name, type: file.type, bytes }, read, own)
    } catch {
      outcome = { ok: false, reason: 'damaged' }
    }
    return live(mine) ? outcome : null
  }

  const add = async (files: readonly File[]): Promise<void> => {
    const mine = session.current
    if (!mine.enabled) return
    setReading((prev) => [...prev, ...files.map((file) => file.name)])
    for (const [index, file] of files.entries()) {
      const outcome = await readOne(file, mine)
      if (outcome === null) {
        if (droppedBySwitch(mine)) {
          for (const rest of files.slice(index)) note({ kind: 'switched_off', name: rest.name })
        }
        return
      }
      setReading(removeOne(file.name))
      if (!outcome.ok) {
        note(refusal(file.name, outcome))
        continue
      }
      const found = addPaper(known.current.list, outcome.paper)
      if (!found.ok) {
        if (found.reason === 'same_file') note({ kind: 'same_file', name: file.name, existing: nameOf(known.current.list, found.key) })
        continue
      }
      dropSwitchedOff(file.name)
      keepTexts(outcome.paper.id, outcome.paper.fingerprint, outcome.texts)
      write((list) => {
        const next = addPaper(list, outcome.paper)
        return next.ok ? next.entries : list
      })
    }
  }

  const replace = async (key: string, file: File): Promise<void> => {
    const mine = session.current
    if (!mine.enabled) return
    const pick = picks.current += 1
    setReading((prev) => [...prev, file.name])
    const outcome = await readOne(file, mine)
    if (outcome === null) {
      if (droppedBySwitch(mine)) note({ kind: 'switched_off', name: file.name })
      return
    }
    setReading(removeOne(file.name))
    if ((newestKept.current.get(key) ?? 0) > pick) return
    if (!outcome.ok) {
      note(refusal(file.name, outcome))
      return
    }
    const found = replacePaper(known.current.list, key, outcome.paper)
    if (!found.ok) {
      if (found.reason === 'same_file') note({ kind: 'same_file', name: file.name, existing: nameOf(known.current.list, found.key) })
      else note({ kind: 'paper_removed', name: file.name })
      return
    }
    newestKept.current.set(key, pick)
    mine.pending.delete(key)
    setNotices((prev) => prev.filter((one) => one.kind !== 'read_differently' || one.key !== key))
    dropSwitchedOff(file.name)
    keepTexts(key, outcome.paper.fingerprint, outcome.texts)
    write((list) => {
      const next = replacePaper(list, key, outcome.paper)
      return next.ok ? next.entries : list
    })
  }

  const chooseAgain = async (key: string, file: File): Promise<void> => {
    const mine = session.current
    const stored = paperOf(known.current.list, key)
    if (!mine.enabled || stored === null) return
    setReading((prev) => [...prev, file.name])
    const outcome = await readOne(file, mine, { ...limits, maxPages: Number.MAX_SAFE_INTEGER })
    if (outcome === null) {
      if (droppedBySwitch(mine)) note({ kind: 'switched_off', name: file.name })
      return
    }
    setReading(removeOne(file.name))
    // The paper may have been replaced or removed while the file was read. Its late result is dropped.
    const current = paperOf(known.current.list, key)
    if (current === null || current.fingerprint !== stored.fingerprint) return
    if (!outcome.ok) {
      note(refusal(file.name, outcome))
      return
    }
    const verdict = sameFile(current, outcome.paper)
    if (verdict === 'other_file') {
      note({ kind: 'other_file', name: file.name })
      return
    }
    if (verdict === 'read_differently') {
      mine.pending.set(key, outcome)
      note({ kind: 'read_differently', name: file.name, key })
      return
    }
    dropSwitchedOff(file.name)
    keepTexts(key, outcome.paper.fingerprint, outcome.texts)
  }

  const acceptNewReading = (key: string): void => {
    const mine = session.current
    const fresh = mine.pending.get(key)
    if (!mine.enabled || fresh === undefined) return
    const found = applyNewReading(known.current.list, key, fresh.paper)
    if (!found.ok) {
      // The pending reading is dropped too, so the notice that asked for it goes as well.
      mine.pending.delete(key)
      setNotices((prev) => prev.filter((one) => one.kind !== 'read_differently' || one.key !== key))
      if (found.reason === 'same_file') note({ kind: 'same_file', name: fresh.paper.name, existing: nameOf(known.current.list, found.key) })
      return
    }
    mine.pending.delete(key)
    keepTexts(key, fresh.paper.fingerprint, fresh.texts)
    // The new reading is kept, so the notice that asked for it is over.
    setNotices((prev) => prev.filter((one) => one.kind !== 'read_differently' || one.key !== key))
    write((list) => {
      const next = applyNewReading(list, key, fresh.paper)
      return next.ok ? next.entries : list
    })
  }

  const change = (key: string, run: (paper: ReferencePaper) => DecisionOutcome): DecisionOutcome | null => {
    const mine = session.current
    const stored = paperOf(known.current.list, key)
    if (!mine.enabled || stored === null) return null
    const result = run(stored)
    if (!result.ok) return result
    write((list) => {
      const paper = paperOf(list, key)
      const next = paper === null ? null : run(paper)
      return next !== null && next.ok ? replaceAt(list, key, next.paper) : list
    })
    return result
  }

  const remove = (key: string): void => {
    if (!session.current.enabled) return
    session.current.pending.delete(key)
    setNotices((prev) => prev.filter((one) => one.kind !== 'read_differently' || one.key !== key))
    write((list) => removeEntry(list, key))
    dropTexts(key)
  }

  const move = (key: string, by: -1 | 1): void => {
    if (!session.current.enabled) return
    write((list) => moveEntry(list, key, by))
  }

  const clearNotices = (): void => setNotices([])

  const loaded = useMemo(() => new Set(entries
    .filter((one) => one.kind === 'paper' && texts.get(one.key)?.fingerprint === one.paper.fingerprint)
    .map((one) => one.key)), [entries, texts])
  const view: ReferencePapersView = {
    entries, loaded, reading, notices,
    add, remove, move, replace, chooseAgain, acceptNewReading, change, clearNotices,
  }
  return enabled ? view : off
}
