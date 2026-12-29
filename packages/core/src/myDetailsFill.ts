// A new draft takes the advocate's own details from Settings ("My details", kept in this browser for the account):
// the usual court and bench, the advocate's name and enrolment, and the place. Only a field the draft never held
// takes a value, and the draft keeps the names of the fields that came from there so the form can say so once.
import type { CaseDetails, MatterBodyV1 } from './matter';

export interface MyDetailsFill {
  court?: string;
  bench?: string;
  name?: string;
  enrolment?: string;
  place?: string;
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
  put('court', fill.court);
  put('bench', fill.bench);
  put('advocateName', fill.name);
  put('advocateEnrolment', fill.enrolment);
  put('place', fill.place);
  if (used.length === 0) return matter;
  const before = Array.isArray(matter.myDetailsFields) ? matter.myDetailsFields : [];
  return { ...matter, caseDetails: { ...d, ...add }, myDetailsFields: [...before, ...used] };
};
