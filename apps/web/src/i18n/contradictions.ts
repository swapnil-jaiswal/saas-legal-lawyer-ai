// A contradiction read in the interface language. The core finds contradictions and writes each one as an English
// sentence with the matter's own values in it — a date, an annexure label, a paragraph number, the part a party plays.
// Nothing of that belongs in a key, so the sentence is rebuilt from a catalogue frame of the same shape and the values
// are put back into it exactly as they were found. A sentence the frames do not recognise is shown as the core wrote it.
import type { Contradiction } from '@arzi/core/matter';
import type { T } from '../contractNext';

// The role words the core puts in a sentence, each with the catalogue key that says the same word.
const ROLE_OF: Readonly<Record<string, string>> = {
  petitioner: 'workspace.role.petitioner',
  respondent: 'workspace.role.respondent',
  'proforma respondent': 'workspace.role.proforma_respondent',
  deponent: 'workspace.role.deponent',
  'other person': 'workspace.role.other_person',
};

const roleIn = (t: T, word: string): string => {
  const key = ROLE_OF[word];
  return key === undefined ? word : t(key);
};

const DATE = /^This paragraph uses the date (.+?), which the chronology does not list\.$/;
const ROLE = /^This paragraph describes a party as the (.+?) but the register lists that party as the (.+?)\.$/;
const LABEL = /^This paragraph calls the document (.+?), which is not an annexure label under this template\.$/;
const REF = /^This paragraph refers to paragraph (.+?), which does not exist in the matter\.$/;

export const contradictionIn = (t: T, contradiction: Contradiction): string => {
  const { message } = contradiction;
  switch (contradiction.kind) {
    case 'date_not_in_chronology': {
      const found = DATE.exec(message);
      return found === null ? message : t('workspace.contradiction.date_not_in_chronology', { date: found[1] ?? '' });
    }
    case 'party_role_mismatch': {
      const found = ROLE.exec(message);
      return found === null ? message : t('workspace.contradiction.party_role_mismatch',
        { claimed: roleIn(t, found[1] ?? ''), registered: roleIn(t, found[2] ?? '') });
    }
    case 'annexure_unknown': {
      const found = LABEL.exec(message);
      return found === null ? message : t('workspace.contradiction.annexure_unknown', { label: found[1] ?? '' });
    }
    case 'para_ref_unknown': {
      const found = REF.exec(message);
      return found === null ? message : t('workspace.contradiction.para_ref_unknown', { ref: found[1] ?? '' });
    }
  }
};
