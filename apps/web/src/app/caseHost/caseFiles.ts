// The writes of the wiring that touch the case store, or a draft that is not open. Each answers instead of throwing.
import { emptyCase } from '@arzi/core/caseEntries';
import { caseOf } from '@arzi/core/newPaperCase';
import { papersOfCase, withoutCase } from '@arzi/core/caseMembership';
import { peopleWithParties } from '@arzi/core/casePeople';
import { readCaseRecord } from '@arzi/core/caseState';
import type { CaseMatter, CaseStamp } from '@arzi/core/caseTypes';
import { bumpVersion } from '@arzi/core/drafts';
import type { Party } from '@arzi/core/matter';
import { parseMatterBody } from '@arzi/core/matterOps';
import type { DraftRecord } from '@arzi/core/types';
import type { DraftStore } from '../../contract';
import type { CaseStore } from '../../contractCaseRegister';
import type { CaseHost, HostPaper } from './contract';

/** Makes the record of a case and answers its id, or null when nothing was stored.
 *  inCase false: a new case. An id that another case holds, or a deleted one, is left alone and a fresh id is used.
 *  inCase true: the paper already names this case, so only wantedId can serve: a record that is there by now (from a
 *  sync) is joined as it is, a deleted case can't be started again, and a record that is not here is not made (the
 *  real case lives on another device and a fresh empty record under its id would replace it on the next sync). */
export const startCase = async (store: CaseStore, i: { wantedId: string; inCase: boolean; name: string;
  parties: readonly Party[]; stamp: CaseStamp }): Promise<string | null> => {
  const name = i.name.trim();
  if (name === '') return null;
  const make = async (id: string): Promise<'made' | 'held' | 'deleted' | 'gone'> => {
    let answer: 'made' | 'held' | 'deleted' | 'gone' = 'held';
    await store.update(id, (stored) => {
      if (stored !== null) {
        answer = readCaseRecord(stored)?.deleted === true ? 'deleted' : 'held';
        return null;
      }
      if (i.inCase) {
        answer = 'gone';
        return null;
      }
      answer = 'made';
      return { ...emptyCase(id, name, i.stamp), people: [...peopleWithParties([], i.parties, i.stamp)] };
    });
    return answer;
  };
  try {
    const first = await make(i.wantedId);
    if (first === 'made' || (i.inCase && first === 'held')) return i.wantedId;
    if (i.inCase) return null;
    const fresh = i.stamp.newId();
    return await make(fresh) === 'made' ? fresh : null;
  } catch {
    return null;
  }
};

/** The live cases, by name, with the number of their live papers. */
export const listCases = async (store: CaseStore, drafts: readonly DraftRecord[]):
  Promise<{ id: string; name: string; papers: number }[]> => (await store.all())
  .map((one) => readCaseRecord(one))
  .filter((one) => one !== null)
  .filter((one) => !one.deleted)
  .map((one) => ({ id: one.id, name: one.name.value, papers: papersOfCase(one.id, drafts).length }))
  .sort((a, b) => a.name.localeCompare(b.name) || (a.id < b.id ? -1 : 1));

/** After "Delete this case": frees every paper that names the case, those taken out as well, so each can join another
 *  case. Goes on past a paper that could not be written. Answers how many papers could not be freed; 0 when all were.
 *  The open paper counts as one when its editor refuses; when the drafts can't be read, one more stands for them. */
export const releasePapers = async (host: CaseHost, paper: HostPaper, caseId: string): Promise<number> => {
  let notFreed = paper.edit(withoutCase) ? 0 : 1;
  let drafts: readonly DraftRecord[];
  try {
    drafts = await host.readDrafts();
  } catch {
    return notFreed + 1;
  }
  for (const draft of drafts) {
    const body = draft.body as Record<string, unknown>;
    if (draft.meta.id === paper.draftId || draft.meta.deleted || caseOf(draft) !== caseId) continue;
    if (body.caseRegister === undefined && body.caseLink === undefined) continue;
    const stored = await host.writeDraft(draft.meta.id, withoutCase).catch(() => false);
    if (!stored) notFreed += 1;
  }
  return notFreed;
};

const TRIES = 3;
/** Changes the stored body of a draft that no editor holds. Another writer's newer words are read again first. */
export const writeDraftBody = async (store: Pick<DraftStore, 'get' | 'replaceIf'>, draftId: string,
  change: (body: CaseMatter) => CaseMatter, io: { deviceId: string; now(): string }): Promise<boolean> => {
  try {
    for (let tried = 0; tried < TRIES; tried += 1) {
      const held = await store.get(draftId);
      if (held === null || held.meta.deleted) return false;
      const parsed = parseMatterBody(held.body);
      if (!parsed.ok) return false;
      const next = change(parsed.matter);
      if (next === parsed.matter) return true;
      const record: DraftRecord = { ...held, body: next, meta: bumpVersion(held.meta, io.deviceId, io.now()) };
      if (await store.replaceIf(draftId, held.meta.versions, record)) return true;
    }
  } catch {
    // A store that fails has stored nothing.
  }
  return false;
};
