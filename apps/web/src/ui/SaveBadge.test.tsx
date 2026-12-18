import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { translate } from '@arzi/core/i18n';
import { englishLeft, renderHindi } from '../i18n/testing';
import { SaveBadge } from './SaveBadge';

const hi = (key: string, params?: Record<string, string | number>) => translate('hi', key, params);
const AT = '4:05 PM';
const HI_AT = '16:05';

describe('SaveBadge', () => {
  it('says Saving with an icon and never Saved while a save is pending', () => {
    render(<SaveBadge state="saving" savedAt={AT} />);
    const status = screen.getByRole('status');
    expect(status).toHaveTextContent('Saving');
    expect(status).not.toHaveTextContent('Saved');
    expect(status).not.toHaveTextContent(AT);
    expect(status.querySelector('svg')).not.toBeNull();
  });

  it('says Saved with the time, and Saved alone when the time is unknown', () => {
    const view = render(<SaveBadge state="saved" savedAt={AT} />);
    expect(screen.getByRole('status')).toHaveTextContent('Saved 4:05 PM');
    expect(screen.getByRole('status').querySelector('svg')).not.toBeNull();
    view.unmount();
    render(<SaveBadge state="saved" savedAt={null} />);
    expect(screen.getByRole('status').textContent).toBe('Saved');
  });

  it('says Not saved, offers why only when asked, and never shows a saved time there', async () => {
    const user = userEvent.setup();
    const onWhy = vi.fn();
    const view = render(<SaveBadge state="not_saved" savedAt={AT} onWhy={onWhy} />);
    const status = screen.getByRole('status');
    expect(status).toHaveTextContent('Not saved, see why');
    expect(status).not.toHaveTextContent(AT);
    expect(status.querySelector('svg')).not.toBeNull();
    await user.click(screen.getByRole('button', { name: 'Not saved, see why' }));
    expect(onWhy).toHaveBeenCalledTimes(1);
    view.unmount();

    render(<SaveBadge state="not_saved" savedAt={null} />);
    expect(screen.getByRole('status').textContent).toBe('Not saved');
    expect(screen.queryByRole('button')).toBeNull();
  });
});

describe('SaveBadge in Hindi', () => {
  it('says Saving in Hindi, never Saved, with no English left', () => {
    const { container } = renderHindi(<SaveBadge state="saving" savedAt={HI_AT} />);
    const status = screen.getByRole('status');
    expect(status).toHaveTextContent(hi('design_u.save.saving'));
    expect(status).not.toHaveTextContent(hi('design_u.save.saved_at', { time: HI_AT }));
    expect(status).not.toHaveTextContent(HI_AT);
    expect(status.querySelector('svg')).not.toBeNull();
    expect(englishLeft(container, [])).toEqual([]);
  });

  it('says Saved with a time in Hindi, and Saved alone when the time is unknown', () => {
    const withTime = renderHindi(<SaveBadge state="saved" savedAt={HI_AT} />);
    expect(screen.getByRole('status')).toHaveTextContent(hi('design_u.save.saved_at', { time: HI_AT }));
    expect(englishLeft(withTime.container, [])).toEqual([]);
    withTime.unmount();

    const alone = renderHindi(<SaveBadge state="saved" savedAt={null} />);
    expect(screen.getByRole('status').textContent).toBe(hi('design_u.save.saved'));
    expect(englishLeft(alone.container, [])).toEqual([]);
  });

  it('says Not saved in Hindi, offers why in Hindi and calls back', async () => {
    const user = userEvent.setup();
    const onWhy = vi.fn();
    const view = renderHindi(<SaveBadge state="not_saved" savedAt={HI_AT} onWhy={onWhy} />);
    expect(screen.getByRole('status')).toHaveTextContent(hi('design_u.save.not_saved_why'));
    await user.click(screen.getByRole('button', { name: hi('design_u.save.not_saved_why') }));
    expect(onWhy).toHaveBeenCalledTimes(1);
    expect(englishLeft(view.container, [])).toEqual([]);
    view.unmount();

    const quiet = renderHindi(<SaveBadge state="not_saved" savedAt={null} />);
    expect(screen.getByRole('status').textContent).toBe(hi('design_u.save.not_saved'));
    expect(screen.queryByRole('button')).toBeNull();
    expect(englishLeft(quiet.container, [])).toEqual([]);
  });
});
