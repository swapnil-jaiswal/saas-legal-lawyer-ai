// C7: a deleted case says so in one short status line, in English and in Hindi. A live case and a missing case show no such line.
import { render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { translate } from '@arzi/core/i18n';
import type { CaseRecord } from '@arzi/core/caseTypes';
import type { CaseRegisterState, CasePageProps } from '../../contractCaseRegister';
import type { T } from '../../contractNext';
import { CasePage } from './CasePage';
import { t } from './testWords';

const hindi: T = ((key: string, params?: Record<string, string>) => translate('hi', key, params)) as T;
const DELETED_EN = 'This case was deleted. Its papers are still in your drafts and you can add them to another case.';
const DELETED_HI = translate('hi', 'case_register.deleted');

const rec = (over = {}) => ({ schemaVersion: 1, id: 'd1', name: { value: 'Invented case', at: '2031-01-01T00:00:00.000Z', device: 'a' },
  people: [], entries: [], papers: [], deleted: false, ...over }) as unknown as CaseRecord;
const base = { today: '2031-03-01', now: () => '2031-03-01T10:00:00.000Z', deviceId: 'a', newId: () => 'x', onOpenPaper: vi.fn(),
  onWritePaperState: vi.fn(async () => true) };
const st = (record: CaseRecord | 'missing', change: CaseRegisterState['change']): CaseRegisterState =>
  ({ record, papers: [], lastSyncedAt: null, busy: false, error: null, change }) as unknown as CaseRegisterState;
const page = (t0: T, record: CaseRecord | 'missing') => {
  const props = { ...base, t: t0, state: st(record, vi.fn(async () => true)) } as unknown as CasePageProps;
  return <CasePage {...props} />;
};

it('a deleted case says in English that it was deleted and what the advocate can do, in one status line', () => {
  render(page(t, rec({ deleted: true, name: { value: '', at: 'x', device: 'a' } })));
  expect(screen.getByRole('status').textContent).toBe(DELETED_EN);
  expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(t('case_register.open'));
});

it('a deleted case says in Hindi that it was deleted and what the advocate can do', () => {
  render(page(hindi, rec({ deleted: true, name: { value: '', at: 'x', device: 'a' } })));
  expect(screen.getByRole('status').textContent).toBe(DELETED_HI);
  expect(DELETED_HI).not.toBe(DELETED_EN);
});

it('a live case shows no deleted line in English or Hindi', () => {
  const { unmount } = render(page(t, rec()));
  expect(screen.queryByText(DELETED_EN)).toBeNull();
  unmount();
  render(page(hindi, rec()));
  expect(screen.queryByText(DELETED_HI)).toBeNull();
});

it('a missing case shows its own status line and no deleted line', () => {
  render(page(t, 'missing'));
  expect(screen.getByRole('status').textContent).toBe(t('case_register.missing'));
  expect(screen.queryByText(DELETED_EN)).toBeNull();
});
