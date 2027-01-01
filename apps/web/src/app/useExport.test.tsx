// Labels chosen for this test: warningLines(warnings) turns the build's warnings into one line per code, with the
// message from messages.ts and the count; useExport keeps those lines after a download and hands them to the
// Export tab beside "last export". The detail of a warning is never shown: a detail can hold the advocate's own
// paragraph text, so this test puts a name and a fragment of a paragraph in it and asserts neither reaches state.
import { describe, expect, it, vi } from 'vitest'
import { act, renderHook, waitFor } from '@testing-library/react'
import type { ExportGate } from '@arzi/core/export'
import type { CaseDocument, ExportWarning } from '@arzi/core/document'
import type { MatterBodyV1, Paragraph, Party, SectionDraft, SectionId } from '@arzi/core/matter'
import { UI_CATALOGUE } from '@arzi/core/i18n'
import { emptyMatter } from '@arzi/core/matterOps'
import { messageFor } from '@arzi/core/messages'
import { exportGate } from '@arzi/core/exportGate'
import type { RunExport } from '../contract45'
import { UiLangProvider } from '../i18n/language'
import { useExport, warningLines } from './useExport'

const NAME_A = ['Zorvan', 'Quillfeather'].join(' ')
const PARAGRAPH = `${NAME_A} says the notice came by hand`
const NOW = '2026-12-12T10:00:00.000Z'
const passGate: ExportGate = { canExport: true, blockedBy: [], items: [] }

const warnings: ExportWarning[] = [
  { code: 'ref_missing', detail: PARAGRAPH },
  { code: 'ref_missing', detail: '{{nope}}' },
  { code: 'annexure_gap', detail: 'ann-1' },
  { code: 'template_fallback', detail: null },
]

/** The export steps with only the browser save faked; the document carries the warnings under test. */
const stepsWith = (out: readonly ExportWarning[]): Parameters<RunExport>[1] => ({
  gate: () => passGate,
  buildDocument: () => ({ kind: 'case-document', sections: [], warnings: out } as unknown as CaseDocument),
  parts: () => new Map(),
  write: () => new Uint8Array([1, 2, 3]),
  save: vi.fn(),
})

const mount = (steps: Parameters<RunExport>[1]) => renderHook(() => useExport({
  matter: emptyMatter(), title: 'Invented writ', labels: new Map(), documentId: 'petition',
  onDocument: () => undefined, paperSize: 'A4', onPaperSize: () => undefined,
  citationGate: { allowed: true, blocking: [], unlisted: 0 }, importPending: false,
  now: () => NOW, newId: () => 'n1', onBackup: () => undefined, steps,
}))

describe('warningLines', () => {
  it('gives one line per kind, in first-seen order, with the count and the message', () => {
    expect(warningLines(warnings)).toEqual([
      { code: 'ref_missing', text: messageFor('ref_missing'), count: 2 },
      { code: 'annexure_gap', text: messageFor('annexure_gap'), count: 1 },
      { code: 'template_fallback', text: messageFor('template_fallback'), count: 1 },
    ])
  })

  it('never puts a detail, a token or a name in a line', () => {
    const shown = JSON.stringify(warningLines(warnings))
    expect(shown).not.toMatch(/Zorvan|Quillfeather|notice came by hand|nope|ann-1/)
  })

  it('has nothing to say for a build with no warnings', () => {
    expect(warningLines([])).toEqual([])
  })
})

describe('useExport file name day', () => {
  it('uses the India date for the name shown and for the downloaded file, not the UTC date', async () => {
    // 1:20 AM IST on 19 December 2026 is 7:50 PM UTC on 18 December.
    const LATE_UTC = '2026-12-18T19:50:00.000Z';
    const steps = stepsWith([]);
    const { result } = renderHook(() => useExport({
      matter: emptyMatter(), title: 'Invented writ', labels: new Map(), documentId: 'petition',
      onDocument: () => undefined, paperSize: 'A4', onPaperSize: () => undefined,
      citationGate: { allowed: true, blocking: [], unlisted: 0 }, importPending: false,
      now: () => LATE_UTC, newId: () => 'n1', onBackup: () => undefined, steps,
    }));
    expect(result.current.fileNamePreview).toContain('2026-12-19');
    expect(result.current.fileNamePreview).not.toContain('2026-12-18');
    await act(async () => { result.current.onExport() });
    await waitFor(() => { expect(steps.save).toHaveBeenCalled() });
    const saved = vi.mocked(steps.save).mock.calls[0]?.[0] as { fileName: string } | undefined;
    expect(saved?.fileName).toContain('2026-12-19');
    expect(saved?.fileName).not.toContain('2026-12-18');
  });
});

