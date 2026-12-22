// F1: one press of Create in "New paper from this case". Contract: ../contractNewPaper.ts.
//
// The order is fixed: flush the open draft, read its stored record, read the body with parseMatterBody, build the new
// body with buildPaperFromCase, create. A step that fails or throws stops with its reason and nothing is created. The
// open draft is only read. Nothing here reaches the relay. A record without a body, which version 1 stores for an
// untouched draft, is an empty matter and not a failure.
import type { DraftRecord } from '@arzi/core/types';
import type { MatterBodyV1 } from '@arzi/core/matter';
import { parseMatterBody } from '@arzi/core/matterOps';
import { buildPaperFromCase } from '@arzi/core/newPaper';
import { readCaseLink } from '@arzi/core/newPaperCase';
import type { StartPaper } from '../contractNewPaper';

export const startPaper: StartPaper = async (form, choice, deps) => {
  let saved: boolean;
  try {
    saved = (await deps.flush()) === true;
  } catch {
    saved = false;
  }
  if (!saved) return { ok: false, reason: 'not_saved' };

  let record: DraftRecord | null;
  try {
    record = await deps.read();
  } catch {
    return { ok: false, reason: 'not_readable' };
  }
  if (record === null || record.meta.deleted) return { ok: false, reason: 'not_found' };

  const parsed = parseMatterBody(record.body);
  if (!parsed.ok) return { ok: false, reason: 'not_readable' };

  // The new paper's body carries the case link: the root of the source's link, else the source's own id, and the
  // id of the draft it came from. The source is only read, never written, and its title counts as carried text.
  const sourceLink = readCaseLink((parsed.matter as unknown as Record<string, unknown>).caseLink);
  const caseLink = { root: sourceLink?.root ?? record.meta.id, sourceDraftId: record.meta.id };
  let startBody: MatterBodyV1;
  try {
    const built = buildPaperFromCase({ source: parsed.matter, picks: choice.picks, roles: choice.roles,
      sourceTitle: record.meta.title });
    startBody = { ...built, caseLink };
  } catch {
    return { ok: false, reason: 'not_created' };
  }

  let id: string | null;
  try {
    id = await deps.create(form, startBody);
  } catch {
    return { ok: false, reason: 'not_created' };
  }
  if (id === null) return { ok: false, reason: 'not_created' };
  return { ok: true, id };
};
