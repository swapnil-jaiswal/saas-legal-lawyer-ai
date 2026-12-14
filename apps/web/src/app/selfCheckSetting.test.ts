import { describe, expect, it } from 'vitest';
import { readSelfCheckSetting } from './selfCheckSetting';

describe('readSelfCheckSetting', () => {
  it('is on by default', () => {
    expect(readSelfCheckSetting({})).toEqual({ enabled: true });
    expect(readSelfCheckSetting({ VITE_SELF_CHECK_CITATIONS: '' })).toEqual({ enabled: true });
  });
  it.each(['off', 'OFF', ' off ', 'Off'])('%j turns it off', (value) => {
    expect(readSelfCheckSetting({ VITE_SELF_CHECK_CITATIONS: value })).toEqual({ enabled: false });
  });
  it.each(['on', 'false', '0', 'no', 'of', 'offf', 'disabled'])('%j leaves it on', (value) => {
    expect(readSelfCheckSetting({ VITE_SELF_CHECK_CITATIONS: value })).toEqual({ enabled: true });
  });
  it('reads the build environment when given nothing', () => {
    expect(readSelfCheckSetting().enabled).toBe(true);
  });
});
