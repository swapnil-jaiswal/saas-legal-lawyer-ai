// Admin page LATER item (12): the one dismissible announcement line of the main site. Contract tests (AL-0), red
// until AL-2 builds ui/AnnouncementLine.tsx.
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { ANNOUNCEMENT_DISMISS_PREFIX } from '../contractAdminLater';
import { AnnouncementLine } from './AnnouncementLine';

const ACCOUNT = 'advocate@example.com';
const ANN = { id: '1a2b3c4d', text: 'Office closed on Monday.' };

const memory = () => {
  const data = new Map<string, string>();
  return {
    data,
    getItem: vi.fn((key: string) => data.get(key) ?? null),
    setItem: vi.fn((key: string, value: string) => { data.set(key, value); }),
  };
};

describe('AnnouncementLine', () => {
  it('renders nothing and touches nothing when there is no announcement', () => {
    const storage = memory();
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    const { container } = render(
      <AnnouncementLine announcement={undefined} accountKey={ACCOUNT} dismissLabel="Dismiss" storage={storage} />);
    expect(container).toBeEmptyDOMElement();
    expect(storage.getItem).not.toHaveBeenCalled();
    expect(fetchSpy).not.toHaveBeenCalled();
    fetchSpy.mockRestore();
  });

  it('shows the text as text, never as a link or markup, with one dismiss button', () => {
    const storage = memory();
    const { container } = render(<AnnouncementLine announcement={{ id: ANN.id, text: 'Use <b>care</b> today.' }}
      accountKey={ACCOUNT} dismissLabel="Dismiss" storage={storage} />);
    // '<' fails announcementText, so nothing renders at all.
    expect(container).toBeEmptyDOMElement();
    render(<AnnouncementLine announcement={ANN} accountKey={ACCOUNT} dismissLabel="Dismiss" storage={storage} />);
    expect(screen.getByText(ANN.text)).toBeInTheDocument();
    expect(screen.queryByRole('link')).toBeNull();
    expect(screen.getAllByRole('button', { name: 'Dismiss' })).toHaveLength(1);
  });

  it('dismiss hides it and remembers the id for this account only', () => {
    const storage = memory();
    const first = render(<AnnouncementLine announcement={ANN} accountKey={ACCOUNT} dismissLabel="Dismiss" storage={storage} />);
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
    expect(screen.queryByText(ANN.text)).toBeNull();
    expect(storage.data.get(ANNOUNCEMENT_DISMISS_PREFIX + encodeURIComponent(ACCOUNT))).toBe(ANN.id);
    first.unmount();
    const again = render(<AnnouncementLine announcement={ANN} accountKey={ACCOUNT} dismissLabel="Dismiss" storage={storage} />);
    expect(screen.queryByText(ANN.text)).toBeNull();
    again.unmount();
    render(<AnnouncementLine announcement={ANN} accountKey={'other' + '@example.com'} dismissLabel="Dismiss" storage={storage} />);
    expect(screen.getByText(ANN.text)).toBeInTheDocument();
  });

  it('a changed text (new id) shows again after a dismissal; no storage still shows and dismisses', () => {
    const storage = memory();
    storage.data.set(ANNOUNCEMENT_DISMISS_PREFIX + encodeURIComponent(ACCOUNT), ANN.id);
    render(<AnnouncementLine announcement={{ id: '99887766', text: 'New hours from Monday.' }} accountKey={ACCOUNT}
      dismissLabel="Dismiss" storage={storage} />);
    expect(screen.getByText('New hours from Monday.')).toBeInTheDocument();
    render(<AnnouncementLine announcement={{ id: '55555555', text: 'No storage here.' }} accountKey={ACCOUNT}
      dismissLabel="Close" storage={null} />);
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(screen.queryByText('No storage here.')).toBeNull();
  });
});
