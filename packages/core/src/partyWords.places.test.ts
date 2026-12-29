// A visible party's signingFor name is one of its own names in the other script too: a run that reads as it is not
// taken for a hidden person's run. Invented names only.
import { describe, expect, it } from 'vitest';
import type { CasePerson } from './caseTypes';
import type { Party } from './matter';
import { setPersonHidden } from './casePeople';
import { devanagariRunsForHidden, latinRunsForHidden } from './caseWords';
import { personOf, stampOf } from './caseFixtures';

const AT = '2030-01-15T12:00:00.000Z';
const hidden = (id: string, name: string): CasePerson =>
  setPersonHidden([personOf(id, name)], id, true, { ...stampOf(), at: AT, newId: () => 'h1' })[0] as CasePerson;
const visible = (over: Partial<Party>): Party =>
  ({ id: 'pa', role: 'petitioner', order: 1, name: 'Ram Prakash', aliases: [], description: '', ...over });

describe('the signingFor name of a visible party in the other script', () => {
  it('keeps the Latin run as its own name, never a hidden person run', () => {
    const person = hidden('p1', 'ज़ोरवान');
    const withSign = [visible({ signingFor: 'ज़ोरवान' })];
    const without = [visible({})];
    expect(latinRunsForHidden(['Zorvan'], [person], without)).toEqual(['Zorvan']);
    expect(latinRunsForHidden(['Zorvan'], [person], withSign)).toEqual([]);
  });

  it('keeps the Devanagari run as its own name, never a hidden person run', () => {
    const person = hidden('p1', 'Zorvan');
    const withSign = [visible({ signingFor: 'ज़ोरवान' })];
    const without = [visible({})];
    expect(devanagariRunsForHidden(['ज़ोरवान'], [person], without)).toEqual(['ज़ोरवान']);
    expect(devanagariRunsForHidden(['ज़ोरवान'], [person], withSign)).toEqual([]);
  });
});
