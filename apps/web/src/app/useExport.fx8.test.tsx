// FX8 point D: the import check says the truth about what is happening: a read still running, or text waiting
// for Keep or Discard. Made-up filing only.
import { describe, expect, it } from 'vitest'
import { renderHook } from '@testing-library/react'
import { emptyMatter } from '@arzi/core/matterOps'
import { useExport } from './useExport'

const state = (importPending: boolean, importWaiting?: boolean): ReturnType<typeof useExport> =>
  renderHook(() => useExport({
    matter: emptyMatter(), title: 'Invented filing', labels: new Map(), documentId: 'petition',
    onDocument: () => {}, paperSize: 'A4', onPaperSize: () => {},
    citationGate: { allowed: true, blocking: [], unlisted: 0 },
    importPending, ...(importWaiting === undefined ? {} : { importWaiting }),
    now: () => '2031-04-05T09:00:00.000Z', newId: () => 'id-1', onBackup: () => {},
  })).result.current

describe('the import check sentence', () => {
  it('says an import is still being read while a read runs', () => {
    const text = state(true, false).gateText('import_pending')
    expect(text).toMatch(/still being read/i)
    expect(text).not.toMatch(/Keep imported text/)
  })

  it('says the text has been read and names Keep imported text once the read is over', () => {
    const text = state(true, true).gateText('import_pending')
    expect(text).toMatch(/has been read/i)
    expect(text).toContain('Keep imported text')
    expect(text).toContain('Discard imported text')
    expect(text).not.toMatch(/still being read/i)
  })

  it('says nothing at all when no import is open', () => {
    expect(state(false, false).gateText('import_pending')).toBe('')
    expect(state(false, true).gateText('import_pending')).toBe('')
  })
})
