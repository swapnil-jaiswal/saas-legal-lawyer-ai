// The pending case answer reaches the Word file through the export hook: the built cause title prints the number
// from main_case when Case details holds none, and the value handed in build.values carries it. Invented data only.
import { describe, expect, it } from 'vitest'
import { act, renderHook, waitFor } from '@testing-library/react'
import { buildCaseDocument } from '@arzi/core/buildDocument'
import { buildPart } from '@arzi/core/parts'
import { buildIndexPlan } from '@arzi/core/indexPlan'
import { resolveExportRefs } from '@arzi/core/exportRefs'
import { emptyMatter } from '@arzi/core/matterOps'
import type { CaseDocument } from '@arzi/core/document'
import type { ExportGate } from '@arzi/core/export'
import type { MatterBodyV1 } from '@arzi/core/matter'
import type { RunExport } from '../contract45'
import { useExport } from './useExport'

const NOW = '2031-04-05T09:00:00.000Z'
const passGate: ExportGate = { canExport: true, blockedBy: [], items: [] }

const textOf = (doc: CaseDocument): string =>
  doc.sections.flatMap((section) => section.blocks.flatMap((block) => {
    if (block.kind === 'pageBreak') return []
    if (block.kind === 'table') return [...block.columns.map((c) => c.label),
      ...block.rows.flatMap((row) => row.cells.flatMap((cell) => ('text' in cell.value ? [cell.value.text] : [])))]
    return [block.label ?? '', ...block.runs.map((run) => run.text)]
  })).join('\n')

describe('useExport carries the pending case number into the Word file', () => {
  it('builds the cause title with the case number from the main_case answer', async () => {
    const matter: MatterBodyV1 = { ...emptyMatter(), docTypeId: 'interim_relief_application',
      docAnswers: { main_case: 'W.P. 123 of 2031 pending before the High Court' } }
    let built: CaseDocument | null = null
    const steps: Parameters<RunExport>[1] = {
      gate: () => passGate,
      buildDocument: (input) => {
        built = buildCaseDocument(input, { refs: resolveExportRefs, part: buildPart, indexPlan: buildIndexPlan })
        return built
      },
      parts: () => new Map(),
      write: () => new Uint8Array([1]),
      save: () => undefined,
    }
    const { result } = renderHook(() => useExport({
      matter, title: 'Invented interim relief', labels: new Map(), documentId: 'interim_relief_application',
      onDocument: () => undefined, paperSize: 'A4', onPaperSize: () => undefined,
      citationGate: { allowed: true, blocking: [], unlisted: 0 }, importPending: false,
      now: () => NOW, newId: () => `id-${Math.random()}`, onBackup: () => undefined, steps,
    }))
    await act(async () => { result.current.onExport() })
    await waitFor(() => { expect(built).not.toBeNull() })
    expect(textOf(built as unknown as CaseDocument)).toContain('W.P. 123 of 2031')
  })
})
