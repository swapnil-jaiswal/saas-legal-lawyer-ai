// The court and bench picked when a draft was made (the court template chosen in the new-draft form: the default
// template is the Lucknow Bench, 'delhi-hc' is the Delhi High Court). The Brief's Court and counsel step shows them
// in its Court and Bench fields from the moment the draft opens, so the step asks nothing the app already knows.
// A field the advocate typed is never replaced: only a blank field takes the template's own court or bench.
import type { MatterBodyV1 } from './matter';
import { definitionFor, printsBenchLine } from './buildDocument';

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

/**
 * True when a Court or Bench value is one the court templates fill in themselves (draftCourtOf): such a value
 * written beside the other app fields is not the advocate's typed words.
 */
export const isTemplateCourtValue = (field: 'court' | 'bench', value: string): boolean =>
  value !== '' && Object.values(BY_TEMPLATE).some((one) => one[field] === value);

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

/**
 * The court and bench written into a new draft at the moment it is made, as ordinary field values the advocate sees
 * and edits in Court and counsel. Only the fields the chosen template sets are written (a template with no bench
 * writes no bench), and only a field that was never written. A paper whose own type prints no bench line gets no
 * bench: a district paper has no bench.
 */
export const withNewDraftCourt = (matter: MatterBodyV1, docType?: string): MatterBodyV1 => {
  const picked = draftCourtOf(matter.templateId);
  if (picked === null) return matter;
  const document = docType ?? matter.docTypeId ?? 'petition';
  const definition = definitionFor(document);
  // A paper with no court (a notice) never gets one, and a paper the new-draft form offered no court choice for
  // (any document type other than the writ petition, unless a court template was named for it) keeps the court
  // its form left out: a district paper's own court question asks it.
  if (definition === null || definition.forum === 'no_forum') return matter;
  const offered = document === 'petition' || matter.templateId !== undefined;
  if (!offered) return matter;
  const d = matter.caseDetails ?? {};
  const court = neverWritten(d.court) && picked.court !== '' ? picked.court : undefined;
  const ownCourt = neverWritten(d.court) || d.court === picked.court;
  const printsBench = printsBenchLine(definition);
  const bench = ownCourt && printsBench && neverWritten(d.bench) && picked.bench !== '' ? picked.bench : undefined;
  if (court === undefined && bench === undefined) return matter;
  return {
    ...matter,
    caseDetails: { ...d, ...(court === undefined ? {} : { court }), ...(bench === undefined ? {} : { bench }) },
  };
};

/**
 * The body as it is to be saved, without the template's court or bench that only stand on the screen: while the
 * stored draft never had the field written and the body still holds exactly the value withDraftCourt showed, that
 * field is taken out again. A value the advocate typed is kept. Without this, saving any other field would write
 * the shown court and bench into the draft, and a save refused for another device's words would see a difference
 * the advocate never typed (the autosave tests: one save, none for an unchanged body, no conflict copy).
 */
export const withoutShownDraftCourt = (next: MatterBodyV1, shown: MatterBodyV1, stored: MatterBodyV1): MatterBodyV1 => {
  const d = next.caseDetails;
  if (d === undefined) return next;
  const s = stored.caseDetails ?? {};
  const w = shown.caseDetails ?? {};
  const dropCourt = s.court === undefined && w.court !== undefined && d.court === w.court;
  const dropBench = s.bench === undefined && w.bench !== undefined && d.bench === w.bench;
  if (!dropCourt && !dropBench) return next;
  const caseDetails = { ...d };
  if (dropCourt) delete caseDetails.court;
  if (dropBench) delete caseDetails.bench;
  if (stored.caseDetails === undefined && Object.keys(caseDetails).length === 0) {
    const body: MatterBodyV1 = { ...next };
    delete body.caseDetails;
    return body;
  }
  return { ...next, caseDetails };
};