describe('useExport warnings', () => {
  it('keeps the build warnings after a download, beside the last export', async () => {
    const { result } = mount(stepsWith(warnings))
    expect(result.current.exportWarnings).toEqual([])
    await act(async () => { result.current.onExport() })
    await waitFor(() => { expect(result.current.lastExportAt).toBe(NOW) })
    expect(result.current.exportWarnings).toEqual(warningLines(warnings))
    expect(JSON.stringify(result.current.exportWarnings)).not.toMatch(/Zorvan|notice came by hand|nope/)
  })

  it('says nothing before the first download', () => {
    const { result } = mount(stepsWith(warnings))
    expect(result.current.exportWarnings).toEqual([])
    expect(result.current.lastExportAt).toBeNull()
  })

  it('drops the previous lines when a new download brings none', async () => {
    const { result, rerender } = renderHook(({ out }: { out: readonly ExportWarning[] }) => useExport({
      matter: emptyMatter(), title: 'Invented writ', labels: new Map(), documentId: 'petition',
      onDocument: () => undefined, paperSize: 'A4', onPaperSize: () => undefined,
      citationGate: { allowed: true, blocking: [], unlisted: 0 }, importPending: false,
      now: () => NOW, newId: () => 'n1', onBackup: () => undefined, steps: stepsWith(out),
    }), { initialProps: { out: warnings } })
    await act(async () => { result.current.onExport() })
    await waitFor(() => { expect(result.current.exportWarnings).toHaveLength(3) })
    rerender({ out: [] })
    await act(async () => { result.current.onExport() })
    await waitFor(() => { expect(result.current.exportWarnings).toEqual([]) })
  })

  const mountDocuments = (steps: Parameters<RunExport>[1]) => renderHook(({ documentId }: { documentId: 'petition' | 'stay' }) =>
    useExport({
      matter: emptyMatter(), title: 'Invented writ', labels: new Map(), documentId,
      onDocument: () => undefined, paperSize: 'A4', onPaperSize: () => undefined,
      citationGate: { allowed: true, blocking: [], unlisted: 0 }, importPending: false,
      now: () => NOW, newId: () => 'n1', onBackup: () => undefined, steps,
    }), { initialProps: { documentId: 'petition' } })

  it('does not leave the failure of one document standing under another', async () => {
    const { result, rerender } = mountDocuments({ ...stepsWith([]), write: () => { throw new Error('invented failure') } })
    await act(async () => { result.current.onExport() })
    await waitFor(() => { expect(result.current.error).not.toBeNull() })
    rerender({ documentId: 'stay' })
    expect(result.current.error).toBeNull()
  })

  it('puts no line of a file finished late under the document chosen meanwhile', async () => {
    let finish: () => void = () => undefined
    const saved = new Promise<void>((resolve) => { finish = resolve })
    const { result, rerender } = mountDocuments({ ...stepsWith(warnings), save: () => saved } as never)
    act(() => { result.current.onExport() })
    rerender({ documentId: 'stay' })
    await act(async () => { finish(); await saved })
    await waitFor(() => { expect(result.current.busy).toBe(false) })
    expect(result.current.exportWarnings).toEqual([])
  })

  it('keeps the last lines when a later export is blocked', async () => {
    let blocked = false
    const steps: Parameters<RunExport>[1] = {
      ...stepsWith(warnings),
      gate: () => (blocked ? { canExport: false, blockedBy: ['citations'], items: [] } : passGate),
    }
    const { result } = mount(steps)
    await act(async () => { result.current.onExport() })
    await waitFor(() => { expect(result.current.exportWarnings).toHaveLength(3) })
    blocked = true
    await act(async () => { result.current.onExport() })
    await waitFor(() => { expect(result.current.error).toBe(messageFor('gate_blocked')) })
    expect(result.current.exportWarnings).toEqual(warningLines(warnings))
  })

  it('clears the lines when the advocate chooses another document', async () => {
    const seen: string[] = []
    const { result } = renderHook(({ documentId }: { documentId: string }) => useExport({
      matter: emptyMatter(), title: 'Invented writ', labels: new Map(), documentId,
      onDocument: (next) => { seen.push(next) }, paperSize: 'A4', onPaperSize: () => undefined,
      citationGate: { allowed: true, blocking: [], unlisted: 0 }, importPending: false,
      now: () => NOW, newId: () => 'n1', onBackup: () => undefined, steps: stepsWith(warnings),
    }), { initialProps: { documentId: 'petition' } })
    await act(async () => { result.current.onExport() })
    await waitFor(() => { expect(result.current.exportWarnings).toHaveLength(3) })
    await act(async () => { result.current.onDocument('stay') })
    expect(seen).toEqual(['stay'])
    expect(result.current.exportWarnings).toEqual([])
  })

  it('clears the lines when the chosen document changes from outside the panel', async () => {
    const { result, rerender } = renderHook(({ documentId }: { documentId: string }) => useExport({
      matter: emptyMatter(), title: 'Invented writ', labels: new Map(), documentId,
      onDocument: () => undefined, paperSize: 'A4', onPaperSize: () => undefined,
      citationGate: { allowed: true, blocking: [], unlisted: 0 }, importPending: false,
      now: () => NOW, newId: () => 'n1', onBackup: () => undefined, steps: stepsWith(warnings),
    }), { initialProps: { documentId: 'petition' } })
    await act(async () => { result.current.onExport() })
    await waitFor(() => { expect(result.current.exportWarnings).toHaveLength(3) })
    rerender({ documentId: 'stay' })
    await waitFor(() => { expect(result.current.exportWarnings).toEqual([]) })
  })
})

