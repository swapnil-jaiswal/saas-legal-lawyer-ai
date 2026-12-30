// "My details" belong to one account and every way out of an account clears them: sign-out clears the leaving
// account's details, and a real switch clears every other account's saved details before the next is read.
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  MY_DETAILS_PREFIX,
  clearMyDetails,
  loadMyDetails,
  myDetailsKey,
  saveMyDetails,
  trackMyDetailsAccount,
} from './myDetails';

const DETAILS = { name: 'Zorvan Quillfeather', enrolment: 'UP/0001/2026', address: '1 Invented Lane',
  place: 'Zentapur', phone: '0000000000', court: 'Delhi High Court', bench: '' };

const keysWithPrefix = (): string[] => {
  const out: string[] = [];
  for (let index = 0; index < window.localStorage.length; index += 1) {
    const key = window.localStorage.key(index);
    if (typeof key === 'string' && key.startsWith(MY_DETAILS_PREFIX)) out.push(key);
  }
  return out;
};

beforeEach(() => {
  trackMyDetailsAccount(null);
  window.localStorage.clear();
});

afterEach(() => {
  trackMyDetailsAccount(null);
  window.localStorage.clear();
});

describe('My details per account', () => {
  it('clears the previous account\'s details when a different account signs in', () => {
    trackMyDetailsAccount('sub-a');
    saveMyDetails('sub-a', DETAILS);
    trackMyDetailsAccount('sub-b');
    expect(window.localStorage.getItem(myDetailsKey('sub-a'))).toBeNull();
    expect(loadMyDetails('sub-b').name).toBe('');
    expect(keysWithPrefix()).toEqual([]);
  });

  it('keeps the signed-in account\'s own details and drops another account\'s left behind', () => {
    saveMyDetails('sub-b', DETAILS);
    saveMyDetails('sub-a', DETAILS);
    trackMyDetailsAccount('sub-a');
    expect(loadMyDetails('sub-a').name).toBe('Zorvan Quillfeather');
    expect(window.localStorage.getItem(myDetailsKey('sub-b'))).toBeNull();
  });

  it('clears the leaving account\'s details on sign-out', () => {
    trackMyDetailsAccount('sub-a');
    saveMyDetails('sub-a', DETAILS);
    clearMyDetails('sub-a');
    trackMyDetailsAccount(null);
    expect(window.localStorage.getItem(myDetailsKey('sub-a'))).toBeNull();
    expect(loadMyDetails('sub-a').name).toBe('');
  });
});
