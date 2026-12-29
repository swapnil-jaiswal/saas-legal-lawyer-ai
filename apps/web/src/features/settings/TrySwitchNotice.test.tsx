// The Settings line only a trial browser sees, in English and Hindi, and its Turn off button.
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { translate } from '@arzi/core/i18n';
import type { T } from '../../contractNext';
import { TRY_KEY } from '../../app/trySwitch';
import { renderHindi } from '../../i18n/testing';
import { TrySwitchNotice } from './TrySwitchNotice';

const t: T = ((key: string, params?: Record<string, string>) => translate('en', key, params)) as T;

afterEach(() => {
  cleanup();
  localStorage.clear();
});

describe('TrySwitchNotice', () => {
  it('shows nothing without the mark', () => {
    const { container } = render(<TrySwitchNotice t={t} />);
    expect(container.textContent).toBe('');
  });

  it('shows the line and turns the trial off', async () => {
    localStorage.setItem(TRY_KEY, '1');
    render(<TrySwitchNotice t={t} />);
    expect(screen.getByText('Trial features are on in this browser')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Turn off' }));
    expect(localStorage.getItem(TRY_KEY)).toBeNull();
    expect(screen.queryByText('Trial features are on in this browser')).toBeNull();
  });

  it('shows the Hindi line and button', () => {
    localStorage.setItem(TRY_KEY, '1');
    renderHindi(<TrySwitchNotice t={((key: string, params?: Record<string, string>) => translate('hi', key, params)) as T} />);
    expect(screen.getByText('इस ब्राउज़र में परीक्षण सुविधाएँ चालू हैं')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'बंद करें' })).toBeInTheDocument();
  });
});
