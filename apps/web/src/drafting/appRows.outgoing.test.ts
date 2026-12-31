// The fixed text of an app-written row is the app's own: in a new draft an alias equal to a side word never changes
// the printed label into a party code. The very row the app built reaches the last step before sending.
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { MatterBodyV1 } from '@arzi/core/matter';
import type { ModelRequest } from '@arzi/core/api';
import { ALL_DEFINITIONS } from '@arzi/core/doctypes/index';
import { buildMaskMapFromParties } from '@arzi/core/masking';
import { buildDocRequest } from '../app/useDrafting';
import { applySectionChangeVersion } from '../app/sectionChangesSwitch';
import { buildOutgoing } from './outgoing';
import { isAppWrittenRow, withRequestHidden } from './docAnswerNames';

const AT = '2026-12-13T10:00:00.000Z';
const sectionOf = (id: string): string => {
  const definition = ALL_DEFINITIONS.find((entry) => entry.id === id)!;
  return definition.sections.find((section) => section.source === 'model')!.key;
};
const draft = (sectionId: string, revs: number) => ({ sectionId, status: 'drafted' as const, currentRev: revs,
  staleBecause: null, revisions: Array.from({ length: revs }, (_, at) => ({ rev: at + 1, createdAt: AT,
    paragraphs: [{ id: `p${String(at + 1)}`, text: 'Invented paragraph text.', factIds: [], basis: null }],
    instruction: null, model: null, promptVersion: null })) });

const matter = (i: { docType: string; lang: 'en' | 'hi'; alias: string; mode: 'first' | 'redraft-v1' | 'redraft-v2' }): MatterBodyV1 => {
  const sectionId = sectionOf(i.docType);
  const sections = i.mode === 'first' ? {} : { [sectionId]: draft(sectionId, i.mode === 'redraft-v2' ? 2 : 1) };
  return {
    kind: 'matter', version: 1, entryMode: 'full_form', impugnedOrder: null, bareFacts: '', reliefSought: '',
    stay: { sought: false, interimRelief: '' }, docTypeId: i.docType, draftLanguage: i.lang,
    applicationSides: 'applicant', paperLayout: 2,
    caseDetails: { advocateName: 'Invented Advocate', counselFor: 'petitioner' },
    parties: [
      { id: 'pa', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [i.alias], description: '' },
      { id: 'ra', role: 'respondent', order: 2, name: 'Mirel Tandakar', aliases: [], description: '' },
    ],
    facts: [{ id: 'f1', text: 'The cheque was issued against an invented debt.', source: 'advocate',
      status: 'confirmed', quote: null, createdAt: AT }],
    chronology: [], annexures: [], interview: [], sections, questions: [], earlierProceedingRefs: [], authorities: [],
    confirmations: [],
  } as unknown as MatterBodyV1;
};

const builtOf = (m: MatterBodyV1, docType: string, mode: 'first' | 'redraft-v1' | 'redraft-v2') => {
  if (mode === 'redraft-v2') vi.stubEnv('VITE_SECTION_CHANGES', 'on');
  const sectionId = sectionOf(docType);
  const raw = buildDocRequest({ matter: m, matterId: 'd1', docType, sectionId,
    instruction: mode === 'first' ? null : 'Shorter', requestId: 'r-1', passageText: () => null, today: '2026-12-31' });
  const request = applySectionChangeVersion(raw, m);
  const definition = ALL_DEFINITIONS.find((entry) => entry.id === docType)!;
  const map = withRequestHidden(buildMaskMapFromParties(m.parties), definition, m, request);
  const built = buildOutgoing('model', request as unknown as ModelRequest, map);
  return { raw, request, map, built };
};

afterEach(() => { vi.unstubAllEnvs(); });

