// The vakalatnama beside a draft: its own switch, its own file, and no wait for the draft's own checks.
import { describe, expect, it, vi } from 'vitest';
import { emptyMatter } from '@arzi/core/matterOps';
import { COURT_TEMPLATE_DATA } from '@arzi/core/templateData';
import type { CourtTemplateV1 } from '@arzi/core/courtFormat';
import type { CaseDocument } from '@arzi/core/document';
import type { RunExport } from '../contract45';
import { readDraftTools, saveVakalatnama } from './DraftTools';

const template = structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1;
const matter = (name = 'Invented Rohan') => ({ ...emptyMatter(), bareFacts: 'Draft words',
  parties: [{ id: 'p1', role: 'petitioner' as const, order: 1, name, aliases: [], description: '' }],
  fieldValues: { 'vakalatnama.advocates': 'Invented Mira', 'vakalatnama.settle': 'yes' } });
const input = (m = matter()): Parameters<RunExport>[0] => {
  let n = 0;
  return { fileName: 'Invented writ.docx', gateInput: {} as Parameters<RunExport>[0]['gateInput'],
    build: { matter: m, document: 'petition', template, usedFallback: false, unconfirmed: [], paperSize: 'A4', title: 'Invented writ', labels: new Map(),
      now: '2026-12-23T09:00:00.000Z', newId: () => `n${(n += 1)}`,
      values: { advocateName: null, advocateEnrolment: null, place: null, date: null, caseNumber: null, deponent: null } } };
};
const steps = () => {
  const parts = vi.fn<(doc: CaseDocument) => unknown>(() => ({}));
  const save = vi.fn<(file: { fileName: string }) => void>();
  const gate = vi.fn(() => { throw new Error('the draft is not asked'); });
  const buildDocument = vi.fn(() => { throw new Error('the draft is not built'); });
  return { parts, save, gate, buildDocument, write: () => new Uint8Array([1]) };
};
type Steps = Parameters<RunExport>[1];

describe('the vakalatnama tool', () => {
  it('is offered only when the new papers are switched on', () => {
    expect(readDraftTools({})).toEqual([]);
    expect(readDraftTools({ VITE_NEW_PAPERS: 'on' })).toEqual(['vakalatnama']);
  });
  it('saves one file of its own name from the typed particulars, without the draft gate or the draft text', async () => {
    const d = steps();
    expect(await saveVakalatnama(matter(), input(), d as unknown as Steps)).toBe('saved');
    expect(d.save.mock.calls[0]?.[0].fileName).toBe('Invented writ vakalatnama.docx');
    const text = JSON.stringify(d.parts.mock.calls[0]?.[0]);
    expect(text).toContain('Invented Mira');
    expect(text).toContain('compromise');
    expect(text).not.toContain('Draft words');
  });
  it('asks for a court template first, and refuses a file that would print a hidden name’s token', async () => {
    const d = steps();
    expect(await saveVakalatnama(matter(), null, d as unknown as Steps)).toBe('no_template');
    expect(await saveVakalatnama(matter('{{PARTY_1}}'), input(matter('{{PARTY_1}}')), d as unknown as Steps)).toBe('hidden_name');
    expect(d.save).not.toHaveBeenCalled();
  });
});
