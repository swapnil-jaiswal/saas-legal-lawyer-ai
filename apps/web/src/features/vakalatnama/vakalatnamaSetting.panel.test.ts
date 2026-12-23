import { expect, it } from 'vitest';
import { readNewPapersSetting } from './vakalatnamaSetting';

it('is off unless the switch says exactly on', () => {
  expect(readNewPapersSetting({})).toEqual({ enabled: false });
  expect(readNewPapersSetting({ VITE_NEW_PAPERS: 'true' })).toEqual({ enabled: false });
  expect(readNewPapersSetting({ VITE_NEW_PAPERS: ' ON ' })).toEqual({ enabled: true });
});
