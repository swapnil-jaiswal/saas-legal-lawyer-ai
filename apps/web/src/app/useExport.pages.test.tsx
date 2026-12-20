// Piece PG6-WIRE: the page values are laid over the template inside useExport, before the unconfirmed notes are read,
// the gate runs, the annexures are checked and the file is built (decision 3 of pageFormat.ts). Two things are proved
// here: a draft with no 'pageSettings' key gives exactly the shipped template and the paper it was set on, byte for
// byte what it gave before; and a draft with a copy of a set prints that set's margins and font size.
import { describe, expect, it, vi } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { CaseDocument } from '@arzi/core/document';
import type { ExportGate } from '@arzi/core/export';
import type { CourtTemplateV1 } from '@arzi/core/courtFormat';
import type { MatterBodyV1 } from '@arzi/core/matter';
import { emptyMatter } from '@arzi/core/matterOps';
import { loadCatalogue, resolveTemplate } from '@arzi/core/courtTemplate';
import { COURT_TEMPLATE_DATA, DEFAULT_COURT_TEMPLATE_ID } from '@arzi/core/templateData';
import { draftSettingsFromSet, setOwnPageValue, withDraftPageSettings } from '@arzi/core/pageSets';
import type { PageValueKey, PageValues } from '@arzi/core/pageFormat';
import type { RunExport } from '../contract45';
import { useExport } from './useExport';

const NOW = '2026-12-12T10:00:00.000Z';
const passGate: ExportGate = { canExport: true, blockedBy: [], items: [] };
const SET = { id: 'set-1', name: 'Invented Forum Pages', values: { topMm: 20, fontSizePt: 12 },
  updatedAt: NOW };

/** The shipped template the export resolves, read here so the test compares against the real data. */
const shipped = (): CourtTemplateV1 => {
  const resolved = resolveTemplate(DEFAULT_COURT_TEMPLATE_ID, loadCatalogue(COURT_TEMPLATE_DATA),
    DEFAULT_COURT_TEMPLATE_ID);
  if (resolved === null) throw new Error('the shipped template is missing');
  return resolved.template;
};

type BuildInput = Parameters<RunExport>[0]['build'];

/**
 * The export steps with the gate, the build and the parts kept for the test: every one of them is handed the template
 * the file will print, which is what this piece promises to lay the page values over.
 */
const capture = () => {
  const seen: { gate?: CourtTemplateV1 | null; build?: BuildInput; parts?: CourtTemplateV1 } = {};
  const steps: Parameters<RunExport>[1] = {
    gate: (input) => {
      seen.gate = input.template;
      return passGate;
    },
    buildDocument: (input) => {
      seen.build = input;
      return { kind: 'case-document', sections: [], warnings: [] } as unknown as CaseDocument;
    },
    parts: (_document, template) => {
      seen.parts = template;
      return new Map();
    },
    write: () => new Uint8Array([1, 2, 3]),
    save: vi.fn(),
  };
  return { seen, steps };
};

const mount = (matter: MatterBodyV1, steps: Parameters<RunExport>[1], paperSize: 'A4' | 'legal' = 'A4') =>
  renderHook(() => useExport({
    matter, title: 'Invented writ', labels: new Map(), documentId: 'petition',
    onDocument: () => undefined, paperSize, onPaperSize: () => undefined,
    citationGate: { allowed: true, blocking: [], unlisted: 0 }, importPending: false,
    now: () => NOW, newId: () => 'n1', onBackup: () => undefined, steps,
  }));

/** A matter that carries a copy of a set, as a draft made from a default set does. */
const withSet = (own: Partial<PageValues> = {}) => {
  let settings = draftSettingsFromSet(SET);
  for (const key of Object.keys(own) as PageValueKey[]) {
    settings = setOwnPageValue(settings, key, own[key]);
  }
  return withDraftPageSettings(emptyMatter(), settings);
};