describe('the gate of a document type other than petition', () => {
  // The real gate and the real template data; only the document build and the browser save are stubbed.
  const realGate = (): Parameters<RunExport>[1] => ({
    gate: exportGate,
    buildDocument: () => ({ kind: 'case-document', sections: [], warnings: [] } as unknown as CaseDocument),
    parts: () => new Map(),
    write: () => new Uint8Array([1, 2, 3]),
    save: vi.fn(),
  });

  const mountFor = (documentId: string, matter = { ...emptyMatter(), paperLayout: 2 }) => renderHook(() => useExport({
    matter, title: 'Invented filing', labels: new Map(), documentId,
    onDocument: () => undefined, paperSize: 'A4', onPaperSize: () => undefined,
    citationGate: { allowed: true, blocking: [], unlisted: 0 }, importPending: false,
    now: () => NOW, newId: () => 'n1', onBackup: () => undefined, steps: realGate(),
  }));

  const detail = (items: ExportGate['items'], id: string): readonly string[] =>
    items.find((item) => item.id === id)?.detail ?? [];

  it("names the required sections of that type, not the petition's", () => {
    const { result } = mountFor('notice_tpa_106');
    expect(detail(result.current.gate.items, 'sections_missing')).toEqual(['notice_subject', 'notice_body']);
    // The named sender and addressee and the notice date block every notice. A new section 106 notice starts with its
    // Filed under line filled in, so that one does not hold the file.
    expect(result.current.gate.blockedBy).toEqual(['details_missing', 'required_date_missing', 'sections_missing']);
    expect(result.current.gate.canExport).toBe(false);
  });

  it('gives an appeal its own required sections and readies the file', () => {
    const { result } = mountFor('second_appeal');
    expect(detail(result.current.gate.items, 'sections_missing')).toEqual(['facts', 'questions_of_law', 'grounds_of_appeal', 'prayer']);
    // Decided rule: an appeal is blocked until its impugned order is ticked, the court fee is stated, its cause-title
    // court and bench lines are filled, the filed-under provision is given, its required dates are given and both
    // its sides are named. An empty appeal therefore cannot export yet.
    expect(result.current.gate.blockedBy).toEqual(['impugned_order_missing', 'appeal_particulars', 'details_missing',
      'filed_under_missing', 'required_date_missing', 'party_side_missing', 'sections_missing']);
    expect(result.current.gate.canExport).toBe(false);
  });

  it('a type this build does not know blocks the file and writes nothing', async () => {
    const steps = realGate();
    const { result } = renderHook(() => useExport({
      matter: emptyMatter(), title: 'Invented filing', labels: new Map(), documentId: 'later_type',
      onDocument: () => undefined, paperSize: 'A4', onPaperSize: () => undefined,
      citationGate: { allowed: true, blocking: [], unlisted: 0 }, importPending: false,
      now: () => NOW, newId: () => 'n1', onBackup: () => undefined, steps,
    }));
    // The type is the fault: its own item names it, and the template's item says nothing.
    expect(detail(result.current.gate.items, 'doctype_unknown')).toEqual(['later_type']);
    expect(result.current.gate.items.find((item) => item.id === 'template_invalid')?.status).toBe('pass');
    expect(result.current.gate.canExport).toBe(false);
    await act(async () => { result.current.onExport() });
    await waitFor(() => { expect(result.current.error).toBe(messageFor('gate_blocked')) });
    expect(steps.save).not.toHaveBeenCalled();
  });
});

