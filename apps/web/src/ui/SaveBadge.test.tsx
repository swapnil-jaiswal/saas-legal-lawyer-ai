import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { translate } from '@arzi/core/i18n';
import { englishLeft, renderHindi } from '../i18n/testing';
import { SaveBadge } from './SaveBadge';

// The badge's one announcement goes through the app's live region; here we record what it asks to be said.
const said = vi.hoisted(() => ({ texts: [] as string[] }));
vi.mock('./announce', () => ({
  announce: (text: string): void => {
    said.texts.push(text);
  },
}));

const hi = (key: string, params?: Record<string, string | number>) => translate('hi', key, params);
const AT = '4:05 PM';
const HI_AT = '16:05';

/** The badge element itself: it carries no live role, only its words and its icon. */
const badge = (container: HTMLElement): HTMLElement => {
  const found = container.querySelector('.save-badge');
  if (!(found instanceof HTMLElement)) throw new Error('no save badge on the screen');
  return found;
};

beforeEach(() => {
  said.texts.length = 0;
});

describe('SaveBadge', () => {
  it('says Saving with an icon, never Saved while a save is pending, and is not a live region', () => {
    const { container } = render(<SaveBadge state="saving" savedAt={AT} />);
    const status = badge(container);
    expect(status).toHaveTextContent('Saving');
    expect(status).not.toHaveTextContent('Saved');
    expect(status).not.toHaveTextContent(AT);
    expect(status.querySelector('svg')).not.toBeNull();
    // Saving changes on every typing pause: it carries no role="status" and says nothing in the app announcer.
    expect(screen.queryByRole('status')).toBeNull();
    expect(said.texts).toEqual([]);
  });

  it('says Saved with the time, and Saved alone when the time is unknown, without a live role', () => {
    const view = render(<SaveBadge state="saved" savedAt={AT} />);
    expect(badge(view.container)).toHaveTextContent('Saved 4:05 PM');
    expect(badge(view.container).querySelector('svg')).not.toBeNull();
    expect(screen.queryByRole('status')).toBeNull();
    expect(said.texts).toEqual([]);
    view.unmount();
    const alone = render(<SaveBadge state="saved" savedAt={null} />);
    expect(badge(alone.container).textContent).toBe('Saved');
    expect(said.texts).toEqual([]);
  });

  it('says Not saved, offers why only when asked, never shows a saved time there, and announces it once', async () => {
    const user = userEvent.setup();
    const onWhy = vi.fn();
    const view = render(<SaveBadge state="not_saved" savedAt={AT} onWhy={onWhy} />);
    const status = badge(view.container);
    expect(status).toHaveTextContent('Not saved, see why');
    expect(status).not.toHaveTextContent(AT);
    expect(status.querySelector('svg')).not.toBeNull();
    // Only this state is announced, through the app's one polite live region, with never a role="status" here.
    expect(screen.queryByRole('status')).toBeNull();
    expect(said.texts).toEqual(['Not saved']);
    // A second render with the same state says nothing more.
    view.rerender(<SaveBadge state="not_saved" savedAt={AT} onWhy={onWhy} />);
    expect(said.texts).toEqual(['Not saved']);
    await user.click(screen.getByRole('button', { name: 'Not saved, see why' }));
    expect(onWhy).toHaveBeenCalledTimes(1);
    view.unmount();

    // Passing through Saving and Saved says nothing at all; only the failure is announced.
    const quiet = render(<SaveBadge state="saving" savedAt={AT} />);
    quiet.rerender(<SaveBadge state="saved" savedAt={AT} />);
    quiet.rerender(<SaveBadge state="not_saved" savedAt={null} />);
    expect(said.texts).toEqual(['Not saved', 'Not saved']);
    expect(badge(quiet.container).textContent).toBe('Not saved');
    expect(screen.queryByRole('status')).toBeNull();
    expect(screen.queryByRole('button')).toBeNull();
  });
});

describe('SaveBadge in Hindi', () => {
  it('says Saving in Hindi, never Saved, with no English left and no live role', () => {
    const { container } = renderHindi(<SaveBadge state="saving" savedAt={HI_AT} />);
    const status = badge(container);
    expect(status).toHaveTextContent(hi('design_u.save.saving'));
    expect(status).not.toHaveTextContent(hi('design_u.save.saved_at', { time: HI_AT }));
    expect(status).not.toHaveTextContent(HI_AT);
    expect(status.querySelector('svg')).not.toBeNull();
    expect(screen.queryByRole('status')).toBeNull();
    expect(englishLeft(container, [])).toEqual([]);
    expect(said.texts).toEqual([]);
  });

  it('says Saved with a time in Hindi, and Saved alone when the time is unknown', () => {
    const withTime = renderHindi(<SaveBadge state="saved" savedAt={HI_AT} />);
    expect(badge(withTime.container)).toHaveTextContent(hi('design_u.save.saved_at', { time: HI_AT }));
    expect(englishLeft(withTime.container, [])).toEqual([]);
    withTime.unmount();

    const alone = renderHindi(<SaveBadge state="saved" savedAt={null} />);
    expect(badge(alone.container).textContent).toBe(hi('design_u.save.saved'));
    expect(englishLeft(alone.container, [])).toEqual([]);
  });

  it('says Not saved in Hindi, offers why in Hindi, calls back and announces the Hindi words once', async () => {
    const user = userEvent.setup();
    const onWhy = vi.fn();
    const view = renderHindi(<SaveBadge state="not_saved" savedAt={HI_AT} onWhy={onWhy} />);
    expect(badge(view.container)).toHaveTextContent(hi('design_u.save.not_saved_why'));
    expect(said.texts).toEqual([hi('design_u.save.not_saved')]);
    await user.click(screen.getByRole('button', { name: hi('design_u.save.not_saved_why') }));
    expect(onWhy).toHaveBeenCalledTimes(1);
    expect(englishLeft(view.container, [])).toEqual([]);
    view.unmount();

    const quiet = renderHindi(<SaveBadge state="not_saved" savedAt={null} />);
    expect(badge(quiet.container).textContent).toBe(hi('design_u.save.not_saved'));
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.queryByRole('status')).toBeNull();
    expect(englishLeft(quiet.container, [])).toEqual([]);
  });
});