describe('useExport and the page values of a draft', () => {
  it('a draft without page settings prints the shipped template and the paper it was set on', async () => {
    const { seen, steps } = capture();
    const { result } = mount(emptyMatter(), steps);

    // Nothing is laid over the template: the state hands out the shipped one, unchanged.
    expect(result.current.template).toEqual(shipped());
    expect(result.current.paperSize).toBe('A4');
    expect(result.current.template?.paper.defaultSize).toBe('legal');

    await act(async () => { result.current.onExport(); });
    await waitFor(() => { expect(result.current.lastExportAt).toBe(NOW); });

    expect(seen.gate).toEqual(shipped());
    expect(seen.build?.template).toEqual(shipped());
    expect(seen.build?.paperSize).toBe('A4');
    // The parts are built from that same template, so a draft with no page settings gives the same file as before.
    expect(seen.parts).toEqual(shipped());
  });

  it("builds with the set's margins and font size, and the notes stop naming the values the advocate chose", async () => {
    const { seen, steps } = capture();
    const { result } = mount(withSet(), steps);

    expect(result.current.template?.margins.topMm).toBe(20);
    expect(result.current.template?.body.fontSizePt).toBe(12);
    // The shipped values still in use are named as before; the two the set chose are not.
    expect(result.current.unconfirmed).not.toContain('margins.topMm');
    expect(result.current.unconfirmed).not.toContain('body.fontSizePt');
    expect(result.current.unconfirmed).toContain('margins.bottomMm');

    await act(async () => { result.current.onExport(); });
    await waitFor(() => { expect(result.current.lastExportAt).toBe(NOW); });

    expect(seen.gate?.margins.topMm).toBe(20);
    expect(seen.build?.template.margins.topMm).toBe(20);
    expect(seen.build?.template.body.fontSizePt).toBe(12);
    expect(seen.parts?.margins.topMm).toBe(20);
    // The identity the export panel shows is not changed by the values.
    expect(result.current.templateName).toBe(shipped().name);
    expect(result.current.templateRevision).toBe(shipped().revision);
  });

  it('a draft with its own changes lays them over the set, and a named paper sets the paper of the file', async () => {
    const { seen, steps } = capture();
    const { result } = mount(withSet({ paper: { size: 'legal' }, bottomMm: 25 }), steps, 'A4');

    expect(result.current.template?.margins.topMm).toBe(20);
    expect(result.current.template?.margins.bottomMm).toBe(25);
    expect(result.current.template?.paper.defaultSize).toBe('legal');

    await act(async () => { result.current.onExport(); });
    await waitFor(() => { expect(result.current.lastExportAt).toBe(NOW); });

    // The named paper wins over the size the draft's meta holds, and the file is built on it.
    expect(seen.build?.paperSize).toBe('legal');
    expect(result.current.paperSize).toBe('A4');
  });

  it('a draft whose stored page settings are damaged prints the standard values', async () => {
    const broken = { ...emptyMatter(), pageSettings: 'not a copy of a set' } as unknown as MatterBodyV1;
    const { result } = mount(broken, capture().steps);
    expect(result.current.template).toEqual(shipped());
  });

  it('says when the file prints on a paper, a margin or a font other than the screen names', () => {
    const { steps } = capture();
    expect(mount(withSet(), steps).result.current.pageNotes).toEqual([]);

    const custom = mount(withSet({ paper: { size: 'custom', widthMm: 203, heightMm: 330 } }), steps);
    expect(custom.result.current.pageNotes.join(' ')).toContain('203 × 330 mm');

    // Margins that fit legal paper and leave too little room on A4 go back to the standard ones, and that is said.
    const wide = { leftMm: 77, rightMm: 78 };
    expect(mount(withSet(wide), steps, 'legal').result.current.pageNotes).toEqual([]);
    const onA4 = mount(withSet(wide), steps, 'A4').result.current;
    expect(onA4.template?.margins.leftMm).toBe(shipped().margins.leftMm);
    expect(onA4.pageNotes).toHaveLength(1);
    expect(onA4.pageNotes[0]).toContain('standard');

    const hindi = mount({ ...withSet({ fontFamily: 'Georgia' }), draftLanguage: 'hi' }, steps);
    expect(hindi.result.current.pageNotes.join(' ')).toContain('Mangal');
  });

  // Point 4: the paper control is told the size the draft's own page values really print on, and told nothing when
  // the file prints on a named size or when the custom size was dropped.
  it('hands out the size of the draft own paper when the values in force really print on it', () => {
    const { steps } = capture();
    // A named paper, and a draft with no page values at all: the control keeps showing the named size.
    expect(mount(withSet(), steps).result.current.customPaper).toBeNull();
    expect(mount(withSet({ paper: { size: 'legal' } }), steps).result.current.customPaper).toBeNull();
    expect(mount(emptyMatter(), steps).result.current.customPaper).toBeNull();
    const own = mount(withSet({ paper: { size: 'custom', widthMm: 203, heightMm: 330 } }), steps);
    expect(own.result.current.customPaper).toEqual({ widthMm: 203, heightMm: 330 });
    // The paper the file is set on is still the named one the export list offers.
    expect(own.result.current.paperSize).toBe('A4');
  });

  it('says nothing of a custom size when that value was dropped', () => {
    const { steps } = capture();
    // A paper too small for the text room: the standard paper is printed instead, and the note says so.
    const dropped = mount(withSet({ paper: { size: 'custom', widthMm: 100, heightMm: 100 } }), steps).result.current;
    expect(dropped.customPaper).toBeNull();
    expect(dropped.pageNotes.join(' ')).toContain('standard');
    // A size out of the safe range is dropped where it is read, and the panel is told nothing of it either.
    const refused = mount(withSet({ paper: { size: 'custom', widthMm: 40, heightMm: 330 } }), steps).result.current;
    expect(refused.customPaper).toBeNull();
    expect(refused.template?.paper.defaultSize).toBe('legal');
  });
});