describe('an app-written row keeps its fixed words when an alias equals a side word', () => {
  const cases = [
    { docType: 'first_appeal', question: 'How this paper names the two sides', en: 'Appellant', hi: 'अपीलार्थी',
      enWord: 'Appellant(s)', hiWord: 'अपीलार्थी(गण)' },
    { docType: 'notice_ni_138', question: 'How this notice names the two sides', en: 'my client', hi: 'मेरे मुवक्किल',
      enWord: 'my client', hiWord: 'मेरे मुवक्किल' },
  ] as const;
  for (const one of cases) {
    for (const lang of ['en', 'hi'] as const) {
      for (const mode of ['first', 'redraft-v1', 'redraft-v2'] as const) {
        it(`${one.docType} ${lang} ${mode} keeps the fixed row and the printed label`, () => {
          const m = matter({ docType: one.docType, lang, alias: lang === 'hi' ? one.hi : one.en, mode });
          const { built } = builtOf(m, one.docType, mode);
          if (!built.ok) throw new Error(`refused: ${built.code}`);
          const words = lang === 'hi' ? one.hiWord : one.enWord;
          expect(built.body.json).toContain(words);
          expect(built.body.json).toContain(one.question);
          const parsed = JSON.parse(built.body.json) as { matter: { answers: { question: string; answer: string }[] } };
          const row = parsed.matter.answers.find((entry) => entry.question === one.question);
          expect(row?.answer, 'app row').toContain(words);
        });
      }
    }
  }

  it('keeps the very app row through the request copies and skips its words in the name scan', () => {
    const m = matter({ docType: 'first_appeal', lang: 'en', alias: 'Appellant', mode: 'redraft-v2' });
    const { raw, request, map } = builtOf(m, 'first_appeal', 'redraft-v2');
    const app = raw.matter.answers.find((row) => isAppWrittenRow(row));
    expect(app).toBeDefined();
    expect(Object.isFrozen(app)).toBe(true);
    expect(request.matter.answers.find((row) => isAppWrittenRow(row)), 'the same row after the request copy').toBe(app);
    const withHidden = withRequestHidden(map, ALL_DEFINITIONS.find((entry) => entry.id === 'first_appeal')!, m, request);
    expect(withHidden.entries.some((entry) => entry.original === 'The first side is the Appellant(s)')).toBe(false);
  });

  const TITLE = 'How this paper names the two sides';
  const answersOf = (built: ReturnType<typeof buildOutgoing>) => {
    if (!built.ok) throw new Error(`refused: ${built.code}`);
    return (JSON.parse(built.body.json) as { matter: { answers: { question: string; answer: string }[] } }).matter.answers;
  };

  it.each(['spread', 'assign', 'symbols', 'descriptors'])('reads a changed copy (%s) of the app row as typed text', (way) => {
    const m = matter({ docType: 'first_appeal', lang: 'en', alias: 'Appellant', mode: 'first' });
    const { request, map } = builtOf(m, 'first_appeal', 'first');
    const answers = request.matter.answers.map((row) => {
      if (!isAppWrittenRow(row)) return row;
      const words = { answer: 'Zorvan Quillfeather met Mirel Tandakar.' };
      if (way === 'spread') return { ...row, ...words };
      if (way === 'assign') return Object.assign({}, row, words);
      const copy = {} as Record<string | symbol, unknown>;
      if (way === 'symbols') for (const key of Reflect.ownKeys(row)) copy[key] = (row as unknown as Record<string | symbol, unknown>)[key];
      else Object.defineProperties(copy, Object.fromEntries(Object.entries(Object.getOwnPropertyDescriptors(row))
        .map(([key, one]) => [key, { ...one, writable: true, configurable: true }])));
      return Object.assign(copy, words) as unknown as typeof row;
    });
    const built = buildOutgoing('model', { ...request, matter: { ...request.matter, answers } } as unknown as ModelRequest, map);
    if (built.ok) expect(built.body.json).not.toMatch(/Quillfeather|Tandakar/);
    expect(answersOf(built).find((row) => row.question === TITLE)?.answer).toMatch(/\[\[PARTY_1\]\] met \[\[PARTY_2\]\]/);
  });

  it('does not let the app row be edited in place', () => {
    const m = matter({ docType: 'first_appeal', lang: 'en', alias: 'Appellant', mode: 'first' });
    const { request } = builtOf(m, 'first_appeal', 'first');
    const row = request.matter.answers.find((one) => isAppWrittenRow(one))!;
    expect(() => { (row as { answer: string }).answer = 'Zorvan Quillfeather'; }).toThrow(TypeError);
  });

  const withParties = (parties: object[], lang: 'en' | 'hi'): MatterBodyV1 =>
    ({ ...matter({ docType: 'first_appeal', lang, alias: 'ZQ', mode: 'first' }), parties }) as unknown as MatterBodyV1;
  const hiddenOne = { id: 'h', role: 'other_person', order: 3, name: 'Appellant', aliases: [], description: '', hidden: true };
  const pa = { id: 'pa', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [] as string[], description: '' };
  const ra = { id: 'ra', role: 'respondent', order: 2, name: 'Mirel Tandakar', aliases: [] as string[], description: '' };
  it.each([
    ['the name of a party', [{ ...pa, name: 'Appellant' }, ra]],
    ['the second name of a party', [{ ...pa, name: 'Zorvan Quillfeather alias Appellant' }, ra]],
    ['a name of one party and an alias of another', [{ ...pa, aliases: ['Appellant'] }, { ...ra, name: 'Appellant' }]],
    ['the only word of a party without a name', [{ ...pa, name: '', aliases: ['Appellant'] }, ra]],
    ['the person a party signs for', [pa, { ...ra, signingFor: 'Appellant' }]],
    ['a hidden word', [pa, ra, hiddenOne]],
    ['an alias and a word of the same name', [{ ...pa, name: 'Appellant Quillfeather', aliases: ['Appellant'] }, ra]],
    ['an alias and a relative inside another alias', [{ ...pa, aliases: ['Appellant'] }, { ...ra, aliases: ['Tavi s/o Appellant'] }]],
    ['an alias of a named and of an unnamed party', [{ ...pa, aliases: ['Appellant'] }, { ...ra, name: '', aliases: ['Appellant'] }]],
    ['an alias of both parties', [{ ...pa, aliases: ['Appellant'] }, { ...ra, aliases: ['Appellant'] }]],
    ['an alias of both parties in two spellings', [{ ...pa, aliases: ['Appellant'] }, { ...ra, aliases: ['Appellant.'] }]],
    ['an alias and a hidden word', [{ ...pa, aliases: ['Appellant'] }, ra, hiddenOne]],
    ['an alias and a guarded word', [{ ...pa, aliases: ['Appellant'] }, ra, { ...hiddenOne, guard: true }]],
    ['an alias and part of a longer alias', [{ ...pa, aliases: ['Appellant'] }, { ...ra, aliases: ['Appellant Tandakar'] }]],
    ['an alias and a part of a signing-for field', [{ ...pa, aliases: ['Appellant'] }, { ...ra, signingFor: 'Appellant & Sons' }]],
  ].flatMap(([title, parties]) => (['en', 'hi'] as const).map((lang) => [title, lang, parties] as [string, 'en' | 'hi', object[]])))(
    'reads the app row like typed text when a side word is %s (%s)', (_, lang, parties) => {
    const word = lang === 'hi' ? 'अपीलार्थी' : 'Appellant';
    const own = JSON.parse(JSON.stringify(parties).replaceAll('Appellant', word)) as object[];
    const { map, built } = builtOf(withParties(own, lang), 'first_appeal', 'first');
    if (built.ok) {
      const row = answersOf(built).find((one) => one.question === TITLE);
      expect(row).toBeDefined();
      expect(row?.answer).not.toContain(word);
    } else expect(built.code).toBe('unmasked_name');
    expect(map.entries.some((entry) => entry.original.includes(word))).toBe(true);
  });

  it('refuses a request with only app rows and no register as before', () => {
    const m = matter({ docType: 'first_appeal', lang: 'en', alias: 'Appellant', mode: 'first' });
    const request = buildDocRequest({ matter: m, matterId: 'd1', docType: 'first_appeal', sectionId: sectionOf('first_appeal'),
      instruction: null, requestId: 'r-1', passageText: () => null, today: '2026-12-31' });
    const built = buildOutgoing('model', request as unknown as ModelRequest, { entries: [] });
    expect(built.ok).toBe(false);
    if (!built.ok) expect(built.code).toBe('unmasked_name');
  });
});
