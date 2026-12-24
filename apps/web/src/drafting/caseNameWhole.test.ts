// The case's names through the whole request step: find, ask, answer, hide, check and put back. All names are made up.
import { appendFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { CasePerson } from '@arzi/core/caseTypes';
import type { MatterBodyV1, Party } from '@arzi/core/matter';
import { emptyMatter, parseMatterBody } from '@arzi/core/matterOps';
import { standsInCase, takeOutPaper, withoutCase } from '@arzi/core/caseMembership';
import { withLeave, type OpenNameWord, type PaperLeaves } from '@arzi/core/caseNameDecisions';
import { emptyNameChoices, withWordChoice, type CaseNameChoices } from '@arzi/core/nameChoices';
import { buildMaskMapFromParties, findUnmasked, maskDeep, unmaskDeep } from '@arzi/core/masking';
import { questionMap } from '@arzi/core/reading/docMask';
import { guardLinkedRequest, withLeaveSkip } from './caseGuardRequest';

const AT = '2026-12-24T07:00:00.000Z' as never;
const person = (id: string, name: string, aliases: string[] = [], hidden = true): CasePerson =>
  ({ id, name, aliases, hide: [{ id: `${id}-h`, value: hidden, after: [], at: AT, device: 'd' }] }) as unknown as CasePerson;
const party = (id: string, name: string, aliases: string[] = []): Party =>
  ({ id, role: 'petitioner', order: 1, name, aliases, description: '' }) as unknown as Party;
const paper = (parties: Party[]): MatterBodyV1 =>
  ({ ...emptyMatter(), parties, caseLink: { root: 'case-1', sourceDraftId: 'case-1' } }) as MatterBodyV1;

type Answer = 'hide' | 'leave';
interface Outcome { sent: string | null; back: string | null; rounds: number; asked: string[]; rows: OpenNameWord[]; matter: MatterBodyV1 }
/** One paper through the step, every open row answered the same way until it goes or six rounds are used up. */
const run = (text: string, people: CasePerson[], parties: Party[], answer: Answer | null,
  o: { hidden?: [string, string][]; leaves?: PaperLeaves; matter?: MatterBodyV1 } = {}): Outcome & { leaves: PaperLeaves } => {
  let choices: CaseNameChoices = emptyNameChoices('case-1');
  for (const [id, word] of o.hidden ?? []) choices = withWordChoice(choices, id, word, 'hide', AT);
  let leaves: PaperLeaves = o.leaves ?? {};
  const hideWords: string[] = [];
  let matter = o.matter ?? paper(parties);
  const asked: string[] = [];
  let n = 0;
  for (let rounds = 0; ; rounds += 1) {
    const guarded = guardLinkedRequest({ matter, people, build: () => ({ text }), newId: () => `n-${String(n += 1)}`,
      names: { choices, leaves, hideWords } });
    if (guarded.open.length === 0) {
      const map = withLeaveSkip(buildMaskMapFromParties(guarded.matter.parties), guarded.leave);
      const masked = maskDeep(guarded.request, map);
      if (findUnmasked(masked.text, map).length > 0) return { sent: null, back: null, rounds, asked, rows: [], matter, leaves };
      return { sent: masked.text, back: unmaskDeep(masked, map).text, rounds, asked, rows: [], matter: guarded.matter, leaves };
    }
    asked.push(...guarded.open.map((row) => row.word));
    if (answer === null || rounds >= 6) return { sent: null, back: null, rounds, asked, rows: guarded.open, matter, leaves };
    for (const row of guarded.open) {
      if (answer === 'leave' && row.place === undefined) { leaves = withLeave(leaves, row); continue; }
      hideWords.push(...row.joined);
      for (const one of people) if (row.people.includes(one.name)) choices = withWordChoice(choices, one.id, row.word, 'hide', AT);
    }
    matter = guarded.matter;
  }
};
const goes = (out: Outcome, text: string): string => {
  expect(out.rows.map((row) => row.word), text).toEqual([]);
  expect(out.sent, text).not.toBeNull();
  expect(out.back, text).toBe(text);
  return out.sent as string;
};

const KAMAL = person('p1', 'Kamal Sarkar', ['कमल सरकार']);

describe('whose words are asked about', () => {
  const parties = [party('v1', 'State of Rajasthan', ['the State']), party('v2', 'Orsolin Vantrepp', ['Orsolin'])];
  const text = 'The order of the State was served. Orsolin replied. The copy of the order is with the clerk of the court.';
  it.each([[[]], [[KAMAL]], [[person('v', 'Orsolin Vantrepp', ['Orsolin'], false)]]])('a visible party is no question (%#)', (people) => {
    const { sent } = run(text, people as CasePerson[], parties, null);
    expect(sent).toBe('The order of the [[PARTY_1]] was served. [[PARTY_2]] replied. The copy of the order is with the clerk of the court.');
  });
  it("a party of the paper who is also on the case's list keeps the party's own token", () => {
    const people = [person('p2', 'Ram Kumar'), KAMAL];
    const { sent } = run('Ram Kumar came to the office with Kamal Sarkar. RAM KUMAR signed. Ram came.', people,
      [party('v1', 'Ram Kumar')], null);
    expect(sent).toMatch(/^\[\[PARTY_1\]\] came to the office with \[\[PARTY_\d+\]\]\. \[\[PARTY_1\]\] signed\. Ram came\.$/u);
  });
  it('that party\'s other spellings on the list stay hidden', () => {
    const given = 'Notice to R. K. Vantrepp was served.';
    const sent = goes(run(given, [person('p2', 'Ram Kumar', ['R. K. Vantrepp'])], [party('v1', 'Ram Kumar')], null), given);
    expect(sent).not.toContain('Vantrepp');
  });
  it.each(['Tan-Dakar', 'A.B.', 'अल-ज़ोर'])('a one-word form with a mark inside follows its choice: %s', (alias) => {
    const text = `Notice to ${alias} was served.`;
    const people = [person('p3', 'Mirel Quillfeather', [alias])];
    expect(run(text, people, [], null).rows.length).toBe(1);
    expect(goes(run(text, people, [], 'hide'), text)).not.toContain(alias);
  });
});

describe('Leave', () => {
  it('never changes how a party of the paper is hidden', () => {
    const text = 'Kamal Vantrepp signed. Kamal paid.';
    const out = run(text, [KAMAL], [party('v1', 'Kamal Vantrepp', ['Kamal'])], 'leave');
    expect(out.sent).not.toContain('Kamal');
  });
  it('pressed by mistake is taken back by Hide on the case page', () => {
    const text = 'Kamal signed the deed.';
    const left = run(text, [KAMAL], [], 'leave');
    expect(goes(left, text)).toBe(text);
    const again = run(text, [KAMAL], [], null, { leaves: left.leaves, hidden: [['p1', 'Kamal']] });
    expect(goes(again, text)).not.toContain('Kamal');
  });
  it('no longer answers for a longer word once the word is set to Hide, and a new Leave does', () => {
    const text = 'Kamal signed. Kamalpur is a village.';
    const left = run(text, [KAMAL], [], 'leave');
    expect(goes(left, text)).toBe(text);
    const hidden: [string, string][] = [['p1', 'Kamal']];
    const asked = run(text, [KAMAL], [], null, { leaves: left.leaves, hidden });
    expect(asked.rows.map((row) => row.joined)).toEqual([['Kamalpur']]);
    expect(goes(run(text, [KAMAL], [], 'leave', { leaves: left.leaves, hidden }), text)).toMatch(/^\[\[PARTY_\d+\]\] signed\. Kamalpur is a village\.$/u);
  });
  it('covers every mention of a long sentence, and a new mention asks again', () => {
    const middle = 'and the garden of the old house was full of many such flowers in the season '.repeat(5);
    const text = `Kamal is a flower ${middle}and Kamal is seen on the pond.`;
    const first = run(text, [KAMAL], [], null);
    const row = first.rows[0] as OpenNameWord;
    expect(row.sentences[0]).toContain('Kamal is a flower');
    expect(row.sentences[0]).toContain('Kamal is seen on the pond');
    const left = run(text, [KAMAL], [], 'leave');
    expect(goes(left, text)).toBe(text);
    const changed = text.replace('the pond.', 'the pond and Kamal paid the clerk.');
    expect(run(changed, [KAMAL], [], null, { leaves: left.leaves }).rows.length).toBe(1);
  });
  it('a word left readable never leaves the whole name readable', () => {
    for (const text of ['Kamal%20Sarkar.pdf is annexed.', 'Kamal\n        Sarkar signed.', 'Kamal&nbsp;Sarkar signed.']) {
      expect(goes(run(text, [KAMAL], [], 'leave'), text)).not.toMatch(/Kamal.*Sarkar/su);
    }
  });
});

const SAGAR = person('p4', 'Sagar Agro Pvt Ltd');
describe('every shape of a confirmed form', () => {
  it.each([
    'M/s Sagar Agro\n        Pvt Ltd filed.', 'M/s Sagar\t\tAgro\t\tPvt\t\tLtd filed.', 'Sagar&nbsp;Agro Pvt Ltd filed.',
    'sagar%20agro%20pvt%20ltd.pdf', 'SagarAgro Pvt Ltd filed.', 'Sagar Agro Pvt Ltd1 filed.', 'Sagar Agro Pvt Ltds filed.',
  ])('%j', (text) => {
    expect(goes(run(text, [SAGAR], [], 'hide'), text).toLowerCase()).not.toContain('agro');
  });
  const chosen: [string, string][] = [['p1', 'kamal'], ['p1', 'sarkar'], ['p1', 'कमल'], ['p1', 'सरकार']];
  it.each([
    'Ka\u200bmal Sar\u200bkar signed.', 'क\u200bमल सर\u200bकार आए।', 'K&#97;mal S&#97;rkar signed.', 'Kam–\nal Sar–\nkar signed.',
    'क म ल  स र क ा र आए।', 'सरक\u00ad\nारने कहा।', 'कम\u00ad\nलको बुलाया।', 'कमलनेभी कहा।', 'कमलकोही मिला।', 'कमलकेद्वारा हुआ।',
    'कमलसेभी पूछा।', 'Kamalनेभी कहा।', 'कमल सरकारनेभी कहा।', 'Ka\u200bmal came.', 'Ka-mal came.', 'KAMAL SARKAR signed. Kamal  Sarkar signed.',
    'कमल। सरकार ने आदेश दिया।', "Kamal Sarkar's house.", 'Kamal Sarkar’s house.',
  ])('%j', (text) => {
    const sent = goes(run(text, [KAMAL], [], 'hide', { hidden: chosen }), text);
    expect(sent.replace(/[^\p{L}\p{M}]/gu, '').toLowerCase()).not.toMatch(/kamal|sarkar|कमल|सरकार/u);
  });
});

describe('a longer word that begins with a name comes back as typed', () => {
  it.each([
    ["Mira D'Souza", 'The D’Souzas came to the hall.'], ['Mira Bai', 'MIRA\u00adBAI came.'], ['Kamal Sarkar', 'Sarkar\u00adBuilding was sold.'],
    ['ज़ोरवन राव', 'ज़ोरवन-\nपुर गाँव।'], ['ज़ोरवन राव', 'ज़ोर-\nवनपुर गाँव।'], ['ज़ोरवन राव', 'राव-\nगढ़ का।'],
    ['Kamal Sarkar', "1Sarkar's and Kamal's."], ['Kamal Sarkar', 'Kamal\u200dSarkar came.'], ['ज़ोरवन राज़', "1राज़'s and ज़ोरवन's."],
    ['ज़ोरवन राज़', 'ज़ोरवन\u200cराज़ आए।'],
  ])('%s in %j', (name, text) => {
    const people = [person('p5', name)];
    goes(run(text, people, [], 'hide'), text);
    goes(run(text, people, [], 'leave'), text);
  });
});

describe('a refused place', () => {
  it('hides that place and no ordinary word', () => {
    const text = 'Orsolin and Sons1 sold it. The buyer and the seller signed and left. Shah and Sons paid.';
    const sent = goes(run(text, [KAMAL], [party('v1', 'Orsolin and Sons')], 'hide'), text);
    expect(sent).toContain('The buyer and the seller signed and left. Shah and Sons paid.');
  });
  it.each([
    ['draft', (text: string) => ({ task: 'support_check', proposition: text, passage: 'The appeal is allowed.' })],
    ['judgment', (text: string) => ({ task: 'support_check', proposition: 'The appeal is allowed.', passage: text })],
    ['judgment', (text: string) => ({ matter: { facts: [{ text }] }, authorities: [{ id: 'a1', title: 'X', passages: [{ id: 'p', text }] }] })],
    ['document', (text: string) => ({ pages: [text] })],
    ['draft', (text: string) => [text]],
  ])('says that it stands in the %s (%#)', (where, build) => {
    const hidden = { ...party('h1', 'Mirel Tandakar'), hidden: true } as Party;
    const out = guardLinkedRequest({ matter: paper([party('v1', 'Tandakar Rao'), hidden]), people: [person('p1', 'Mirel Tandakar')],
      build: () => build('Mirel Tandakar Rao came.'), newId: () => 'n1', names: { choices: null, leaves: {} } });
    const places = out.open.filter((row) => row.place !== undefined);
    expect(places.length).toBeGreaterThan(0);
    expect(places.map((row) => row.where)).toEqual(places.map(() => where));
  });
  it('names the judgment when the same words stand in the draft and in a longer text of the judgment', () => {
    const hidden = { ...party('h1', 'Mirel Tandakar'), hidden: true } as Party;
    const out = guardLinkedRequest({ matter: paper([party('v1', 'Tandakar Rao'), hidden]), people: [person('p1', 'Mirel Tandakar')],
      build: () => ({ proposition: 'Mirel Tandakar Rao came.', passage: 'Then Mirel Tandakar Rao left.' }), newId: () => 'n1',
      names: { choices: null, leaves: {} } });
    expect(out.open.filter((row) => row.place !== undefined).map((row) => row.where)).toEqual(['judgment']);
  });
  it('closes when a digit stands against the name', () => {
    const text = 'Vexa Agro Pvt Ltd1 filed. Another Pvt Ltd replied.';
    expect(goes(run(text, [KAMAL], [party('v1', 'Vexa Agro Pvt Ltd')], 'hide'), text)).toContain('Another Pvt Ltd replied.');
  });
});

describe('a saved paper', () => {
  it('hides the same after it is opened again, also when an older app saved it', () => {
    const text = 'सरकारने कहा। KAMAL SARKAR signed. Kamal  Sarkar signed. Kamal Sarkar signed.';
    const chosen: [string, string][] = [['p1', 'सरकार']];
    const first = run(text, [KAMAL], [], null, { hidden: chosen });
    const sent = goes(first, text);
    const stored = JSON.parse(JSON.stringify(first.matter)) as MatterBodyV1;
    for (const body of [stored, { ...stored, parties: stored.parties.map(({ guard: _g, ...rest }: Party & { guard?: true }) => rest) }]) {
      const read = parseMatterBody(body);
      if (!read.ok) throw new Error(read.errors.join());
      const again = run(text, [KAMAL], [], null, { hidden: chosen, matter: read.matter });
      expect(goes(again, text)).toBe(sent);
      expect(again.matter.parties.length).toBe(stored.parties.length);
    }
  });
  it('holds no mark of the case once it belongs to none', () => {
    const { matter } = run('Kamal Sarkar signed.', [KAMAL], [], null);
    expect(JSON.stringify(matter)).toContain('"guard":');
    expect(JSON.stringify(withoutCase(matter as never))).not.toContain('"guard":');
    const { caseLink: _link, caseRegister: _state, ...body } = JSON.parse(JSON.stringify(matter));
    const read = parseMatterBody(body);
    expect(read.ok && JSON.stringify(read.matter)).not.toContain('"guard":');
  });
});

describe('ordinary words', () => {
  it('no spelling is guessed from its sound', () => {
    const text = 'तालाब में कमल का फूल खिला। पूजा में दीप जले। राज का मामला है। सागर का पानी ठंडा है।';
    const people = [person('a', 'Kamal Vantrepp'), person('b', 'Pooja Rao'), person('c', 'Raj Sagar')];
    expect(goes(run(text, people, [], null), text)).toBe(text);
  });
});

it('200 people in 200,000 characters are read quickly', () => {
  const people = Array.from({ length: 200 }, (_, i) => person(`q${String(i)}`, `Zor${String.fromCharCode(97 + i % 26)}van Quill${String.fromCharCode(97 + Math.floor(i / 8))}ther`));
  let text = '';
  for (let i = 0; text.length < 200_000; i += 1) text += `The clerk of the court read the ${String(i)}th page of the record and returned it. ${i % 40 === 0 ? `${people[i % 200]!.name} was present. ` : ''}`;
  const from = performance.now();
  goes(run(text, people, [], null), text);
  appendFileSync('/tmp/time.txt', `whole step: ${String(Math.round(performance.now() - from))} ms\n`);
});

describe('answers and papers that change', () => {
  it('lets a longer word cut at a line end be left as it stands', () => {
    for (const text of ['Kamal-\nnagar is far.', 'Kamal\u00ad\nnagar is far.']) {
      const out = run(text, [KAMAL], [party('v1', 'Ram Vantrepp')], 'leave', { hidden: [['p1', 'kamal']] });
      expect(goes(out, text)).toBe(text);
    }
  });

  it('asks once about a longer word that ends in a digit', () => {
    const out = run('Kamal2 met him.', [KAMAL], [party('v1', 'Ram Vantrepp')], null, { hidden: [['p1', 'kamal']] });
    expect(out.rows).toHaveLength(1);
  });

  it("keeps a party's own token for a short name that is also a person of the case", () => {
    const out = run('Ram Kumar signed.', [person('p1', 'Ram Kumar')], [party('v1', 'Ram Kumar Verma', ['Ram Kumar'])], 'hide');
    expect(out.sent).toBe('[[PARTY_1]] signed.');
    expect(out.matter.parties).toHaveLength(1);
  });

  it('keeps no mark on a paper taken out of its case', () => {
    const guarded = run('Kamal Sarkar signed.', [KAMAL], [party('v1', 'Ram Vantrepp')], null).matter;
    expect(guarded.parties.some((one) => (one as { guard?: unknown }).guard === true)).toBe(true);
    const out = takeOutPaper(guarded as never) as unknown as MatterBodyV1;
    expect(standsInCase(out as never)).toBe(false);
    expect(out.parties.some((one) => 'guard' in one)).toBe(false);
    const read = parseMatterBody({ ...out, parties: guarded.parties });
    expect(read.ok && read.matter.parties.some((one) => 'guard' in one)).toBe(false);
  });

  it('leaves a word readable in a document too, unless it is hidden for that document', () => {
    const map = { ...buildMaskMapFromParties([party('v1', 'Ram Vantrepp')]), skip: ['Kamalnagar'] };
    expect(questionMap(map, []).skip).toEqual(['Kamalnagar']);
    expect(questionMap(map, ['Kamalnagar']).skip).toBeUndefined();
  });
});
