// Margin override in useExport (review n21 finding 1): the displayed defaults come from the effective template after
// applyPageValues, a one-field edit keeps the other sides at those effective margins, and Reset prints exactly what
// the export builds. Also proves an override that leaves too little room is dropped with a note. Made-up values only.
import { describe, expect, it, vi } from 'vitest';
import { useState } from 'react';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { CaseDocument } from '@arzi/core/document';
import type { ExportGate } from '@arzi/core/export';
import type { CourtTemplateV1 } from '@arzi/core/courtFormat';
import type { MatterBodyV1 } from '@arzi/core/matter';
import { emptyMatter } from '@arzi/core/matterOps';
import type { MarginOverride } from '@arzi/core/margins';
import { mmToInches } from '@arzi/core/margins';
import { loadCatalogue, resolveTemplate } from '@arzi/core/courtTemplate';
import { COURT_TEMPLATE_DATA, DEFAULT_COURT_TEMPLATE_ID } from '@arzi/core/templateData';
import { draftSettingsFromSet, setOwnPageValue, withDraftPageSettings } from '@arzi/core/pageSets';
import type { PageValues } from '@arzi/core/pageFormat';
import type { RunExport } from '../contract45';
import { useExport } from './useExport';

const NOW = '2026-12-12T10:00:00.000Z';
const passGate: ExportGate = { canExport: true, blockedBy: [], items: [] };

const shipped = (): CourtTemplateV1 => {
  const resolved = resolveTemplate(DEFAULT_COURT_TEMPLATE_ID, loadCatalogue(COURT_TEMPLATE_DATA),
    DEFAULT_COURT_TEMPLATE_ID);
  if (resolved === null) throw new Error('the shipped template is missing');
  return resolved.template;
};

type BuildInput = Parameters<RunExport>[0]['build'];
const capture = () => {
  const seen: { build?: BuildInput } = {};
  const steps: Parameters<RunExport>[1] = {
    gate: () => passGate,
    buildDocument: (input) => {
      seen.build = input;
      return { kind: 'case-document', sections: [], warnings: [] } as unknown as CaseDocument;
    },
    parts: () => new Map(),
    write: () => new Uint8Array([1]),
    save: vi.fn(),
  };
  return { seen, steps };
};

const withOwn = (own: Partial<PageValues>): MatterBodyV1 => {
  let settings = draftSettingsFromSet({ id: 'set-1', name: 'Invented set', values: { topMm: 20 }, updatedAt: NOW });
  for (const [key, value] of Object.entries(own)) settings = setOwnPageValue(settings, key as keyof PageValues, value);
  return withDraftPageSettings(emptyMatter(), settings);
};

const mount = (matter: MatterBodyV1, steps: Parameters<RunExport>[1], paperSize: 'A4' | 'legal' = 'A4') =>
  renderHook(() => {
    const [margins, setMargins] = useState<MarginOverride | null>(null);
    const state = useExport({
      matter, title: 'Invented writ', labels: new Map(), documentId: 'petition',
      onDocument: () => undefined, paperSize, onPaperSize: () => undefined,
      margins, onMargins: setMargins,
      citationGate: { allowed: true, blocking: [], unlisted: 0 }, importPending: false,
      now: () => NOW, newId: () => 'n1', onBackup: () => undefined, steps,
    });
    return state;
  });

describe('useExport margin defaults and override', () => {
  it('derives defaults from the effective template after the page settings', () => {
    const { steps } = capture();
    const { result } = mount(withOwn({}), steps);
    // The set fixes topMm at 20; the other three sides stay the shipped template's margins.
    expect(result.current.marginDefaults).toEqual({
      topIn: mmToInches(20),
      bottomIn: mmToInches(shipped().margins.bottomMm),
      leftIn: mmToInches(shipped().margins.leftMm),
      rightIn: mmToInches(shipped().margins.rightMm),
    });
  });

  it('a one-side edit keeps the other sides at the effective margins, and Reset prints what exports', async () => {
    const { seen, steps } = capture();
    const { result } = mount(withOwn({}), steps);
    const defaults = result.current.marginDefaults;
    if (defaults === null) throw new Error('no defaults');
    act(() => { result.current.onMargins({ ...defaults, leftIn: 2 }); });
    expect(result.current.template?.margins).toMatchObject({
      topMm: 20, bottomMm: shipped().margins.bottomMm, leftMm: 50.8, rightMm: shipped().margins.rightMm,
    });
    // Reset clears the override; the page setting's top margin and every other effective margin remain.
    act(() => { result.current.onMargins(null); });
    expect(result.current.margins).toBeNull();
    expect(result.current.template?.margins).toEqual({
      ...shipped().margins, topMm: 20,
    });
    await act(async () => { result.current.onExport(); });
    await waitFor(() => { expect(result.current.lastExportAt).toBe(NOW); });
    expect(seen.build?.template.margins).toEqual({ ...shipped().margins, topMm: 20 });
  });

  it('drops an override that leaves too little room and says so in the page notes', () => {
    const { steps } = capture();
    const { result } = mount(withOwn({}), steps);
    // 3 in + 3 in on A4 leaves 57.6 mm across, below the 60 mm minimum.
    act(() => { result.current.onMargins({ ...result.current.marginDefaults!, leftIn: 3, rightIn: 3 }); });
    expect(result.current.template?.margins.leftMm).toBe(shipped().margins.leftMm);
    expect(result.current.pageNotes.length).toBeGreaterThan(0);
  });
  // Review n21 finding 2 (Opus) and 5 (Sol): the file must print exactly what the screen reports. An override the
  // screen reports as dropped must not reach the build, so the Word file cannot disagree with its own page note.
  it('builds with no margins at all when the screen reports the override as dropped', async () => {
    const { seen, steps } = capture();
    const { result } = mount(withOwn({}), steps);
    act(() => { result.current.onMargins({ ...result.current.marginDefaults!, leftIn: 3, rightIn: 3 }); });
    expect(result.current.pageNotes.length).toBeGreaterThan(0);
    await act(async () => { result.current.onExport(); });
    await waitFor(() => { expect(result.current.lastExportAt).toBe(NOW); });
    expect(seen.build).toBeDefined();
    expect(seen.build?.margins).toBeUndefined();
    expect(seen.build?.template.margins.leftMm).toBe(shipped().margins.leftMm);
    expect(seen.build?.template.margins.rightMm).toBe(shipped().margins.rightMm);
  });

  it('builds with exactly the effective margins of the template when the override is accepted', async () => {
    const { seen, steps } = capture();
    const { result } = mount(withOwn({}), steps);
    act(() => { result.current.onMargins({ ...result.current.marginDefaults!, leftIn: 2 }); });
    await act(async () => { result.current.onExport(); });
    await waitFor(() => { expect(result.current.lastExportAt).toBe(NOW); });
    const effective = seen.build?.template.margins;
    expect(effective).toMatchObject({ leftMm: 50.8, topMm: 20 });
    // The unchanged sides keep the template's exact millimetres; they are not re-converted through inches.
    expect(seen.build?.margins).toEqual({
      topMm: effective?.topMm, bottomMm: effective?.bottomMm, leftMm: effective?.leftMm, rightMm: effective?.rightMm,
    });
    expect(seen.build?.margins?.rightMm).toBe(shipped().margins.rightMm);
  });
});