describe('the impugned annexure message of an appeal with an empty annexure list', () => {
  // The real gate, so the blocked item and its sentence are the ones the Export screen shows.
  const steps: Parameters<RunExport>[1] = {
    gate: exportGate,
    buildDocument: () => ({ kind: 'case-document', sections: [], warnings: [] } as unknown as CaseDocument),
    parts: () => new Map(),
    write: () => new Uint8Array([1, 2, 3]),
    save: vi.fn(),
  };
  const mountAppeal = (documentId: string, lang: 'en' | 'hi' = 'en') => renderHook(() => useExport({
    matter: emptyMatter(), title: 'Invented filing', labels: new Map(), documentId,
    onDocument: () => undefined, paperSize: 'A4', onPaperSize: () => undefined,
    citationGate: { allowed: true, blocking: [], unlisted: 0 }, importPending: false,
    now: () => NOW, newId: () => 'n1', onBackup: () => undefined, steps,
  }), { wrapper: ({ children }) => <UiLangProvider value={lang}>{children}</UiLangProvider> });

  it('names the suggested impugned decree for the two decree appeals, in English and Hindi', () => {
    for (const documentId of ['first_appeal', 'second_appeal']) {
      const en = mountAppeal(documentId).result.current.gateText('impugned_order_missing');
      expect(en, documentId).toContain('"Impugned decree"');
      expect(en, documentId).not.toContain('"Impugned order"');
      const hi = mountAppeal(documentId, 'hi').result.current.gateText('impugned_order_missing');
      expect(hi, documentId).toContain('“आक्षेपित डिक्री”');
      expect(hi, documentId).not.toContain('“आक्षेपित आदेश”');
    }
  });

  it('names the suggested impugned order for the two order appeals, in English and Hindi', () => {
    for (const documentId of ['fafo', 'special_appeal']) {
      const en = mountAppeal(documentId).result.current.gateText('impugned_order_missing');
      expect(en, documentId).toContain('"Impugned order"');
      expect(en, documentId).not.toContain('"Impugned decree"');
      const hi = mountAppeal(documentId, 'hi').result.current.gateText('impugned_order_missing');
      expect(hi, documentId).toContain('“आक्षेपित आदेश”');
      expect(hi, documentId).not.toContain('“आक्षेपित डिक्री”');
    }
  });
});

