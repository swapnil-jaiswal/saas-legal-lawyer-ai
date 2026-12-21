// The export resolves the Delhi High Court template from the draft's own templateId, so the Word file is built from
// the Delhi margins, font, spacing and court lines. Absent templateId keeps the Lucknow default.
import { describe, expect, it, vi } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { ExportGate } from '@arzi/core/export';
import type { CaseDocument } from '@arzi/core/document';
import type { CourtTemplateV1 } from '@arzi/core/courtFormat';
import { emptyMatter } from '@arzi/core/matterOps';
import type { RunExport } from '../contract45';
import { useExport } from './useExport';

const NOW = '2026-12-12T10:00:00.000Z';
const passGate: ExportGate = { canExport: true, blockedBy: [], items: [] };

const capture = () => {
  const templates: CourtTemplateV1[] = [];
  const steps: Parameters<RunExport>[1] = {
    gate: () => passGate,
    buildDocument: (input) => {
      templates.push(input.template);
      return { kind: 'case-document', sections: [], warnings: [] } as unknown as CaseDocument;
    },
    parts: () => new Map(),
    write: () => new Uint8Array([1, 2, 3]),
    save: vi.fn(),
  };
  return { templates, steps };
};

const mount = (templateId: string | undefined, steps: Parameters<RunExport>[1]) =>
  renderHook(() => useExport({
    matter: { ...emptyMatter(), ...(templateId === undefined ? {} : { templateId }) },
    title: 'Invented writ', labels: new Map(), documentId: 'petition', onDocument: () => undefined,
    paperSize: 'A4', onPaperSize: () => undefined,
    citationGate: { allowed: true, blocking: [], unlisted: 0 }, importPending: false,
    now: () => NOW, newId: () => 'n1', onBackup: () => undefined, steps,
  }));

describe('useExport and the Delhi High Court template', () => {
  it('resolves the Delhi template from the draft and hands it to the build', async () => {
    const { templates, steps } = capture();
    const { result } = mount('delhi-hc', steps);
    expect(result.current.template?.id).toBe('delhi-hc');
    expect(result.current.templateName).toBe('Delhi High Court');
    expect(result.current.usedFallback).toBe(false);
    expect(result.current.template?.margins).toMatchObject({ topMm: 20, bottomMm: 20, leftMm: 40, rightMm: 40 });
    expect(result.current.template?.body).toMatchObject({ fontFamily: 'Times New Roman', fontSizePt: 14,
      lineSpacingMultiple: 1.5 });

    await act(async () => { result.current.onExport(); });
    await waitFor(() => expect(steps.save).toHaveBeenCalled());
    expect(templates[0]?.id).toBe('delhi-hc');
    expect(templates[0]?.causeTitle.courtLines).toEqual(['IN THE HIGH COURT OF DELHI AT NEW DELHI']);
  });

  it('keeps the Lucknow default when the draft names no template', () => {
    const { steps } = capture();
    const { result } = mount(undefined, steps);
    expect(result.current.template?.id).toBe('default');
    expect(result.current.templateName).toBe('Lucknow Bench (provisional)');
    expect(result.current.usedFallback).toBe(false);
  });
});
