// A notice received in time shows its days even when the return date falls after the notice last day.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import { translate } from '@arzi/core/i18n';
import { chequeDates } from '@arzi/core/cheque/rules';
import type { T } from '../../contractNext';
import { ChequeDatesBox } from './ChequeDatesBox';

const en: T = (key, params) => translate('en', key, params);

afterEach(() => {
  cleanup();
});

describe('the received date shows the notice in time', () => {
  it('holds no row when the received date is on or before the notice last day', () => {
    const { container } = render(
      <ChequeDatesBox t={en} lang="en"
        values={{ bank_information_date: '2026-10-01', notice_received_date: '2026-10-25',
          notice_return_date: '2026-11-20' }}
        today="2026-12-23" stamp="2026-12-23T08:00:00Z" draftId="draft-1" rules={chequeDates}
        onChange={vi.fn()} save={vi.fn()} />,
    );
    expect(container.textContent).not.toContain(en('cheque.not_shown'));
    expect(container.textContent).not.toContain(en('cheque.missing_earlier'));
  });
});
