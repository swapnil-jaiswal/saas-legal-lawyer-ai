import { afterEach, describe, expect, it, vi } from 'vitest';
import { readCaseRegisterSetting } from './caseRegisterSetting';

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('readCaseRegisterSetting', () => {
  it('is off by default and off for anything but "on"', () => {
    for (const env of [{}, ...['', 'off', 'true', '1', 'yes', 'onn'].map((value) => ({ VITE_CASE_REGISTER: value }))]) {
      expect(readCaseRegisterSetting(env)).toEqual({ enabled: false });
    }
    vi.stubEnv('VITE_CASE_REGISTER', '');
    expect(readCaseRegisterSetting().enabled).toBe(false);
    vi.stubEnv('VITE_CASE_REGISTER', 'on');
    expect(readCaseRegisterSetting().enabled).toBe(true);
  });
  it.each(['on', ' ON ', 'On'])('%j turns it on', (value) => {
    expect(readCaseRegisterSetting({ VITE_CASE_REGISTER: value })).toEqual({ enabled: true });
  });
});
