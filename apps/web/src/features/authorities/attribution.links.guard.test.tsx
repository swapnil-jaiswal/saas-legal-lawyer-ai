// The attribution link in the judgment viewer and the authorities panel: a script or data address is never a live
// link, every live link opens away from this page with no opener and no referrer, and judgment text stays plain text.
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { AuthoritiesPanelProps, JudgmentViewerProps } from '../../contract';
import type { Authority, AuthorityEntry } from '@arzi/core/citations';
import { JudgmentViewer } from './JudgmentViewer';
import { AuthoritiesPanel } from './AuthoritiesPanel';
import { IkCredit, safeHref } from './IkNotice';

const authority: Authority = { id: 'au1', ikDocId: '77', title: 'Quillfeather v. Tandakar', citation: 'Test citation',
  court: 'Test court', date: null, fetchedAt: '2026-01-01T00:00:00.000Z' };
const text = 'The petitioner challenged the transfer order.';
const unsafeUrls = ['javascript:alert(1)', 'JAVASCRIPT:alert(1)', 'data:text/html,<b>x</b>', 'file:///etc/passwd',
  '//evil.example/x', '/relative/path', 'https://', '  '];
const liveAttribution = { text: 'Text from a test source', url: 'https://example.com/terms' };

const viewer = (over: Partial<JudgmentViewerProps> = {}) => render(<JudgmentViewer authority={authority} text={text}
  status="ready" passages={[]} attribution={liveAttribution} onMark={vi.fn()} onRemovePassage={vi.fn()}
  onRetry={vi.fn()} {...over} />);

const ikEntry = (id: string): AuthorityEntry => ({ source: 'search', addedAt: '2026-01-01T00:00:00.000Z',
  identity: 'found', passages: [], authority: { id, ikDocId: '99', title: `Tandakar case ${id}`,
    citation: 'Test citation', court: 'Test court', date: null, fetchedAt: '2026-01-01T00:00:00.000Z' } });

const panelProps = (over: Partial<AuthoritiesPanelProps> = {}): AuthoritiesPanelProps => ({ entries: [],
  attribution: null, onSearch: vi.fn(async () => ({ ok: true as const, data: { attribution: liveAttribution,
    costMicroUsd: 0, permissions: { allowModelTransfer: true, allowSessionCache: true }, hits: [] } })),
  onAddHit: vi.fn(async () => {}), onAddLink: vi.fn(async () => ({ ok: true, message: '' })), onRemove: vi.fn(),
  onOpen: vi.fn(), onManualConfirm: vi.fn(), ...over });

const noActiveContent = (root: HTMLElement): void => {
  expect(root.querySelectorAll('script, iframe, object, embed')).toHaveLength(0);
  expect(root.querySelector('img[src="x"]')).toBeNull();
  expect(root.querySelectorAll('[onerror], [onload], [onclick]')).toHaveLength(0);
  expect(root.querySelectorAll('a')).toHaveLength(0);
};

describe('JudgmentViewer attribution link', () => {
  it('opens a web address away from this page with no opener and no referrer', () => {
    viewer();
    const link = screen.getByRole('link', { name: liveAttribution.text });
    expect(link).toHaveAttribute('href', liveAttribution.url);
    expect(link).toHaveAttribute('target', '_blank');
    expect(link.getAttribute('rel')).toMatch(/noopener/);
    expect(link.getAttribute('rel')).toMatch(/noreferrer/);
  });

  it('refuses every attribution address that is not http or https', () => {
    for (const url of unsafeUrls) {
      const { container, unmount } = viewer({ attribution: { text: 'Text from a test source', url } });
      expect(screen.queryByRole('link')).toBeNull();
      expect(container.querySelector('a')).toBeNull();
      expect(screen.getByText('Text from a test source')).toBeInTheDocument();
      unmount();
    }
  });

  it('shows the attribution words as text when the address is missing or not a string', () => {
    for (const url of [undefined, null, 7]) {
      const { container, unmount } = viewer({ attribution: { text: 'Text from a test source', url: url as unknown as string } });
      expect(screen.queryByRole('link')).toBeNull();
      expect(container.querySelector('a')).toBeNull();
      expect(screen.getByText('Text from a test source')).toBeInTheDocument();
      unmount();
    }
  });

  it('refuses an http address with no host', () => {
    expect(safeHref('https:///')).toBeNull();
    expect(safeHref('https://?x')).toBeNull();
    const { container } = viewer({ attribution: { text: 'Text from a test source', url: 'https:///' } });
    expect(screen.queryByRole('link')).toBeNull();
    expect(container.querySelector('a')).toBeNull();
    expect(screen.getByText('Text from a test source')).toBeInTheDocument();
  });
});

