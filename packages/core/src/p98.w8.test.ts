// p98-w8 round 3: modal Will/May, personal cues on public-looking phrases, explicit private-number cues,
// Acts and law reports, and the lower-case register tail. Invented names and numbers only.
import { describe, expect, it } from 'vitest';
import type { Party } from './matter';
import { buildMaskMapFromParties, findUnmasked, mask, maskDeep, personalContactRuns, unmaskDeep } from './masking';
import type { MaskMap } from './masking';

const party = (name: string, order: number): Party =>
  ({ id: `p${String(order)}`, role: 'petitioner', order, name, aliases: [], description: '' });
const hiddenParty = (name: string, order: number): Party =>
  ({ ...party(name, order), id: `h${String(order)}`, role: 'respondent', hidden: true });

const nameMap = (...names: string[]) => buildMaskMapFromParties(names.map((name, index) => party(name, index + 1)));
const hiddenMap = (...names: string[]) =>
  buildMaskMapFromParties(names.map((name, index) => hiddenParty(name, index + 1)));
const hiddenContacts = (text: string) =>
  buildMaskMapFromParties(personalContactRuns(text).map((name, index) => hiddenParty(name, index + 1)));

const roundTrip = (text: string, map: MaskMap) => {
  const masked = (maskDeep({ text }, map) as { text: string }).text;
  const restored = (unmaskDeep({ text: masked }, map) as { text: string }).text;
  return { masked, restored };
};
const token = /\[\[PARTY_\d+\]\]/u;

describe('round 3 case 1: Will is hidden after did and in questions unless lower-case with a subject', () => {
  // The document path remembers each casing in the text as its own exact entry, so unmask restores the typed case.
  const willMap: MaskMap = { entries: [
    { original: 'Will', token: '[[PARTY_1]]' },
    { original: 'WILL', token: '[[PARTY_2]]', hidden: true },
  ] };

  it('hides WILL after Did, after Mr, and masks a later Did WILL', () => {
    for (const text of ['Did WILL sign the affidavit?', 'Mr Will appeared.', 'Mr Will appeared. Did WILL sign the affidavit?']) {
      const { masked, restored } = roundTrip(text, willMap);
      expect(masked, text).not.toContain('WILL');
      expect(masked, text).not.toMatch(/(?<![\p{L}\p{M}])Will(?![\p{L}\p{M}])/iu);
      expect(masked, text).toMatch(token);
      expect(restored, text).toBe(text);
    }
  });

  it('keeps a lower-case modal with a real subject readable and hides Will as on main', () => {
    for (const [text, map] of [['the petitioner will file', willMap], ['The parties may comply', nameMap('May')],
      ['Will the court agree?', willMap]] as const) {
      const { masked, restored } = roundTrip(text, map);
      if (text === 'Will the court agree?') {
        // round 4 ruling: back to main
        expect(masked).toMatch(token);
        expect(masked).not.toContain('Will');
      } else {
        expect(masked, text).toBe(text);
      }
      expect(restored, text).toBe(text);
    }
    const allCaps = roundTrip('WILL THE COURT AGREE?', willMap);
    expect(allCaps.masked).toMatch(token);
    expect(allCaps.masked).not.toContain('WILL');
    expect(allCaps.restored).toBe('WILL THE COURT AGREE?');
  });
});

describe('round 3 case 2: MAY SIGN in capitals is a name', () => {
  it('hides MAY and SIGN after saw and restores the text', () => {
    const text = 'The witness saw MAY SIGN the affidavit.';
    for (const map of [hiddenMap('MAY', 'SIGN'), hiddenMap('MAY SIGN')]) {
      const { masked, restored } = roundTrip(text, map);
      expect(masked).not.toContain('MAY');
      expect(masked).not.toContain('SIGN');
      expect(masked).toContain('The witness saw ');
      expect(masked).toContain(' the affidavit.');
      expect(masked).toMatch(token);
      expect(restored).toBe(text);
    }
  });
});

describe('round 3 case 8: a personal cue keeps Senior Counsel hidden everywhere', () => {
  it('hides Senior Counsel after Mr and the later bare repeat', () => {
    const text = 'Mr Senior Counsel signed the affidavit. Senior Counsel signed again.';
    for (const map of [hiddenMap('Senior Counsel'), hiddenMap('Senior', 'Counsel')]) {
      const { masked, restored } = roundTrip(text, map);
      expect(masked).not.toContain('Senior');
      expect(masked).not.toContain('Counsel');
      expect(masked).toMatch(token);
      expect(restored).toBe(text);
    }
  });

  it('hides Senior Counsel with no person cue', () => {
    // round 6 ruling: a hidden entry is always hidden, as on main
    const text = 'Senior Counsel for the petitioner appeared.';
    for (const [map, expected] of [
      [hiddenMap('Senior Counsel'), '[[PARTY_1]] for the petitioner appeared.'],
      [hiddenMap('Senior', 'Counsel'), '[[PARTY_1]] [[PARTY_2]] for the petitioner appeared.'],
    ] as const) {
      expect(roundTrip(text, map)).toEqual({ masked: expected, restored: text });
    }
  });

  it('hides a phrase registered as a party everywhere', () => {
    const text = 'Senior Counsel for the petitioner appeared. Senior Counsel signed.';
    const { masked, restored } = roundTrip(text, nameMap('Senior Counsel'));
    expect(masked).not.toContain('Senior');
    expect(masked).not.toContain('Counsel');
    expect(masked).toMatch(token);
    expect(restored).toBe(text);
  });
});

