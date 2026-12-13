// U11-FRAME: the page frame in Hindi. The three words the frame owns are Hindi; the email, the banner, the page body
// and the destination labels arrive from elsewhere, so they are data and never translated.
import { describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { translate } from '@arzi/core/i18n';
import type { UiLang } from '@arzi/core/signaturesNext';
import type { AppLayoutProps } from '../contract';
import { UiLangProvider } from '../i18n/language';
import { englishLeft, renderHindi } from '../i18n/testing';
import { AppLayout } from './AppLayout';

const hi = (key: string) => translate('hi', key);

// The brand, the signed-in email, the destination labels and the page body come from elsewhere: data.
const BRAND = 'Arzi';
const EMAIL = 'advocate@example.com';
const DUE_LABEL = 'देय';
const DRAFTS_LABEL = 'मसौदे';
const BACKUP_LABEL = 'बैकअप';
const DESTINATIONS = [
  { id: 'due', label: DUE_LABEL },
  { id: 'drafts', label: DRAFTS_LABEL },
  { id: 'backup', label: BACKUP_LABEL },
];
const BANNER = 'अदालत की छुट्टी';
const BODY = 'पृष्ठ का भाग';
// The navigation landmark's name is a word of the catalogue like any other, so it reads in Hindi here and nothing English
// is left on the frame: a name for assistive software is still a word the screen says, and it is translated with the rest.
const LANDMARK = 'मुख्य';
// The same landmark in English, for the test that changes the language under an open menu.
const LANDMARK_EN = 'Main';
const data = [BRAND, EMAIL, DUE_LABEL, DRAFTS_LABEL, BACKUP_LABEL, BANNER, BODY];

const layout = (over: Partial<AppLayoutProps> = {}): AppLayoutProps => ({
  email: EMAIL,
  nav: DESTINATIONS,
  current: 'drafts',
  onNavigate: vi.fn(),
  onSignOut: vi.fn(),
  children: <p>{BODY}</p>,
  ...over,
});

describe('AppLayout in Hindi', () => {
  it('leaves no English on the frame, and keeps the labels it was given as they came', () => {
    const { container } = renderHindi(<AppLayout {...layout({ banner: <div>{BANNER}</div> })} />);
    const navigation = screen.getByRole('navigation', { name: LANDMARK });
    expect(screen.getByRole('button', { name: hi('frame.layout.menu') })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: hi('frame.layout.sign_out') })).toBeInTheDocument();
    // The destination labels are not ours: they arrive as they are and stay as they are.
    expect(within(navigation).getByRole('button', { name: DRAFTS_LABEL })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByText(EMAIL)).toBeInTheDocument();
    expect(screen.getByText(BANNER)).toBeInTheDocument();
    expect(screen.getByText(BODY)).toBeInTheDocument();
    expect(englishLeft(container, data)).toEqual([]);
  });

  it('calls back with the same values from the Hindi buttons', async () => {
    const given = layout();
    renderHindi(<AppLayout {...given} />);
    await userEvent.click(screen.getByRole('button', { name: hi('frame.layout.sign_out') }));
    expect(given.onSignOut).toHaveBeenCalledTimes(1);
    await userEvent.click(screen.getByRole('button', { name: BACKUP_LABEL }));
    expect(given.onNavigate).toHaveBeenCalledWith('backup');
  });

  it('opens the menu from the Hindi button, and keeps it open when the language changes', async () => {
    const Screen = ({ lang }: { lang: UiLang }) => (
      <UiLangProvider value={lang}>
        <AppLayout {...layout()} />
      </UiLangProvider>
    );
    const { rerender } = render(<Screen lang="hi" />);
    const menu = screen.getByRole('button', { name: hi('frame.layout.menu') });
    expect(menu).toHaveAttribute('aria-expanded', 'false');
    await userEvent.click(menu);
    expect(menu).toHaveAttribute('aria-expanded', 'true');
    // The names are the frame's own, and they follow the new language; what the advocate opened stays open.
    rerender(<Screen lang="en" />);
    const englishMenu = screen.getByRole('button', { name: 'Menu' });
    expect(englishMenu).toHaveAttribute('aria-expanded', 'true');
    const navigation = screen.getByRole('navigation', { name: LANDMARK_EN });
    expect(englishMenu).toHaveAttribute('aria-controls', navigation.id);
    expect(within(navigation).getByRole('button', { name: DRAFTS_LABEL })).toBeInTheDocument();
  });

  it('shows no email when there is none, and still no English', () => {
    const { container } = renderHindi(<AppLayout {...layout({ email: null })} />);
    expect(container.querySelector('.app-layout__email')).toBeNull();
    expect(englishLeft(container, data)).toEqual([]);
  });
});
