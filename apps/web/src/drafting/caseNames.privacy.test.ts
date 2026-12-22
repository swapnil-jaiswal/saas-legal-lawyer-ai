// C4, privacy, end to end: register words in a paper, the real request builder and the real guard. Invented names only.
import { describe, expect, it } from 'vitest';
import { factOf, matterOf, personOf, stampOf, versionOf } from '@arzi/core/caseFixtures';
import { putRegisterWords } from '@arzi/core/caseWords';
import type { ModelRequest } from '@arzi/core/api';
import { definitionFor } from '@arzi/core/buildDocument';
import { buildMaskMapFromParties, findUnmasked, mask } from '@arzi/core/masking';
import type { MatterBodyV1 } from '@arzi/core/matter';
import { buildDocRequest } from '../app/useDrafting';
import { guardRequest } from './caseNameGuard';
import { withRequestHidden } from './docAnswerNames';
import { buildOutgoing } from './outgoing';

const NAMES = /orsolin|vantrepp|mirel|tandakar|rao|मिरेल|टंडाकर/i;
const people = [personOf('p1', 'Orsolin Vantrepp', ['Orso Bhai']), personOf('p2', 'Mirel Tandakar'), personOf('p3', 'Suresh Rao')];
const build = (matter: MatterBodyV1) => buildDocRequest({ matter, matterId: 'm1', docType: 'early_hearing_application', sectionId: 'application',
  instruction: null, requestId: 'r1', passageText: () => null });
