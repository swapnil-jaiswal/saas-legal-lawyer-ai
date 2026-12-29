// VITE_TRY_PAPERS adds trial papers only in a trial browser; the vakalatnama may stand in either paper list.
import { afterEach, describe, expect, it } from 'vitest';
import { readDraftTools } from '../../app/DraftTools';
import { TRY_KEY } from '../../app/trySwitch';
import { readReadyPapersSetting, readTryPapersSetting } from './vakalatnamaSetting';

const FOUR = ['other_party_application', 'interim_order_application', 'writ_rejoinder_affidavit', 'criminal_application'];

afterEach(() => localStorage.clear());

describe('VITE_TRY_PAPERS', () => {
  it('is empty when unset, off or without the trial mark', () => {
    expect(readTryPapersSetting({}).enabled.size).toBe(0);
    expect(readTryPapersSetting({ VITE_TRY_PAPERS: 'off' }).enabled.size).toBe(0);
    expect(readTryPapersSetting({ VITE_TRY_PAPERS: 'on' }).enabled.size).toBe(0);
    expect(readTryPapersSetting({ VITE_TRY_PAPERS: FOUR.join(',') }).enabled.size).toBe(0);
  });

  it('names papers only with the mark', () => {
    localStorage.setItem(TRY_KEY, '1');
    expect([...readTryPapersSetting({ VITE_TRY_PAPERS: 'on' }).enabled].sort()).toEqual([...FOUR].sort());
    expect([...readTryPapersSetting({ VITE_TRY_PAPERS: ' Criminal_Application , vakalatnama ' }).enabled].sort())
      .toEqual(['criminal_application', 'vakalatnama']);
  });
});

describe('the vakalatnama in either list', () => {
  it('may stand in VITE_READY_PAPERS alone', () => {
    const env = { VITE_READY_PAPERS: 'vakalatnama' };
    expect([...readReadyPapersSetting(env).enabled]).toEqual(['vakalatnama']);
    expect(readDraftTools(env)).toContain('vakalatnama');
  });

  it('may stand in VITE_TRY_PAPERS only with the mark', () => {
    const env = { VITE_TRY_PAPERS: 'vakalatnama' };
    expect(readDraftTools(env)).not.toContain('vakalatnama');
    localStorage.setItem(TRY_KEY, '1');
    expect([...readTryPapersSetting(env).enabled]).toEqual(['vakalatnama']);
    expect(readDraftTools(env)).toContain('vakalatnama');
  });

  it('does not bring the other new papers or the bail application', () => {
    localStorage.setItem(TRY_KEY, '1');
    const env = { VITE_READY_PAPERS: 'vakalatnama', VITE_TRY_PAPERS: 'vakalatnama' };
    expect([...readReadyPapersSetting(env).enabled]).toEqual(['vakalatnama']);
    expect([...readTryPapersSetting(env).enabled]).toEqual(['vakalatnama']);
    expect(readDraftTools({ VITE_READY_PAPERS: 'vakalatnama' })).toEqual(['vakalatnama']);
  });
});