describe('the case details row when the affidavit opening line prints blanks', () => {
  // The real gate and the real template data; only the document build and the browser save are stubbed.
  const steps = (): Parameters<RunExport>[1] => ({
    gate: exportGate,
    buildDocument: () => ({ kind: 'case-document', sections: [], warnings: [] } as unknown as CaseDocument),
    parts: () => new Map(),
    write: () => new Uint8Array([1, 2, 3]),
    save: vi.fn(),
  });
  const party = (id: string, role: 'petitioner' | 'respondent', order: number, name: string): Party =>
    ({ id, role, order, name, aliases: [], description: '' });
  const paragraph = (id: string, text: string): Paragraph =>
    ({ id, text, factIds: [], basis: 'records' });
  const section = (sectionId: SectionId, paragraphs: Paragraph[]): SectionDraft => ({
    sectionId, status: 'approved', currentRev: 1, staleBecause: null,
    revisions: [{ rev: 1, createdAt: NOW, instruction: null, model: null, promptVersion: null, paragraphs }],
  });
  const counterWithBlankOpening = (partyEdits: Partial<Party> = {},
    detailEdits: Partial<NonNullable<MatterBodyV1['caseDetails']>> = {}): MatterBodyV1 => ({
    ...emptyMatter(), paperLayout: 2,
    docTypeId: 'counter_affidavit',
    parties: [
      { ...party('p1', 'petitioner', 1, 'Zorvan Quillfeather'), address: 'Invented Address One' },
      { ...party('r1', 'respondent', 2, 'Mirel Tandakar'), ...partyEdits },
    ],
    caseDetails: { court: 'Invented High Court of Qorvath', bench: 'Invented Bench at Qorvath',
      caseNumber: 'Writ Petition No. 7 of 2031', advocateName: 'Adv. L. Wrenfield', advocateEnrolment: 'INV/1234',
      counselFor: 'the respondent', deponent: 'Mirel Tandakar', place: 'Invented Qorvath', date: '5 April 2031',
      ...detailEdits },
    sections: {
      preliminary_submissions: section('preliminary_submissions', [paragraph('ps1', 'Invented reply paragraph.')]),
    },
  });
  const mountCounter = (lang: 'en' | 'hi' = 'en', partyEdits: Partial<Party> = {},
    detailEdits: Partial<NonNullable<MatterBodyV1['caseDetails']>> = {}) => renderHook(() => useExport({
    matter: counterWithBlankOpening(partyEdits, detailEdits), title: 'Invented counter', labels: new Map(),
    documentId: 'counter_affidavit', onDocument: () => undefined, paperSize: 'A4', onPaperSize: () => undefined,
    citationGate: { allowed: true, blocking: [], unlisted: 0 }, importPending: false,
    now: () => NOW, newId: () => 'n1', onBackup: () => undefined, steps: steps(),
  }), { wrapper: ({ children }) => <UiLangProvider value={lang}>{children}</UiLangProvider> });

  it('blocks the download and says the download is held, not that a line can be written by hand', () => {
    const { result } = mountCounter();
    const item = result.current.gate.items.find((entry) => entry.id === 'details_missing');
    expect(item?.status).toBe('block');
    expect(item?.detail).toEqual([
      'deponent age', 'deponent parentage', 'deponent address',
      'Affidavit opening, line 1, deponent age',
      'Affidavit opening, line 1, deponent parentage',
      'Affidavit opening, line 1, deponent address',
    ]);
    expect(result.current.gate.canExport).toBe(false);
    const words = result.current.gateText('details_missing');
    expect(words).not.toMatch(/line to write on/);
    expect(words).toBe(UI_CATALOGUE['export_panel.gate.details_missing_held']?.en);
  });

  it('says the same in Hindi', () => {
    const { result } = mountCounter('hi');
    const words = result.current.gateText('details_missing');
    expect(words).toBe(UI_CATALOGUE['export_panel.gate.details_missing_held']?.hi);
    expect(words).toMatch(/[\u0900-\u097F]/);
  });

  it('names both places when the same blocked row also lists a Court and counsel field', () => {
    const { result } = mountCounter('en', {}, { advocateEnrolment: '', counselFor: '' });
    const item = result.current.gate.items.find((entry) => entry.id === 'details_missing');
    expect(item?.detail).toEqual(['advocate enrolment', 'counsel for',
      'deponent age', 'deponent parentage', 'deponent address',
      'Affidavit opening, line 1, deponent age',
      'Affidavit opening, line 1, deponent parentage',
      'Affidavit opening, line 1, deponent address']);
    const words = result.current.gateText('details_missing');
    expect(words).toBe(UI_CATALOGUE['export_panel.gate.details_missing_held_both']?.en);
    expect(words).toMatch(/party register/);
    expect(words).toMatch(/Brief > Court and counsel/);
    const hindi = mountCounter('hi', {}, { advocateEnrolment: '', counselFor: '' });
    expect(hindi.result.current.gateText('details_missing'))
      .toBe(UI_CATALOGUE['export_panel.gate.details_missing_held_both']?.hi);
  });

  it('names only the blank particulars when one of the three is empty', () => {
    const { result } = mountCounter('en', { age: '44', parentage: 'son of Invented Elder Tandakar' });
    const item = result.current.gate.items.find((entry) => entry.id === 'details_missing');
    expect(item?.detail).toEqual(['deponent address', 'Affidavit opening, line 1, deponent address']);
    const words = result.current.gateText('details_missing');
    expect(words).toBe(UI_CATALOGUE['export_panel.gate.details_missing_held_particulars']?.en);
    expect(words).not.toMatch(/age|parentage/);
    const hindi = mountCounter('hi', { age: '44', parentage: 'son of Invented Elder Tandakar' });
    expect(hindi.result.current.gateText('details_missing'))
      .toBe(UI_CATALOGUE['export_panel.gate.details_missing_held_particulars']?.hi);
  });
});
