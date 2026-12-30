// A new draft takes the advocate's own details from Settings ("My details", kept in this browser for the account):
// the advocate's name and enrolment, the place, and the address for service and phone into the fields of the paper
// that prints them (the vakalatnama's own address and mobile). Only a field the draft never held takes a value, and
// the draft keeps the names of the case-details fields that came from there so the form can say so once. The court
// and bench come from the chosen template only (draftCourt.ts).
import type { CaseDetails, MatterBodyV1 } from './matter';
import { FIELD_PREFIX } from './vakalatnama/contract';
import { definitionFor } from './buildDocument';

export interface MyDetailsFill {
  name?: string;
  enrolment?: string;
  address?: string;
  place?: string;
  phone?: string;
}

const text = (value: string | undefined): string => (typeof value === 'string' ? value.trim() : '');

/** The matter with every never-written detail that My details holds, and the fields that were filled. */
export const withMyDetails = (matter: MatterBodyV1, fill: MyDetailsFill): MatterBodyV1 => {
  const d = matter.caseDetails ?? {};
  const add: Partial<CaseDetails> = {};
  const used: string[] = [];
  const put = (field: keyof CaseDetails, value: string | undefined): void => {
    const v = text(value);
    if (v === '' || d[field] !== undefined) return;
    (add as Record<string, string>)[field] = v;
    used.push(field);
  };
  put('advocateName', fill.name);
  put('advocateEnrolment', fill.enrolment);
  put('place', fill.place);
  // The vakalatnama prints the advocate's address for service and mobile: a new draft takes them there, into its
  // own ordinary field values, unless the draft already holds one.
  const stored = matter.fieldValues ?? {};
  const addValues: Record<string, string> = {};
  const paperField = (key: string, value: string | undefined): void => {
    const v = text(value);
    if (v === '' || stored[key] !== undefined) return;
    addValues[key] = v;
  };
  // A notice offers no vakalatnama and prints neither field, so its draft takes neither.
  if (definitionFor(matter.docTypeId ?? 'petition')?.family !== 'notice') {
    paperField(`${FIELD_PREFIX}address`, fill.address);
    paperField(`${FIELD_PREFIX}mobile`, fill.phone);
  }
  if (used.length === 0 && Object.keys(addValues).length === 0) return matter;
  const before = Array.isArray(matter.myDetailsFields) ? matter.myDetailsFields : [];
  const next: MatterBodyV1 = { ...matter };
  if (used.length > 0) {
    next.caseDetails = { ...d, ...add };
    next.myDetailsFields = [...before, ...used];
  }
  if (Object.keys(addValues).length > 0) next.fieldValues = { ...stored, ...addValues };
  return next;
};
