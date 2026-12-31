// The advocate drawer is an overlay at every width (the wrap is fixed over the page with a backdrop), so it is a
// modal dialog: aria-modal is true, opening it moves focus onto its Close button, Tab wraps from the last control to
// the first and Shift+Tab from the first to the last, keys pressed with focus on the body are pulled back in, a nested
// confirm question is the modal root for Tab, and Escape closes that question first or the drawer as its Close button
// does. All names are invented.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import type { AdvocateRow } from '@arzi/core/apiAdmin';
import type { AdminRefusalsResponse } from '@arzi/core/apiAdminLater';
import type { AdminClient } from '../contractAdmin';
import type { AdminLaterClient } from '../contractAdminLater';
import { AdvocateDrawer } from './AdvocateDrawer';

const EMAIL = 'advocate@example.com';
const OTHER = ['other', 'example.com'].join('@');

const ROW: AdvocateRow = {
  email: EMAIL,
  bound: true,
  counts: {
    drafts: { used: 3, limit: 5, bonus: 0 },
    summaryReview: { used: 1, limit: 4, bonus: 0 },
    ikMicroUsd: { used: 0, limit: 5_000_000, bonus: 0 },
    dictationSeconds: { used: 600, limit: 1800, bonus: 0 },
  },
  refusedBy: { drafting: null, ik: null, dictation: null },
};
const ROW_OTHER: AdvocateRow = { ...ROW, email: OTHER };

const REFUSALS: AdminRefusalsResponse = {
  email: EMAIL,
  days: [],
  override: {},
  base: { draftsPerMonth: 10, summaryReviewPerMonth: 15, ikSpendCapMicroUsdPerAccount: 2_000_000,
    secondsPerDayPerAccount: 600 },
  overrideMaxFactor: 4,
  overrideAccountsMax: 25,
};

const CLIENT = {} as unknown as AdminClient;
const ON_CLOSE = vi.fn();
const ON_CHANGED = vi.fn();

const laterWithOverride = (): AdminLaterClient => ({
  refusals: vi.fn(async () => ({ ok: true as const, value: REFUSALS })),
  errors: vi.fn(async () => ({ ok: true as const, value: { days: [] } })),
  setOverride: vi.fn(async () => ({ ok: true as const, value: { result: 'applied' as const, before: {}, after: {} } })),
  announce: vi.fn(async () => ({ ok: true as const, value: { result: 'applied' as const, before: '', after: '' } })),
});

const laterWithReset = (): AdminLaterClient => ({
  refusals: vi.fn(async () => ({ ok: true as const, value: REFUSALS })),
  errors: vi.fn(async () => ({ ok: true as const, value: { days: [] } })),
  setOverride: vi.fn(async () => ({ ok: true as const, value: { result: 'applied' as const, before: {}, after: {} } })),
  announce: vi.fn(async () => ({ ok: true as const, value: { result: 'applied' as const, before: '', after: '' } })),
  resetCounter: vi.fn(async () => ({ ok: true as const, value: { result: 'applied' as const, before: 1, after: 0 } })),
});

const setup = () => {
  render(<AdvocateDrawer row={ROW} client={CLIENT} onClose={ON_CLOSE} onChanged={ON_CHANGED} />);
  return screen.getByRole('dialog', { name: `Advocate ${EMAIL}` });
};

