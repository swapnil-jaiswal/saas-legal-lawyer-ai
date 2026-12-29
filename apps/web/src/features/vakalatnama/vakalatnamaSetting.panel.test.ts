import { expect, it } from 'vitest';
import { readNewPapersSetting, readReadyPapersSetting } from './vakalatnamaSetting';

it('is off unless the switch says exactly on', () => {
  expect(readNewPapersSetting({})).toEqual({ enabled: false });
  expect(readNewPapersSetting({ VITE_NEW_PAPERS: 'true' })).toEqual({ enabled: false });
  expect(readNewPapersSetting({ VITE_NEW_PAPERS: ' ON ' })).toEqual({ enabled: true });
});

it('reads the ready papers switch as the trial ids it names, and no ids when it is absent', () => {
  expect([...readReadyPapersSetting({}).enabled]).toEqual([]);
  expect([...readReadyPapersSetting({ VITE_READY_PAPERS: 'off' }).enabled]).toEqual([]);
  expect([...readReadyPapersSetting({ VITE_NEW_PAPERS: 'on' }).enabled]).toEqual([]);
  expect([...readReadyPapersSetting({
    VITE_READY_PAPERS: ' Other_Party_Application , criminal_application , writ_rejoinder_affidavit ',
  }).enabled].sort()).toEqual(['criminal_application', 'other_party_application', 'writ_rejoinder_affidavit']);
});