const sent = (matter: MatterBodyV1, request: ReturnType<typeof build>): string => {
  const map = withRequestHidden(buildMaskMapFromParties(matter.parties), definitionFor('early_hearing_application'), matter, request);
  const out = buildOutgoing('model', request as unknown as ModelRequest, map);
  if (!out.ok) throw new Error(out.message);
  return JSON.stringify(out.body);
};
// One visible party: a map of hidden words only is refused by outgoing.ts before any name check.
const empty = () => matterOf({ docTypeId: 'early_hearing_application', parties: [{ id: 'pa', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' }], caseRegister: { version: 1, state: 'in', links: [] } });

describe('names of a case', () => {
  it('never leave with words taken from the register', () => {
    const { matter } = putRegisterWords(empty(), [{ entryId: 'e1', version: versionOf('v1', { content: factOf('Orsolin Vantrepp paid Mirel Tandakar for the shop.') }),
      as: 'fact', replaces: null }], people, stampOf());
    const guarded = guardRequest({ matter, people, build, newId: stampOf('g').newId });
    expect(guarded.added).toEqual([]);
    expect(sent(guarded.matter, guarded.request)).toContain('for the shop');
    expect(sent(guarded.matter, guarded.request)).not.toMatch(NAMES);
  });
  it('are added by the guard when the advocate typed one that only the case knows', () => {
    const matter = { ...empty(), reliefSought: 'Direct Mirel Tandakar to open the shop.' };
    const guarded = guardRequest({ matter, people, build, newId: stampOf('g').newId });
    expect(guarded.added).toEqual(['Mirel Tandakar']);
    expect(sent(guarded.matter, guarded.request)).not.toMatch(NAMES);
  });
  // Finding 3: every string of the built request is read, including the support-check passage and authorities.
  const support = (passage: string) => () => ({ task: 'support_check', matterId: 'm1', requestId: 'r1',
    proposition: 'The deed was signed.', passage });
  const sentJson = (matter: MatterBodyV1, request: ReturnType<typeof build>): { json: string; map: ReturnType<typeof buildMaskMapFromParties> } => {
    const map = withRequestHidden(buildMaskMapFromParties(matter.parties), definitionFor('early_hearing_application'), matter, request);
    const out = buildOutgoing('model', request as unknown as ModelRequest, map);
    if (!out.ok) throw new Error(out.message);
    return { json: out.body.json, map };
  };
  it.each(['Mirel Tandakar signed the deed.', 'MIREL TANDAKAR signed the deed.', 'मिरेल टंडाकर signed the deed.', 'Rao signed the deed.'])(
    'hides a hidden case name in a support-check passage: %s', (passage) => {
      const guarded = guardRequest({ matter: empty(), people, build: support(passage), newId: stampOf('g').newId });
      expect(guarded.added.length).toBeGreaterThan(0);
      const { json, map } = sentJson(guarded.matter, guarded.request as unknown as ReturnType<typeof build>);
      expect(json).not.toMatch(NAMES);
      expect(findUnmasked(json, map)).toEqual([]);
    });
  it('hides a short surname beside punctuation in a support-check passage (H4)', () => {
    for (const passage of ['Rao, the tenant signed the deed.', '(Rao) paid.']) {
      const guarded = guardRequest({ matter: empty(), people, build: support(passage), newId: stampOf('g').newId });
      expect(guarded.added.length).toBeGreaterThan(0);
      const { json } = sentJson(guarded.matter, guarded.request as unknown as ReturnType<typeof build>);
      expect(json).not.toMatch(NAMES);
    }
  });
  it('hides a Devanagari word beside a danda in a support-check passage (H1)', () => {
    for (const passage of ['यह टंडाकर।', "यह 'टंडाकर' ने कहा।"]) {
      const guarded = guardRequest({ matter: empty(), people, build: support(passage), newId: stampOf('g').newId });
      expect(guarded.added.length).toBeGreaterThan(0);
      const { json } = sentJson(guarded.matter, guarded.request as unknown as ReturnType<typeof build>);
      expect(json).not.toMatch(NAMES);
    }
  });
  it('hides a Devanagari spelling of a hidden person in an authority title', () => {
    const authority = { authority: { id: 'au1', title: 'मिरेल टंडाकर v State', citation: 'Invented 2031' }, passages: [{ id: 'p1' }] };
    const matter = { ...empty(), authorities: [authority] } as unknown as MatterBodyV1;
    const built = (m: MatterBodyV1) => buildDocRequest({ matter: m, matterId: 'm1', docType: 'early_hearing_application', sectionId: 'application',
      instruction: null, requestId: 'r1', passageText: () => 'Held so.' });
    const guarded = guardRequest({ matter, people, build: built, newId: stampOf('g').newId });
    expect(guarded.added.length).toBeGreaterThan(0);
    const { json, map } = sentJson(guarded.matter, guarded.request as unknown as ReturnType<typeof build>);
    expect(json).not.toMatch(NAMES);
    expect(findUnmasked(json, map)).toEqual([]);
  });
  it('change nothing in a request of a paper outside a case', () => {
    const matter = matterOf({ docTypeId: 'early_hearing_application', reliefSought: 'Open the shop.' });
    for (const list of [people, null]) {
      const guarded = guardRequest({ matter, people: list, build, newId: stampOf().newId });
      expect(JSON.stringify(guarded.request)).toBe(JSON.stringify(build(matter)));
      expect(guarded.matter).toBe(matter);
    }
  });
  // Finding H1: a hidden person and a visible party with the same name: hiding wins, so the hidden person's
  // Devanagari spelling is added and masked, not kept visible.
  it('hides a hidden case name that is also a visible party’s own name', () => {
    const matter = matterOf({ docTypeId: 'early_hearing_application', parties: [
      { id: 'pa', role: 'petitioner', order: 1, name: 'Mirel Tandakar', aliases: [], description: '' }],
      caseRegister: { version: 1, state: 'in', links: [] } });
    const hidden = [personOf('p2', 'Mirel Tandakar')];
    const guarded = guardRequest({ matter, people: hidden, build: support('मिरेल टंडाकर ने कहा।'), newId: stampOf('g').newId });
    expect(guarded.added).toEqual(['Mirel Tandakar']);
    const { json, map } = sentJson(guarded.matter, guarded.request as unknown as ReturnType<typeof build>);
    expect(json).not.toContain('मिरेल');
    expect(json).not.toContain('टंडाकर');
    expect(findUnmasked(json, map)).toEqual([]);
  });
  it('keeps a visible client’s Hindi name out of the hidden list', () => {
    const matter = matterOf({ docTypeId: 'early_hearing_application', parties: [
      { id: 'pa', role: 'petitioner', order: 1, name: 'Asha Verma', aliases: [], description: '' }],
      caseRegister: { version: 1, state: 'in', links: [] } });
    const guarded = guardRequest({ matter, people: [personOf('p1', 'Suresh Rao'), personOf('p2', 'Mirel Tandakar')],
      build: support('आशा वर्मा ने कहा।'), newId: stampOf('g').newId });
    expect(guarded.added).toEqual([]);
    const { json } = sentJson(guarded.matter, guarded.request as unknown as ReturnType<typeof build>);
    expect(json).toContain('आशा वर्मा');
  });
  it('hides the surname of a hidden person whose name is also a visible party’s name', () => {
    const matter = matterOf({ docTypeId: 'early_hearing_application', parties: [
      { id: 'pa', role: 'petitioner', order: 1, name: 'Suresh Rao', aliases: [], description: '' }],
      caseRegister: { version: 1, state: 'in', links: [] } });
    const guarded = guardRequest({ matter, people: [personOf('p3', 'Suresh Rao')], build: support('Rao signed the deed.'), newId: stampOf('g').newId });
    expect(guarded.added).toEqual(['Suresh Rao']);
    const { json, map } = sentJson(guarded.matter, guarded.request as unknown as ReturnType<typeof build>);
    expect(json).not.toMatch(/suresh|rao/i);
    expect(findUnmasked(json, map)).toEqual([]);
  });
  it('stores the Devanagari spellings of a hidden person put from Latin words', () => {
    const { matter } = putRegisterWords(empty(), [{ entryId: 'e1', version: versionOf('v1', {
      content: factOf('Mirel Tandakar signed the deed.') }), as: 'fact', replaces: null }], people, stampOf());
    const map = buildMaskMapFromParties(matter.parties);
    const hindi = 'मिरेल टंडाकर ने कहा।';
    expect(mask(hindi, map)).not.toContain('मिरेल');
    expect(mask(hindi, map)).not.toContain('टंडाकर');
    expect(findUnmasked(mask(hindi, map), map)).toEqual([]);
  });
  it.each(['ज़ोरवन', 'जोरवन', 'कंभोर'])('hides a Devanagari-registered hidden name in its other spelling: %s', (name) => {
    const passage = name === 'कंभोर' ? 'कम्भोर ने कहा।' : (name === 'ज़ोरवन' ? 'जोरवन ने कहा।' : 'ज़ोरवन ने कहा।');
    const guarded = guardRequest({ matter: empty(), people: [personOf('p1', name)], build: support(passage), newId: stampOf('g').newId });
    expect(guarded.added).toEqual([name]);
    const { json, map } = sentJson(guarded.matter, guarded.request as unknown as ReturnType<typeof build>);
    expect(json).not.toContain(passage.split(' ')[0] ?? '');
    expect(findUnmasked(json, map)).toEqual([]);
  });
});
