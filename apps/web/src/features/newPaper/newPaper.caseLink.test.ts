// F1 join: a paper made by "New paper from this case" records where it came from in its meta: caseId is the
// source's own caseId when it has one and its id otherwise, sourceDraftId is the source's meta.id. caseOf reads that
// link back. These tests need L1's fields and are expected to fail until they land. Invented data only.
import { describe, expect, it } from 'vitest';
import type { DraftMeta, DraftRecord } from '@arzi/core/types';
import { emptyMatter } from '@arzi/core/matterOps';
import type { CarryChoice, PaperForm } from '../../contractNewPaper';
import { startPaper } from '../../app/startPaper';
import { DEVICE, fakeStore } from '../../app/appFakes';

const AT = '2031-03-01T10:00:00.000Z';
const SOURCE_ID = 'case-src-1';
const NEW_ID = 'paper-new-1';

const SOURCE_BODY = {
  ...emptyMatter(),
  parties: [
    { id: 'a', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: 'Shopkeeper' },
    { id: 'b', role: 'respondent', order: 2, name: 'Mirel Tandakar', aliases: [], description: '' },
  ],
  bareFacts: 'The shop of Zorvan Quillfeather stands beside the invented market.',
  caseDetails: { court: 'Invented High Court', bench: 'Bench Two', caseNumber: 'Writ C 17 of 2031',
    advocateName: 'Advocate Example', advocateEnrolment: 'E/17/2031' },
};

const FORM: PaperForm = { title: 'Invented follow-up paper', paperSize: 'A4' };
const CHOICE: CarryChoice = {
  picks: { parties: true, court: true, case_number: true, advocate: true, facts: true, chronology: true,
    impugned_order: true, bare_facts: true },
  roles: {}, rolesConfirmed: false,
};

const baseMeta = (id: string, title: string): DraftMeta => ({
  id, title, status: 'in_progress', dueDate: null, urgent: false, nextDate: null, orderNote: '', paperSize: 'A4',
  createdAt: AT, updatedAt: AT, versions: { [DEVICE]: 1 }, revision: 1, deleted: false,
});

const sourceRecord = (meta?: Partial<DraftMeta>): DraftRecord => ({
  schemaVersion: 1,
  meta: { ...baseMeta(SOURCE_ID, 'Invented source case'), ...(meta ?? {}) },
  body: structuredClone(SOURCE_BODY) as Record<string, unknown>,
});

/** Runs startPaper with a create that keeps whatever meta fields startPaper hands it beside the base meta. */
const makeNewPaper = async (source: DraftRecord): Promise<DraftRecord> => {
  const { store, rows } = fakeStore([source]);
  const result = await startPaper(FORM, CHOICE, {
    flush: async () => true,
    read: async () => store.get(source.meta.id),
    // Extra arguments are read so a create that receives the link fields writes them into the new draft's meta.
    create: async (form, startBody, ...rest: unknown[]) => {
      const passed: Record<string, unknown> = {};
      for (const one of rest) {
        if (typeof one === 'object' && one !== null && !Array.isArray(one)) Object.assign(passed, one);
      }
      const meta = { ...baseMeta(NEW_ID, form.title), ...passed } as DraftMeta;
      await store.put({ schemaVersion: 1, meta, body: startBody as unknown as Record<string, unknown> });
      return NEW_ID;
    },
  });
  expect(result).toEqual({ ok: true, id: NEW_ID });
  const made = rows.get(NEW_ID);
  if (made === undefined) throw new Error('the new paper was not stored');
  return made;
};

const linkOf = (record: DraftRecord): { caseId?: string; sourceDraftId?: string } => {
  const m = record.meta as unknown as Record<string, unknown>;
  return { caseId: m.caseId as string | undefined, sourceDraftId: m.sourceDraftId as string | undefined };
};

// Loaded by a dynamic import so typecheck and lint pass before packages/core/src/newPaperCase exists.
const caseOfModule = '../../../../../packages/core/src/newPaperCase';
const loadCaseOf = async (): Promise<(m: { id: string; caseId?: string }) => string> => {
  const mod = await import(/* @vite-ignore */ caseOfModule) as { caseOf: (m: { id: string; caseId?: string }) => string };
  return mod.caseOf;
};

describe('case link fields (until L1 lands)', () => {
  // until L1 adds meta.caseId and meta.sourceDraftId (F1 join)
  it.fails('records sourceDraftId and the source id as caseId when the source has no caseId', async () => {
    const made = await makeNewPaper(sourceRecord());
    expect(linkOf(made)).toEqual({ caseId: SOURCE_ID, sourceDraftId: SOURCE_ID });
  });

  // until L1 adds meta.caseId and meta.sourceDraftId (F1 join)
  it.fails('passes on the source caseId when the source itself has one', async () => {
    const source = sourceRecord({ caseId: 'c-9' } as Partial<DraftMeta>);
    const made = await makeNewPaper(source);
    expect(linkOf(made)).toEqual({ caseId: 'c-9', sourceDraftId: SOURCE_ID });
  });

  // until L1 adds meta.caseId and meta.sourceDraftId (F1 join)
  it.fails('caseOf returns caseId when present and id otherwise', async () => {
    const caseOf = await loadCaseOf();
    expect(caseOf({ id: 'd-1', caseId: 'c-9' })).toBe('c-9');
    expect(caseOf({ id: 'd-1' })).toBe('d-1');
    expect(caseOf({ id: 'd-2', caseId: undefined })).toBe('d-2');
  });
});