describe('round 3 case 9: Sales after Dr is hidden both times', () => {
  it('hides Sales after Dr Kelvar and the later bare Sales', () => {
    const text = 'Dr Kelvar Sales signed. The witness and Sales were present.';
    const whole = roundTrip(text, hiddenMap('Kelvar Sales', 'Kelvar', 'Sales'));
    expect(whole.masked).toBe('Dr [[PARTY_1]] signed. The witness and [[PARTY_3]] were present.');
    expect(whole.masked).not.toContain('Kelvar');
    expect(whole.masked).not.toContain('Sales');
    expect(whole.restored).toBe(text);
    const sales = roundTrip(text, hiddenMap('Sales'));
    expect(sales.masked).not.toContain('Sales');
    expect(sales.masked).toContain('Dr Kelvar ');
    expect(sales.masked).toMatch(token);
    expect(sales.restored).toBe(text);
  });
});

describe('round 3 number cues: an explicit private cue wins over every shape exception', () => {
  const ACCOUNT = ['112233', '445'].join('');
  const PHONE = ['98765', '43210'].join('');
  const SPACED = ['12', '03', '2026', '123'].join(' ');
  const GROUPED = ['1234', '5678', '9012'].join(',');
  it.each([
    `Account ${ACCOUNT}/2026 was recorded.`,
    `Phone: ${PHONE}/2026.`,
    `Account ${SPACED} was recorded.`,
    `Account ${GROUPED} was recorded.`,
  ])('hides the number in "%s" and restores it', (text) => {
    const map = hiddenContacts(text);
    const { masked, restored } = roundTrip(text, map);
    expect(masked).not.toContain(ACCOUNT);
    expect(masked).not.toContain(PHONE);
    expect(masked).not.toContain(SPACED);
    expect(masked).not.toContain(GROUPED);
    expect(masked).toMatch(token);
    expect(restored).toBe(text);
  });

  // round 5 ruling: back to main. "File" is no cue main knows, so the number after it is hidden.
  it('hides File No. 123456789: File is no legal-number cue on main', () => {
    const text = 'The record notes File No. 123456789 in the application.';
    const map = hiddenContacts(text);
    expect(mask(text, map)).not.toContain('123456789');
    expect((unmaskDeep({ text: mask(text, map) }, map) as { text: string }).text).toBe(text);
  });
});

describe('round 3 case 4: the court sat stays readable with Rose registered', () => {
  it('keeps The court sat.', () => {
    const text = 'The court sat.';
    for (const map of [nameMap('Rose'), hiddenMap('Rose')]) {
      expect(mask(text, map)).toBe(text);
    }
  });
});

describe('round 3 Acts and law reports stay readable', () => {
  it('hides the party Kelvar and the hidden Minimum Wages in an Act title', () => {
    // round 6 ruling: a hidden entry is always hidden, as on main
    const text = 'Kelvar Minimum Wages Act';
    const map = buildMaskMapFromParties([party('Kelvar', 1), hiddenParty('Minimum Wages', 2)]);
    const { masked, restored } = roundTrip(text, map);
    expect(masked).toBe('[[PARTY_1]] [[PARTY_2]] Act');
    expect(restored).toBe(text);
  });

  it('hides SCC OnLine and other report names in a citation', () => {
    // round 6 ruling: a hidden entry is always hidden, as on main
    const year = ['20', '24'].join('');
    const page = ['123456', '789'].join('');
    const text = `${year} SCC OnLine SC ${page}`;
    expect(mask(text, hiddenMap('SCC OnLine'))).toBe(`${year} [[PARTY_1]] SC ${page}`);
    expect(mask(text, hiddenMap('SCC', 'OnLine'))).toBe(`${year} [[PARTY_1]] [[PARTY_2]] SC ${page}`);
    const reports = 'AIR SCR All LJ Cri LJ MPLJ';
    const map = hiddenMap('AIR', 'SCR', 'All', 'LJ', 'Cri', 'MPLJ');
    expect(mask(reports, map)).toBe('[[PARTY_1]] [[PARTY_2]] [[PARTY_3]] [[PARTY_4]] [[PARTY_5]] [[PARTY_4]] [[PARTY_6]]');
  });
});

describe('round 3 case 6: a lower-case reference to a register tail is masked, not refused', () => {
  it('masks justice nagar nigam heard the appeal and leaves nothing for the guard', () => {
    const registered = 'M/s Zorvan Traders through its proprietor Justice Nagar Nigam heard the appeal';
    const map = buildMaskMapFromParties([party(registered, 1)]);
    const text = 'The paper refers to justice nagar nigam heard the appeal in the annexure.';
    const masked = mask(text, map);
    expect(masked).not.toContain('justice nagar nigam');
    expect(masked).not.toContain('nagar nigam');
    expect(masked).not.toContain('heard the appeal');
    expect(masked).toMatch(token);
    expect(findUnmasked(masked, map)).toEqual([]);
  });
});
