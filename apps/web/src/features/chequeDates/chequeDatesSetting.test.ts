import { describe, expect, it } from 'vitest';
import { readChequeDatesSetting } from './chequeDatesSetting';

describe('the switch for the cheque dates box', () => {
  it('is off unless it says on', () => {
    expect(readChequeDatesSetting({}).enabled).toBe(false);
    expect(readChequeDatesSetting({ VITE_CHEQUE_DATES: '' }).enabled).toBe(false);
    expect(readChequeDatesSetting({ VITE_CHEQUE_DATES: 'yes' }).enabled).toBe(false);
    expect(readChequeDatesSetting({ VITE_CHEQUE_DATES: 'off' }).enabled).toBe(false);
  });
  it('is on for the exact word on, in any case and with spaces around it', () => {
    expect(readChequeDatesSetting({ VITE_CHEQUE_DATES: 'on' }).enabled).toBe(true);
    expect(readChequeDatesSetting({ VITE_CHEQUE_DATES: ' ON ' }).enabled).toBe(true);
  });
});