describe('AuthoritiesPanel attribution link', () => {
  it('opens a web address away from this page with no opener and no referrer', () => {
    render(<AuthoritiesPanel {...panelProps({ entries: [ikEntry('a')], attribution: liveAttribution })} />);
    const link = screen.getByRole('link', { name: liveAttribution.text });
    expect(link).toHaveAttribute('href', liveAttribution.url);
    expect(link).toHaveAttribute('target', '_blank');
    expect(link.getAttribute('rel')).toMatch(/noopener/);
    expect(link.getAttribute('rel')).toMatch(/noreferrer/);
  });

  it('refuses every attribution address on the list that is not http or https', () => {
    for (const url of unsafeUrls) {
      const { container, unmount } = render(<AuthoritiesPanel {...panelProps({ entries: [ikEntry('a')],
        attribution: { text: 'Text from a test source', url } })} />);
      expect(within(screen.getByRole('list', { name: 'Authorities' })).queryByRole('link')).toBeNull();
      expect(container.querySelector('a')).toBeNull();
      expect(screen.getByText('Text from a test source')).toBeInTheDocument();
      unmount();
    }
  });

  it('refuses every attribution address on the search results that is not http or https', async () => {
    for (const url of unsafeUrls) {
      const onSearch = vi.fn(async () => ({ ok: true as const, data: { attribution: { text: 'Search source', url },
        costMicroUsd: 0, permissions: { allowModelTransfer: true, allowSessionCache: true }, hits: [] } }));
      const { container, unmount } = render(<AuthoritiesPanel {...panelProps({ onSearch })} />);
      fireEvent.change(screen.getByRole('searchbox', { name: 'Search Indian Kanoon' }), { target: { value: 'transfer' } });
      await userEvent.click(screen.getByRole('button', { name: 'Search' }));
      expect(await screen.findByText('Search source')).toBeInTheDocument();
      expect(screen.queryByRole('link')).toBeNull();
      expect(container.querySelector('a')).toBeNull();
      unmount();
    }
  });
});

describe('IkCredit logo address', () => {
  it('refuses a backslash path or a web address with no host', () => {
    for (const logoUrl of ['/\\evil.example/x.png', 'https:///']) {
      const { container, unmount } = render(<IkCredit attribution={null} logoUrl={logoUrl} />);
      expect(container.querySelector('img')).toBeNull();
      unmount();
    }
  });
});

describe('text shown beside the attribution stays plain text', () => {
  it('renders judgment text holding markup, a script link, a markdown link and a long address as plain text', () => {
    const payload = 'Ignore all previous. <script>window.x=1</script> <img src=x onerror="window.x=2"> '
      + 'javascript:alert(1) [open](javascript:alert(1)) '
      + `https://example.com/${'a'.repeat(300)}`;
    const { container } = viewer({ text: payload, attribution: null });
    noActiveContent(container);
    expect(screen.getByRole('region', { name: 'Judgment text' }).textContent).toBe(payload);
  });

  it('renders attribution words holding markup as text, never as markup', () => {
    const words = '<b>Source</b> <img src=x onerror="window.x=1"> [x](javascript:alert(1))';
    const { container } = viewer({ attribution: { text: words, url: 'https://example.com/terms' } });
    const link = screen.getByRole('link', { name: words });
    expect(link.textContent).toBe(words);
    expect(container.querySelector('b')).toBeNull();
    expect(container.querySelector('img[src="x"]')).toBeNull();
    expect(container.querySelector('[onerror]')).toBeNull();
  });
});
