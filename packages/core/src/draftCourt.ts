// The court and bench picked when a draft was made (the court template chosen in the new-draft form: the default
// template is the Lucknow Bench, 'delhi-hc' is the Delhi High Court). The Brief's Court and counsel step shows them
// in its Court and Bench fields from the moment the draft opens, so the step asks nothing the app already knows.
// A field the advocate typed is never replaced: only a blank field takes the template's own court or bench.
import type { MatterBodyV1 } from './matter';

export interface DraftCourt {
  /** The court the template belongs to, in the words the Court field asks for. */
  readonly court: string;
  /** The bench of that court; '' when the template names no separate bench. */
  readonly bench: string;
}

// Keyed by court template id; the default (absent templateId) is the Lucknow Bench template.
const BY_TEMPLATE: Readonly<Record<string, DraftCourt>> = {
  default: { court: 'Allahabad High Court', bench: 'Lucknow Bench' },
  'delhi-hc': { court: 'Delhi High Court', bench: '' },
};

/** The court and bench of a draft's court template; null for a template this build does not know. */
export const draftCourtOf = (templateId: string | undefined): DraftCourt | null => {
  const key = typeof templateId === 'string' && templateId !== '' ? templateId : 'default';
  return Object.hasOwn(BY_TEMPLATE, key) ? (BY_TEMPLATE[key] ?? null) : null;
};

// Only a field that was never written takes the template. A field the advocate cleared is stored as '' and stays
// empty: filling it again on every draw is what kept a cleared Court or Bench from staying empty.
const neverWritten = (text: string | undefined): boolean => text === undefined;

/**
 * The matter with the template's court and bench standing in the fields of Court and bench while those fields were
 * never written. Text the advocate typed, or cleared, stays exactly as it stands. A matter that changes nothing is
 * returned as it was.
 */
export const withDraftCourt = (matter: MatterBodyV1): MatterBodyV1 => {
  const picked = draftCourtOf(matter.templateId);
  if (picked === null) return matter;
  const d = matter.caseDetails ?? {};
  const court = neverWritten(d.court) && picked.court !== '' ? picked.court : undefined;
  // The template's bench belongs to the template's own court only: a draft saved with another court keeps its
  // bench as it stands (empty when never written), so opening it never adds a bench of a different court.
  const ownCourt = neverWritten(d.court) || d.court === picked.court;
  const bench = ownCourt && neverWritten(d.bench) && picked.bench !== '' ? picked.bench : undefined;
  if (court === undefined && bench === undefined) return matter;
  return {
    ...matter,
    caseDetails: { ...d, ...(court === undefined ? {} : { court }), ...(bench === undefined ? {} : { bench }) },
  };
};