describe('AdvocateDrawer: modal dialog', () => {
  beforeEach(() => {
    ON_CLOSE.mockClear();
    ON_CHANGED.mockClear();
  });

  it('is a labelled dialog and says aria-modal', () => {
    const dialog = setup();
    expect(dialog).toHaveAttribute('role', 'dialog');
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(dialog).toHaveAttribute('aria-label', `Advocate ${EMAIL}`);
    expect(screen.getByRole('heading', { name: EMAIL })).toBeInTheDocument();
  });

  it('moves focus to its Close button as it opens and when the advocate changes', () => {
    const view = render(
      <AdvocateDrawer row={null} client={CLIENT} onClose={ON_CLOSE} onChanged={ON_CHANGED} />,
    );
    const close = () => screen.getByRole('button', { name: 'Close' });
    view.rerender(<AdvocateDrawer row={ROW} client={CLIENT} onClose={ON_CLOSE} onChanged={ON_CHANGED} />);
    expect(close()).toHaveFocus();
    view.rerender(<AdvocateDrawer row={ROW_OTHER} client={CLIENT} onClose={ON_CLOSE} onChanged={ON_CHANGED} />);
    expect(close()).toHaveFocus();
    expect(document.activeElement).toBe(close());
  });

  it('Tab from the last control goes to the first, never out to the page behind', () => {
    const dialog = setup();
    const first = screen.getByRole('button', { name: 'Close' });
    // With no later client the last enabled control is the email field for removal (its Remove button is disabled).
    const last = screen.getByLabelText('Type the email to remove');
    last.focus();
    expect(last).toHaveFocus();
    fireEvent.keyDown(last, { key: 'Tab' });
    expect(first).toHaveFocus();
    expect(dialog).toContainElement(document.activeElement as HTMLElement);
  });

  it('Shift+Tab from the first control goes to the last', () => {
    const dialog = setup();
    const first = screen.getByRole('button', { name: 'Close' });
    const last = screen.getByLabelText('Type the email to remove');
    first.focus();
    expect(first).toHaveFocus();
    fireEvent.keyDown(first, { key: 'Tab', shiftKey: true });
    expect(last).toHaveFocus();
    expect(dialog).toContainElement(document.activeElement as HTMLElement);
  });

  it('Tab and Escape with focus on the page body are pulled into the drawer', () => {
    const dialog = setup();
    const first = screen.getByRole('button', { name: 'Close' });
    const last = screen.getByLabelText('Type the email to remove');
    first.blur();
    expect(document.activeElement).toBe(document.body);
    fireEvent.keyDown(document.body, { key: 'Tab' });
    expect(first).toHaveFocus();
    (document.activeElement as HTMLElement).blur();
    expect(document.activeElement).toBe(document.body);
    fireEvent.keyDown(document.body, { key: 'Tab', shiftKey: true });
    expect(last).toHaveFocus();
    last.blur();
    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(ON_CLOSE).toHaveBeenCalledTimes(1);
    expect(dialog).toBeInTheDocument();
  });

  it('with a nested confirm open, Tab from its last button goes to its first', async () => {
    render(
      <AdvocateDrawer row={ROW} client={CLIENT} onClose={ON_CLOSE} onChanged={ON_CHANGED}
        laterClient={laterWithOverride()} />,
    );
    expect(await screen.findByRole('heading', { name: "This advocate's own limits" })).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Drafts a month'), { target: { value: '20' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    const question = screen.getByRole('dialog', { name: 'Confirm override' });
    const cancel = within(question).getByRole('button', { name: 'Cancel' });
    const confirm = within(question).getByRole('button', { name: 'Confirm' });
    confirm.focus();
    expect(confirm).toHaveFocus();
    fireEvent.keyDown(confirm, { key: 'Tab' });
    expect(cancel).toHaveFocus();
  });

  it('Escape closes the drawer as the Close button does', () => {
    const dialog = setup();
    fireEvent.keyDown(dialog, { key: 'Escape' });
    expect(ON_CLOSE).toHaveBeenCalledTimes(1);
  });

  it('Tab from a heading inside the drawer goes to the next control in DOM order, Shift+Tab to the previous', () => {
    setup();
    const heading = screen.getByRole('heading', { name: 'Give extra' });
    heading.tabIndex = -1;
    heading.focus();
    fireEvent.keyDown(heading, { key: 'Tab' });
    expect(screen.getByLabelText('Kind')).toHaveFocus();
    heading.focus();
    fireEvent.keyDown(heading, { key: 'Tab', shiftKey: true });
    expect(screen.getByRole('button', { name: 'Close' })).toHaveFocus();
  });

  it('Tab skips unchecked radios in a group that has a checked radio', async () => {
    render(
      <AdvocateDrawer row={ROW} client={CLIENT} onClose={ON_CLOSE} onChanged={ON_CHANGED}
        laterClient={laterWithReset()} />,
    );
    const heading = await screen.findByRole('heading', { name: 'Reset a counter' });
    fireEvent.click(screen.getByRole('radio', { name: 'Drafts in one day' }));
    const checked = screen.getByRole('radio', { name: 'Drafts in one day' });
    expect(checked).toBeChecked();
    heading.tabIndex = -1;
    heading.focus();
    fireEvent.keyDown(heading, { key: 'Tab' });
    expect(checked).toHaveFocus();
  });

  it('includes summary, audio[controls] and video[controls] in the tab order', () => {
    const dialog = setup();
    const details = document.createElement('details');
    const summary = document.createElement('summary');
    summary.textContent = 'More';
    details.append(summary);
    const audio = document.createElement('audio');
    audio.setAttribute('controls', '');
    const video = document.createElement('video');
    video.setAttribute('controls', '');
    dialog.append(details, audio, video);
    // jsdom does not focus media or summary without a layout, so watch the focus call wrapTab makes.
    const summaryFocus = vi.spyOn(summary, 'focus');
    const audioFocus = vi.spyOn(audio, 'focus');
    const videoFocus = vi.spyOn(video, 'focus');
    const first = screen.getByRole('button', { name: 'Close' });
    first.focus();
    fireEvent.keyDown(first, { key: 'Tab', shiftKey: true });
    expect(videoFocus).toHaveBeenCalled();
    video.remove();
    first.focus();
    fireEvent.keyDown(first, { key: 'Tab', shiftKey: true });
    expect(audioFocus).toHaveBeenCalled();
    audio.remove();
    first.focus();
    fireEvent.keyDown(first, { key: 'Tab', shiftKey: true });
    expect(summaryFocus).toHaveBeenCalled();
    summaryFocus.mockRestore();
    audioFocus.mockRestore();
    videoFocus.mockRestore();
  });

  it('Escape on a nested question presses its real Cancel button marked data-role="cancel"', async () => {
    render(
      <AdvocateDrawer row={ROW} client={CLIENT} onClose={ON_CLOSE} onChanged={ON_CHANGED}
        laterClient={laterWithOverride()} />,
    );
    expect(await screen.findByRole('heading', { name: "This advocate's own limits" })).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Drafts a month'), { target: { value: '20' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    const question = screen.getByRole('dialog', { name: 'Confirm override' });
    const cancel = within(question).getByRole('button', { name: 'Cancel' });
    expect(cancel).toHaveAttribute('data-role', 'cancel');
    const click = vi.spyOn(cancel, 'click');
    fireEvent.keyDown(cancel, { key: 'Escape' });
    expect(click).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('dialog', { name: 'Confirm override' })).toBeNull();
    expect(ON_CLOSE).not.toHaveBeenCalled();
    click.mockRestore();
  });

  it('Tab leaves a radio group: Shift+Tab from a later unchecked radio goes before the group', async () => {
    render(
      <AdvocateDrawer row={ROW} client={CLIENT} onClose={ON_CLOSE} onChanged={ON_CHANGED}
        laterClient={laterWithReset()} />,
    );
    await screen.findByRole('heading', { name: 'Reset a counter' });
    const radios = screen.getAllByRole('radio');
    fireEvent.click(radios[0]!);
    const later = radios[radios.length - 1]!;
    later.focus();
    expect(later).toHaveFocus();
    fireEvent.keyDown(later, { key: 'Tab', shiftKey: true });
    expect(screen.getByRole('button', { name: 'Close' })).toHaveFocus();
    later.focus();
    fireEvent.keyDown(later, { key: 'Tab' });
    expect(screen.getByRole('button', { name: 'Reset counter' })).toHaveFocus();
  });

  it('keys radio groups per fieldset and respects tabindex="0" on an unchecked radio', () => {
    const dialog = setup();
    const first = document.createElement('fieldset');
    const second = document.createElement('fieldset');
    const radio = (value: string): HTMLInputElement => {
      const element = document.createElement('input');
      element.type = 'radio';
      element.name = 'shared';
      element.value = value;
      return element;
    };
    const a = radio('a');
    const b = radio('b');
    b.setAttribute('tabindex', '0');
    const c = radio('c');
    c.checked = true;
    const before = document.createElement('h4');
    before.tabIndex = -1;
    first.append(a, b);
    second.append(c);
    dialog.append(before, first, second);
    before.focus();
    fireEvent.keyDown(before, { key: 'Tab' });
    expect(b).toHaveFocus();
    fireEvent.keyDown(b, { key: 'Tab' });
    expect(c).toHaveFocus();
    b.focus();
    fireEvent.keyDown(b, { key: 'Tab', shiftKey: true });
    expect(screen.getByLabelText('Type the email to remove')).toHaveFocus();
  });

  it('after the drawer closes or unmounts, Escape and Tab on the page body do nothing', () => {
    const view = render(
      <AdvocateDrawer row={ROW} client={CLIENT} onClose={ON_CLOSE} onChanged={ON_CHANGED} />,
    );
    view.rerender(<AdvocateDrawer row={null} client={CLIENT} onClose={ON_CLOSE} onChanged={ON_CHANGED} />);
    ON_CLOSE.mockClear();
    expect(document.activeElement).toBe(document.body);
    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(ON_CLOSE).not.toHaveBeenCalled();
    fireEvent.keyDown(document.body, { key: 'Tab' });
    expect(document.activeElement).toBe(document.body);
    view.rerender(<AdvocateDrawer row={ROW} client={CLIENT} onClose={ON_CLOSE} onChanged={ON_CHANGED} />);
    view.unmount();
    ON_CLOSE.mockClear();
    expect(document.activeElement).toBe(document.body);
    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(ON_CLOSE).not.toHaveBeenCalled();
    fireEvent.keyDown(document.body, { key: 'Tab' });
    expect(document.activeElement).toBe(document.body);
  });
});
