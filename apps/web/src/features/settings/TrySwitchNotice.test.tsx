// The Settings line only a trial browser sees, in English and Hindi, and its Turn off button.
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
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

  it('calls onOff after turning off so the workspace reloads the page, and shows the not-saved alert', async () => {
    localStorage.setItem(TRY_KEY, '1');
    const onOff = vi.fn();
    render(<TrySwitchNotice t={t} onOff={onOff} />);
    await userEvent.click(screen.getByRole('button', { name: 'Turn off' }));
    expect(localStorage.getItem(TRY_KEY)).toBeNull();
    expect(onOff).toHaveBeenCalledTimes(1);
  });

  it('says the page was not reloaded when the draft could not be saved', () => {
    localStorage.setItem(TRY_KEY, '1');
    render(<TrySwitchNotice t={t} notSaved />);
    expect(screen.getByRole('alert')).toHaveTextContent('The draft could not be saved, so the page was not reloaded.');
  });

  it('keeps the not-saved alert on screen when turning off cannot save the draft', async () => {
    localStorage.setItem(TRY_KEY, '1');
    const Host = () => {
      const [notSaved, setNotSaved] = useState(false);
      return <TrySwitchNotice t={t} notSaved={notSaved} onOff={() => setNotSaved(true)} />;
    };
    render(<Host />);
    await userEvent.click(screen.getByRole('button', { name: 'Turn off' }));
    expect(localStorage.getItem(TRY_KEY)).toBeNull();
    expect(screen.getByRole('alert')).toHaveTextContent(
      'The draft could not be saved, so the page was not reloaded.',
    );
  });

  it('shows the Hindi line and button', async () => {
    localStorage.setItem(TRY_KEY, '1');
    renderHindi(<TrySwitchNotice t={((key: string, params?: Record<string, string>) => translate('hi', key, params)) as T} />);
    expect(screen.getByText('इस ब्राउज़र में परीक्षण सुविधाएँ चालू हैं')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'बंद करें' })).toBeInTheDocument();
  });
});
