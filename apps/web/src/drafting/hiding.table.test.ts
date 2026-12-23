// One table of hiding cases taken through the real outgoing path: the text goes into a revise_section request, the map
// comes from the registered parties with withRequestHidden, the request is masked with maskDeep, the masked JSON is
// read back with findUnmasked and the masked text is put back with unmask. All names, numbers and words are invented.
import { describe, expect, it } from 'vitest';
import { emptyMatter } from '@arzi/core/matterOps';
import { buildMaskMapFromParties, findUnmasked, maskDeep, unmask } from '@arzi/core/masking';
import { withRequestHidden } from './docAnswerNames';

type Check = {
  sent?: boolean;            // findUnmasked over the masked JSON finds nothing
  restores?: boolean;        // unmask of the masked text gives the input text
  unchanged?: boolean;       // the masked text equals the input text
  readable?: string[];       // each number stands unchanged in the masked text
  hidden?: string[];         // each spelling is absent from the masked text, compared case-folded
  noDigits?: boolean;        // no decimal digit stays outside a token in the masked text
  wholeHidden?: string[];    // no digit of the whole number stays outside a token
};

interface HidingCase {
  id: number;
  title: string;
  entries: string[];
  texts: string[];
  check: Check;
}

// The groups of the invented identity number are written apart so no literal digit run in this file reads as a phone.
const AADHAAR_GROUPS = ['Aadhaar', '1234', '5678', '9012', '98765', '43210'].join(' ');

const CASES: HidingCase[] = [
  {
    id: 1,
    title: "a document number, a date and a party name are sent and restore exactly",
    entries: ["Elspeth Kelvarn", "चेतन चक्रवर्ती"],
    texts: ["The Secretary Jorund Zentara took possession of document No. 123456789012345678 on 01-04-2025. The amount of 123456789 was paid by Jorund Zentara on 01-04-2025."],
    check: {"sent": true, "restores": true},
  },
  {
    id: 2,
    title: "a nine-digit amount after paid stays readable",
    entries: [],
    texts: ["He paid 123456789 in cash on 1 May 2024."],
    check: {"readable": ["123456789"]},
  },
  {
    id: 3,
    title: "a nine-digit number in a W.P. reference stays readable",
    entries: [],
    texts: ["W.P. 123456789 was filed."],
    check: {"readable": ["123456789"]},
  },
  {
    id: 4,
    title: "a fourteen-digit receipt number in Devanagari stays readable",
    entries: [],
    texts: ["रसीद संख्या 50100234567891 जारी की गई।"],
    check: {"readable": ["50100234567891"]},
  },
  {
    id: 5,
    title: "date and time groups in one sentence restore exactly",
    entries: [],
    texts: ["Dated 01 04 2025 11 30 the meeting began."],
    check: {"restores": true},
  },
  {
    id: 6,
    title: "May as a word and a month stays unchanged",
    entries: [],
    texts: ["The Court May grant relief. He may go in May 2020. It may be noted."],
    check: {"unchanged": true},
  },
  {
    id: 7,
    title: "a Deponent Verification heading and a Member Parliament line stay unchanged",
    entries: [],
    texts: ["DEPONENT VERIFICATION.", "Member Parliament"],
    check: {"unchanged": true},
  },
  {
    id: 8,
    title: "Hindi titles addressed as mahodaya stay unchanged",
    entries: [],
    texts: ["न्यायाधीश महोदय ने कहा। महोदय, निवेदन है।"],
    check: {"unchanged": true},
  },
  {
    id: 9,
    title: "Accused No. 2 and Petition No. 45 of 2020 stay unchanged",
    entries: [],
    texts: ["Accused No. 2, was present. There is no evidence. Petition No. 45 of 2020 has no merit."],
    check: {"unchanged": true},
  },
  {
    id: 10,
    title: "a text naming the respondent word alone is sent",
    entries: [],
    texts: ["The Respondent Text was read."],
    check: {"sent": true},
  },
  {
    id: 11,
    title: "an ASCII account number and a Devanagari one each restore as typed",
    entries: [],
    texts: ["account 123456789 and १२३४५६७८९"],
    check: {"restores": true},
  },
  {
    id: 12,
    title: "a journal name with a year and a number stays unchanged",
    entries: [],
    texts: ["AIR 2010 Supreme Court Weekly 45"],
    check: {"unchanged": true},
  },
  {
    id: 13,
    title: "a registered party name beside the word May is hidden",
    entries: ["Then Husband", "May Orvek"],
    texts: ["The Petitioner May Did Never May Orvek."],
    check: {"sent": true, "hidden": ["May Orvek"]},
  },
  {
    id: 14,
    title: "a Devanagari name repeated with shri is sent and restores exactly",
    entries: [],
    texts: ["मोहन देवी श्री मोहन देवी"],
    check: {"sent": true, "restores": true},
  },
  {
    id: 15,
    title: "a nine-digit amount in English and in Hindi stays readable",
    entries: [],
    texts: ["A sum of 250000000 was paid.", "धनराशि 123456789 जमा की"],
    check: {"readable": ["250000000", "123456789"]},
  },
  {
    id: 16,
    title: "a Hindi name after adhivakta and on its own restores exactly",
    entries: [],
    texts: ["अधिवक्ता सीमा ने कहा। सीमा विवाद है।"],
    check: {"restores": true},
  },
  {
    id: 17,
    title: "two hyphenated dates in one sentence stay unchanged",
    entries: [],
    texts: ["on 12-05-2020 14-05-2020"],
    check: {"unchanged": true},
  },
  {
    id: 18,
    title: "two identity numbers in groups of digits leave no digits readable",
    entries: [],
    texts: [AADHAAR_GROUPS, "आधार 1234 5678 9012 2345 6789 0123 दर्ज है।"],
    check: {"noDigits": true},
  },
  {
    id: 19,
    title: "an account number and a dotted number restore exactly",
    entries: [],
    texts: ["account 123456789 and 123.456.789"],
    check: {"restores": true},
  },
  {
    id: 20,
    title: "amounts after account of and Rs and a customer care number stay readable",
    entries: [],
    texts: ["on account of 250000000 paid", "Credit card dues of Rs 250000000.", "Customer care 18001234567."],
    check: {"readable": ["250000000", "18001234567"]},
  },
  {
    id: 23,
    title: "Hindi and English account numbers and a number before th restore exactly",
    entries: [],
    texts: ["खाता संख्या 123456789 है। राशि १२३४५६७८९को मिली।", "account 123456789 and 1234-56789th"],
    check: {"restores": true},
  },
  {
    id: 25,
    title: "a sixteen-digit number and a spaced one are hidden whole and restore exactly",
    entries: [],
    texts: ["Account 1234567890123456 and account 123456789012 3456"],
    check: {"sent": true, "restores": true, "wholeHidden": ["1234567890123456", "123456789012 3456"]},
  },
];

