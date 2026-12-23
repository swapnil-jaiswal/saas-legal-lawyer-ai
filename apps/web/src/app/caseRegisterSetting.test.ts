import { describe, expect, it } from 'vitest';
import { readCaseRegisterSetting } from './caseRegisterSetting';

describe('readCaseRegisterSetting', () => {
  it('is off by default and off for anything but "on"', () => {
    for (const env of [{}, ...['', 'off', 'true', '1', 'yes', 'onn'].map((value) => ({ VITE_CASE_REGISTER: value }))]) {
      expect(readCaseRegisterSetting(env)).toEqual({ enabled: false });
    }
    expect(readCaseRegisterSetting().enabled).toBe(false);
  });
  it.each(['on', ' ON ', 'On'])('%j turns it on', (value) => {
    expect(readCaseRegisterSetting({ VITE_CASE_REGISTER: value })).toEqual({ enabled: true });
  });
});
