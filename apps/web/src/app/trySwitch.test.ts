// The "try" value of every build switch: on only in a browser that asked for the trial.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { applyTryParam, switchOn, TRY_KEY } from './trySwitch';
import { readCaseRegisterSetting } from './caseRegisterSetting';
import { readReferencePapersSetting } from './referencePapersSetting';
import { readSelfCheckSetting } from './selfCheckSetting';
import { readChequeDatesSetting } from '../features/chequeDates/chequeDatesSetting';
import { readClientQuestionsSetting } from '../features/clientQuestions/clientQuestionsSetting';
import { readFinalWordSetting } from '../features/finalWord/finalWordSetting';
import { readHearingSheetSetting } from '../features/hearingSheet/hearingSheetSetting';
import { readNewPapersSetting, readReadyPapersSetting } from '../features/vakalatnama/vakalatnamaSetting';
import { readScansSetting } from '../features/scans/scansSetting';

afterEach(() => {
  localStorage.clear();
  vi.restoreAllMocks();
});

describe('switchOn', () => {
  it('reads on, try and anything else', () => {
    expect(switchOn('on')).toBe(true);
    expect(switchOn(' ON ')).toBe(true);
    expect(switchOn('try')).toBe(false);
    localStorage.setItem(TRY_KEY, '1');
    expect(switchOn('try')).toBe(true);
    expect(switchOn(' TRY ')).toBe(true);
    localStorage.setItem(TRY_KEY, '0');
    expect(switchOn('try')).toBe(false);
    for (const value of [undefined, '', 'off', 'yes', 'true', '1', 'onn']) expect(switchOn(value)).toBe(false);
  });

  it('is off when localStorage throws', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('blocked'); });
    expect(switchOn('try')).toBe(false);
    expect(switchOn('on')).toBe(true);
  });
});

describe('the address parameter', () => {
  it('sets and removes the mark and keeps the rest of the address', () => {
    const replace = vi.fn();
    window.history.replaceState(null, '', '/drafts?keep=1&try=1#top');
    expect(applyTryParam(window.location.search, replace)).toBe(true);
    expect(localStorage.getItem(TRY_KEY)).toBe('1');
    expect(replace).toHaveBeenCalledWith('/drafts?keep=1#top');

    replace.mockClear();
    window.history.replaceState(null, '', '/drafts?try=0&keep=2');
    expect(applyTryParam(window.location.search, replace)).toBe(true);
    expect(localStorage.getItem(TRY_KEY)).toBeNull();
    expect(replace).toHaveBeenCalledWith('/drafts?keep=2');
  });

  it('leaves every other value exactly as written when it takes the parameter out', () => {
    const replace = vi.fn();
    window.history.replaceState(null, '', '/drafts?keep=a%20b&try=1&q=x+y&odd=%2F&flag#top');
    expect(applyTryParam(window.location.search, replace)).toBe(true);
    expect(localStorage.getItem(TRY_KEY)).toBe('1');
    expect(replace).toHaveBeenCalledWith('/drafts?keep=a%20b&q=x+y&odd=%2F&flag#top');
    localStorage.clear();
    replace.mockClear();
    window.history.replaceState(null, '', '/drafts?try=0&semi=a;b&eq=a%3Db');
    expect(applyTryParam(window.location.search, replace)).toBe(true);
    expect(replace).toHaveBeenCalledWith('/drafts?semi=a;b&eq=a%3Db');
  });

  it('leaves the mark and the address alone without the parameter', () => {
    const replace = vi.fn();
    window.history.replaceState(null, '', '/drafts?keep=1');
    expect(applyTryParam(window.location.search, replace)).toBe(false);
    expect(replace).not.toHaveBeenCalled();
  });
});

const boolReader = (name: string, read: (env: Record<string, string | undefined>) => { enabled: boolean }, unsetOn: boolean) => ({
  name,
  read: (env: Record<string, string | undefined>) => read(env).enabled,
  unsetOn,
});

const READERS = [
  boolReader('VITE_HEARING_SHEET', readHearingSheetSetting, false),
  boolReader('VITE_CLIENT_QUESTIONS', readClientQuestionsSetting, false),
  boolReader('VITE_FINAL_WORD_CHECK', readFinalWordSetting, false),
  boolReader('VITE_CHEQUE_DATES', readChequeDatesSetting, false),
  boolReader('VITE_COURT_SCANS', readScansSetting, false),
  boolReader('VITE_NEW_PAPERS', readNewPapersSetting, false),
  boolReader('VITE_REFERENCE_PAPERS', readReferencePapersSetting, false),
  boolReader('VITE_SELF_CHECK_CITATIONS', readSelfCheckSetting, true),
  boolReader('VITE_CASE_REGISTER', readCaseRegisterSetting, false),
  {
    name: 'VITE_READY_PAPERS',
    read: (env: Record<string, string | undefined>) => readReadyPapersSetting(env).enabled.size === 4,
    unsetOn: false,
  },
];

describe('every switch in a table: unset, on, try without and with the mark', () => {
  for (const entry of READERS) {
    it(entry.name, () => {
      expect(entry.read({}), 'unset').toBe(entry.unsetOn);
      expect(entry.read({ [entry.name]: 'on' }), 'on').toBe(true);
      localStorage.clear();
      expect(entry.read({ [entry.name]: 'try' }), 'try without the mark').toBe(false);
      localStorage.setItem(TRY_KEY, '1');
      expect(entry.read({ [entry.name]: 'try' }), 'try with the mark').toBe(true);
    });
  }

  it('VITE_SELF_CHECK_CITATIONS still turns off for off', () => {
    expect(readSelfCheckSetting({ VITE_SELF_CHECK_CITATIONS: 'off' }).enabled).toBe(false);
  });
});
