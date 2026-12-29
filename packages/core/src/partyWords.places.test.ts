// The person a visible party signs for is a different person, an entry of his own: a run that reads as the hidden
// person is hidden, never taken for the visible party's name. Invented names only.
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
  ({ id: 'pa', role: 'deponent', order: 1, name: 'Ram Prakash', aliases: [], description: '', ...over });

describe('the signingFor name of a visible party in the other script', () => {
  it('is never a visible name of the party: the Latin run hides when it matches the hidden person', () => {
    const person = hidden('p1', 'ज़ोरवान');
    const withSign = [visible({ signingFor: 'ज़ोरवान' })];
    const without = [visible({})];
    expect(latinRunsForHidden(['Zorvan'], [person], without)).toEqual(['Zorvan']);
    expect(latinRunsForHidden(['Zorvan'], [person], withSign)).toEqual(['Zorvan']);
  });

  it('is never a visible name of the party: the Devanagari run hides when it matches the hidden person', () => {
    const person = hidden('p1', 'Zorvan');
    const withSign = [visible({ signingFor: 'ज़ोरवान' })];
    const without = [visible({})];
    expect(devanagariRunsForHidden(['ज़ोरवान'], [person], without)).toEqual(['ज़ोरवान']);
    expect(devanagariRunsForHidden(['ज़ोरवान'], [person], withSign)).toEqual(['ज़ोरवान']);
  });
});
