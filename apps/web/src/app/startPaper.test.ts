// F1: save the source first, stop on any failure, create once. The builder is a fake here, so this piece does not wait
// for it. Invented data only.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { emptyMatter } from '@arzi/core/matterOps';
import type { MatterBodyV1 } from '@arzi/core/matter';
import type { DraftRecord } from '@arzi/core/types';
import type { CarryChoice, PaperForm, StartPaperDeps } from '../contractNewPaper';
import { startPaper } from './startPaper';

const { build } = vi.hoisted(() => ({ build: vi.fn() }));
vi.mock('@arzi/core/newPaper', () => ({ buildPaperFromCase: build }));

const AT = '2031-03-01T10:00:00.000Z';
const BUILT: MatterBodyV1 = { ...emptyMatter(), bareFacts: 'Built.' };
const STORED: MatterBodyV1 = { ...emptyMatter(), bareFacts: 'The newest text.' };
const record = (body: Record<string, unknown>, deleted = false): DraftRecord => ({ schemaVersion: 1, body, meta: { id: 'old',
  title: 'Invented matter', status: 'in_progress', dueDate: null, urgent: false, nextDate: null, orderNote: '', paperSize: 'legal',
  createdAt: AT, updatedAt: AT, versions: { d: 1 }, revision: 1, deleted } });
const FORM: PaperForm = { title: 'Early hearing', paperSize: 'A4', docType: 'early_hearing_application', draftLanguage: 'hi' };
const CHOICE: CarryChoice = { picks: { parties: true, court: true, case_number: true, advocate: true, facts: false, chronology: false,
  impugned_order: false, bare_facts: true }, roles: { a: 'petitioner' }, rolesConfirmed: true };
const setup = (over: Partial<StartPaperDeps> = {}) => {
  const steps: string[] = [];
  const create = vi.fn<StartPaperDeps['create']>(async () => { steps.push('create'); return 'made'; });
  const deps: StartPaperDeps = { flush: async () => { steps.push('flush'); return true; },
    read: async () => { steps.push('read'); return record(STORED); }, create, ...over };
  return { deps, steps, create };
};
beforeEach(() => { build.mockReset(); build.mockReturnValue(BUILT); });

describe('startPaper', () => {
  it('saves the open draft first, builds from what is stored and creates once', async () => {
    const { deps, steps, create } = setup();
    expect(await startPaper(FORM, CHOICE, deps)).toEqual({ ok: true, id: 'made' });
    expect(steps).toEqual(['flush', 'read', 'create']);
    expect(build).toHaveBeenCalledExactlyOnceWith({ source: STORED, sourceId: 'old', picks: CHOICE.picks,
      roles: CHOICE.roles, sourceTitle: 'Invented matter' });
    // Decision (F1 join): the builder sets body.caseLink from the source id; startPaper writes its result unchanged.
    expect(create).toHaveBeenCalledExactlyOnceWith(FORM, BUILT);
  });

  it('stops with its reason, reads nothing after a failed save and creates nothing', async () => {
    const read = vi.fn(async () => record(STORED));
    const fail = async (): Promise<never> => { throw new Error('x'); };
    const cases: [string, Partial<StartPaperDeps>][] = [
      ['not_saved', { flush: async () => false, read }],
      ['not_saved', { flush: fail, read }],
      ['not_found', { read: async () => null }],
      ['not_found', { read: async () => record(STORED, true) }],
      // Review L5: a read that throws is a read failure (not_readable), not a missing record.
      ['not_readable', { read: fail }],
      ['not_readable', { read: async () => record({ kind: 'matter', version: 9 }) }],
    ];
    for (const [reason, over] of cases) {
      const { deps, create } = setup(over);
      expect(await startPaper(FORM, CHOICE, deps), reason).toEqual({ ok: false, reason });
      expect(create, reason).not.toHaveBeenCalled();
    }
    expect(read).not.toHaveBeenCalled();
  });

  it('says when the new draft was not made', async () => {
    const failed = { ok: false, reason: 'not_created' };
    expect(await startPaper(FORM, CHOICE, setup({ create: async () => null }).deps)).toEqual(failed);
    expect(await startPaper(FORM, CHOICE, setup({ create: async () => { throw new Error('x'); } }).deps)).toEqual(failed);
    build.mockImplementation(() => { throw new Error('x'); });
    const { deps, create } = setup();
    expect(await startPaper(FORM, CHOICE, deps)).toEqual(failed);
    expect(create).not.toHaveBeenCalled();
  });

  it('passes the source id and its stored body to the builder instead of writing the link itself', async () => {
    const linked = record({ ...STORED, caseLink: { root: 'case-root', sourceDraftId: 'earlier' } });
    const { deps, create } = setup({ read: async () => linked });
    expect(await startPaper(FORM, CHOICE, deps)).toEqual({ ok: true, id: 'made' });
    expect(build).toHaveBeenCalledExactlyOnceWith({
      source: expect.objectContaining({ caseLink: { root: 'case-root', sourceDraftId: 'earlier' } }),
      sourceId: 'old', picks: CHOICE.picks, roles: CHOICE.roles, sourceTitle: 'Invented matter',
    });
    expect(create).toHaveBeenCalledExactlyOnceWith(FORM, BUILT);
  });

  it('passes the source title to the builder, so a party named only there becomes a hidden word', async () => {
    const actual = await vi.importActual<typeof import('@arzi/core/newPaper')>('@arzi/core/newPaper');
    build.mockImplementation(actual.buildPaperFromCase);
    const body = { ...STORED, parties: [{ id: 'b', role: 'respondent', order: 1, name: 'Mirel Tandakar', aliases: [], description: '' }] };
    const source = record(body, false);
    const titled = { ...source, meta: { ...source.meta, title: 'Mirel Tandakar v Invented Board' } };
    const { deps, create } = setup({ read: async () => titled });
    const choice: CarryChoice = { ...CHOICE, picks: { ...CHOICE.picks, parties: false }, roles: {}, rolesConfirmed: false };
    expect(await startPaper(FORM, choice, deps)).toEqual({ ok: true, id: 'made' });
    const made = create.mock.calls[0]?.[1];
    expect(made?.parties.find((one) => one.id === 'b')).toMatchObject({ name: 'Mirel Tandakar', hidden: true });
  });

  it('starts from an untouched draft, which is stored without a body', async () => {
    expect(await startPaper(FORM, CHOICE, setup({ read: async () => record({}) }).deps)).toEqual({ ok: true, id: 'made' });
    expect(build.mock.calls[0]?.[0]).toMatchObject({ source: emptyMatter() });
  });
  it('puts a paper made from a copy into the case that the copy goes by', async () => {
    build.mockReturnValue({ ...BUILT, caseLink: { root: 'old', sourceDraftId: 'old' } });
    const { deps, create } = setup({ rootId: 'first' });
    await startPaper(FORM, CHOICE, deps);
    expect(create.mock.calls[0]?.[1].caseLink).toEqual({ root: 'first', sourceDraftId: 'old' });
  });
});
