// What still stands open on a paper that is otherwise ready: a drafted section out of date, a section that still names
// a party as the register no longer does, or facts and dates the advocate has not confirmed. Read here once, from the
// draft itself, so the verdict and the button say the same points in the same order.
import type { DocTypeDefinition } from '@arzi/core/doctype';
import type { ChequeDateProblem } from '@arzi/core/cheque/contract';
import type { MatterBodyV1, Party, SectionId } from '@arzi/core/matter';
import { factsLeftOut } from '@arzi/core/sections';
import { unconfirmedChronology } from '@arzi/core/printedTexts';
import { BASIS_STALE_REASON, namesParty, PARTY_NAME_REASON, reasonsOf } from '@arzi/core/staleReasons';
import { VERIFICATION_SOURCE_CHANGED_REASON } from '@arzi/core/buildDocument';
import { wrongNames } from '../../drafting/partyNames';

export type RenamedSide = 'petitioner' | 'respondent' | 'party';

export interface OpenPoint {
  /** Stable for the render: the same open point says the same thing across redraws. */
  key: string;
  kind: 'out_of_date' | 'renamed' | 'facts' | 'cheque';
  sectionIds: readonly SectionId[];
  facts?: number;
  dates?: number;
  side?: RenamedSide;
  why?: 'fact' | 'case' | 'basis' | 'verification';
  /** Only on the section 138 notice: a late notice with its two dates, or a date that cannot be used. */
  cheque?: { issue: 'late' | 'maybe_late'; noticeDate: string; lastDay: string }
    | { issue: 'date_problem'; problem: ChequeDateProblem };
}

const sideOf = (party: Party): 'petitioner' | 'respondent' | null => {
  const role = party.roleChosen === false ? null : party.role;
  return role === 'petitioner' ? 'petitioner'
    : role === 'respondent' || role === 'proforma_respondent' ? 'respondent' : null;
};

/** Which side lost a name the register no longer carries: the old register read beside the new one. */
export const renamedSide = (known: readonly Party[], now: readonly Party[]): RenamedSide => {
  const sides = (['petitioner', 'respondent'] as const)
    .filter((side) => wrongNames(known.filter((party) => sideOf(party) === side), now, false).length > 0);
  return sides.length === 1 ? sides[0]! : 'party';
};

/** The points in the order the verdict names them: out of date, a party renamed, then facts and dates unconfirmed. */
export const openPoints = (matter: MatterBodyV1, definition: DocTypeDefinition | null,
  knownParties: readonly Party[] = []): OpenPoint[] => {
  if (definition === null) return [];
  const outOfDate: SectionId[] = [];
  let why: 'fact' | 'case' | 'basis' | 'verification' | null = null;
  const renamed: SectionId[] = [];
  for (const section of definition.sections) {
    if (section.source !== 'model') continue;
    const draft = matter.sections[section.key];
    if (draft?.status !== 'stale') continue;
    const reasons = reasonsOf(draft.staleBecause);
    const other = reasons.find((reason) => reason !== PARTY_NAME_REASON);
    if (other !== undefined) {
      outOfDate.push(section.key);
      if (why === null || why === undefined) {
        why = other === 'a fact changed' ? 'fact'
          : other === BASIS_STALE_REASON ? 'basis'
            : other === VERIFICATION_SOURCE_CHANGED_REASON ? 'verification' : 'case';
      }
    }
    if (namesParty(draft.staleBecause)) renamed.push(section.key);
  }
  const points: OpenPoint[] = [];
  if (outOfDate.length > 0) {
    points.push({ key: 'out_of_date', kind: 'out_of_date', sectionIds: outOfDate, why: why ?? 'case' });
  }
  if (renamed.length > 0) {
    points.push({ key: 'renamed', kind: 'renamed', sectionIds: renamed,
      side: renamedSide(knownParties, matter.parties) });
  }
  const facts = factsLeftOut(matter);
  const dates = unconfirmedChronology(matter).length;
  if (facts > 0 || dates > 0) {
    points.push({ key: 'facts', kind: 'facts', sectionIds: [], facts, dates });
  }
  return points;
};
