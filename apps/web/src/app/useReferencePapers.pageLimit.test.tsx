// P1-4 HOOK. The page limit for every kind of file: a Word or text file counts its characters in estimated pages, a PDF
// keeps its own count, and a paper stored before the limit still opens and can be chosen again.
import { useCallback, useMemo, useState } from 'react'
import { act, renderHook } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { PaperEntry, ReferencePaper } from '@arzi/core/referencePapers/contract'
import { AT, entry, paper, uuid } from '@arzi/core/referencePapers/testPapers'
import type { ReadPaperFile } from '../contractReferencePapers'
import { readPaperFile } from '../referencePapers/paperFile'
import { useReferencePapers } from './useReferencePapers'

// A PDF of 151 pages, each with 4,000 characters: over the limit by pages, and over it by characters if they counted.
vi.mock('../reading/pdfRead', async (importOriginal) => {
  const real = await importOriginal<typeof import('../reading/pdfRead')>()
  return {
    ...real,
    readDocumentFile: async (file: { name: string; type: string; bytes: Uint8Array }, limits: { maxPages: number; maxBytes: number }) => {
      if (!file.name.endsWith('.pdf')) return real.readDocumentFile(file, limits, undefined)
      const pages = Array.from({ length: 151 }, (_, index) => ({ ref: { kind: 'page' as const, n: index + 1 }, status: 'read' as const,
        text: 'a'.repeat(4000) }))
      return { ok: true as const, doc: { name: file.name, source: 'pdf' as const, pages } }
    },
  }
})

const limits = { maxPages: 150, maxBytes: 25 * 1024 * 1024 }
const now = (): string => AT
const CHARS = 150 * 3000
const text = (name: string, words: string): File => new File([words], name, { type: 'text/plain' })
const pdf = (name: string): File => new File(['%PDF-invented'], name, { type: 'application/pdf' })
const rawOf = (one: PaperEntry): unknown => (one.kind === 'paper' ? one.paper : one.raw)
const names = (entries: readonly PaperEntry[]): (string | null)[] => entries.map((one) => (one.kind === 'paper' ? one.paper.name : one.name))
const digest = async (words: string): Promise<string> => [...new Uint8Array(await crypto.subtle.digest('SHA-256',
  new TextEncoder().encode(words)))].map((one) => one.toString(16).padStart(2, '0')).join('')

const setUp = async (start: PaperEntry[] = []) => {
  let next = 500
  const newUuid = (): string => uuid(next++)
  // The real reader, as the workspace hands it to the hook. Texts and papers live only in state.
  const readFile: ReadPaperFile = (file, lim, own) => readPaperFile(file, lim, own)
  return renderHook(() => {
    const [entries, setEntries] = useStateOf(start)
    const stored = useMemo(() => entries.map(rawOf), [entries])
    return useReferencePapers({ enabled: true, draftId: 'one', stored, onEntries: setEntries, limits, readPaperFile: readFile,
      now, newUuid })
  })
}
// A small state hook written once, so the render callback above stays free of new arrays (worker rule 13).
const useStateOf = (start: PaperEntry[]) => {
  const [entries, set] = useState(start)
  const onEntries = useCallback((change: (list: PaperEntry[]) => PaperEntry[]) => set(change), [])
  return [entries, onEntries] as const
}

describe('useReferencePapers page limit', () => {
  it('accepts a Word or text file at exactly the limit, and refuses one character over', async () => {
    const { result } = await setUp()
    await act(() => result.current.add([text('exact.txt', 'x'.repeat(CHARS))]))
    expect(names(result.current.entries)).toEqual(['exact.txt'])
    await act(() => result.current.add([text('over.txt', 'x'.repeat(CHARS + 1))]))
    expect(names(result.current.entries)).toEqual(['exact.txt'])
    expect(result.current.notices).toEqual([{ kind: 'refused', name: 'over.txt', reason: 'too_many_pages', pageCount: 151 }])
  })

  it('counts Hindi text by its characters, spaces included', async () => {
    const { result } = await setUp()
    await act(() => result.current.add([text('hindi.txt', 'क '.repeat(CHARS / 2))]))
    expect(names(result.current.entries)).toEqual(['hindi.txt'])
    await act(() => result.current.add([text('hindi-over.txt', 'क '.repeat(CHARS / 2) + 'क')]))
    expect(result.current.notices).toEqual([{ kind: 'refused', name: 'hindi-over.txt', reason: 'too_many_pages', pageCount: 151 }])
  })

  it('does not count empty lines', async () => {
    const { result } = await setUp()
    await act(() => result.current.add([text('lines.txt', `${'x'.repeat(3000)}${'\n'.repeat(20000)}  \n${'y'.repeat(3000)}`)]))
    expect(names(result.current.entries)).toEqual(['lines.txt'])
    expect(result.current.notices).toEqual([])
  })

  it('keeps a PDF on its own page count, not on characters', async () => {
    const { result } = await setUp()
    await act(() => result.current.add([pdf('long.pdf')]))
    expect(names(result.current.entries)).toEqual(['long.pdf'])
    expect(result.current.notices).toEqual([])
  })

  it('lets a stored long paper open and be chosen again', async () => {
    const words = 'x'.repeat(CHARS + 3000)
    const stored: ReferencePaper = paper({ id: uuid(1), name: 'stored.txt', fingerprint: await digest(words), unitCount: 1,
      unread: [], source: 'text', unitKind: 'para' })
    const { result } = await setUp([entry(stored)])
    expect(names(result.current.entries)).toEqual(['stored.txt'])
    expect(result.current.loaded.size).toBe(0)
    await act(() => result.current.chooseAgain(stored.id, text('stored.txt', words)))
    expect(result.current.notices).toEqual([])
    expect(result.current.loaded).toEqual(new Set([stored.id]))
  })
})