const TOKEN = /\[\[[A-Z]+_\d+\]\]/gu;
const folded = (text: string): string => text.toUpperCase().toLowerCase();

const partyOf = (names: string[]) => names.map((name, index) => ({
  id: `party-${index + 1}`, role: 'respondent' as const, order: index + 1, name, aliases: [], description: '',
}));

const requestWith = (texts: string[]) => ({
  task: 'revise_section', matterId: 'm-1', requestId: 'r-1', sectionId: 'facts', matter: {}, context: [],
  authorities: [],
  current: { sectionId: 'facts', paragraphs: texts.map((text, index) => ({ id: `p-${index + 1}`, text, factIds: [], basis: null })) },
  instruction: 'Repeat the point plainly.',
});

const viaOutgoing = (c: HidingCase): { maskedTexts: string[]; restored: string[]; leftover: string[] } => {
  const request = requestWith(c.texts);
  const map = withRequestHidden(buildMaskMapFromParties(partyOf(c.entries)), null, emptyMatter(), request);
  const masked = maskDeep(request, map);
  const maskedTexts = masked.current.paragraphs.map((paragraph) => paragraph.text);
  return {
    maskedTexts,
    restored: maskedTexts.map((text) => unmask(text, map)),
    leftover: findUnmasked(JSON.stringify(masked), map),
  };
};

describe('hiding cases on the outgoing path', () => {
  for (const c of CASES) {
    it(`${c.id}: ${c.title}`, () => {
      const { maskedTexts, restored, leftover } = viaOutgoing(c);
      const masked = maskedTexts.join('\n');
      const check = c.check;
      if (check.sent) expect(leftover).toEqual([]);
      if (check.restores) expect(restored).toEqual(c.texts);
      if (check.unchanged) expect(maskedTexts).toEqual(c.texts);
      for (const value of check.readable ?? []) expect(masked, value).toContain(value);
      for (const value of check.hidden ?? []) expect(folded(masked), value).not.toContain(folded(value));
      if (check.noDigits) for (const text of maskedTexts) expect(text.replace(TOKEN, ''), text).not.toMatch(/\p{Nd}/u);
      for (const value of check.wholeHidden ?? []) {
        const digits = maskedTexts.map((text) => text.replace(TOKEN, '')).join('\n').replace(/\D/gu, '');
        expect(digits, value).not.toContain(value.replace(/\D/gu, ''));
      }
    });
  }
});
