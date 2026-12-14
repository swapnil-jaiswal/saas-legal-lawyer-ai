// The credit in the judgment viewer: once on top of the judgment text and of every passage marked in it, and nothing
// at all when no text of theirs is shown.
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import type { JudgmentViewerProps } from '../../contract';
import type { Authority, AuthorityPassage } from '@arzi/core/citations';
import { JudgmentViewer } from './JudgmentViewer';

const authority: Authority = { id: 'au1', ikDocId: '77', title: 'Quillfeather v. Tandakar', citation: 'Test citation',
  court: 'Test court', date: null, fetchedAt: '2026-01-01T00:00:00.000Z' };
const text = 'The petitioner challenged the transfer order. The court held that the order was arbitrary.';
const attribution = { text: 'Text from a test source', url: 'https://example.com/terms' };
const passage: AuthorityPassage = { id: 'ps1', start: 34, end: 58, sha256: 'ab'.repeat(32) };

function setup(over: Partial<JudgmentViewerProps> = {}) {
  const props: JudgmentViewerProps = { authority, text, status: 'ready', passages: [passage], attribution,
    onMark: vi.fn(), onRemovePassage: vi.fn(), onRetry: vi.fn(), ...over };
  const view = render(<JudgmentViewer {...props} />);
  return { props, view };
}

describe('JudgmentViewer: the credit', () => {
  it('stands once on top of the text and of the passages marked in it, before both', () => {
    const { view } = setup();
    const grounds = Array.from(view.container.querySelectorAll('.ik-credit-mark__ground'));
    expect(grounds).toHaveLength(1);
    const region = screen.getByRole('region', { name: 'Judgment text' });
    const marked = screen.getByRole('list', { name: 'Marked passages' });
    expect((grounds[0] as Element).compareDocumentPosition(region) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect((grounds[0] as Element).compareDocumentPosition(marked) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // Once for the view, never once per passage.
    expect(screen.getAllByRole('img', { name: 'Powered by IKanoon' })).toHaveLength(2);
  });

  it('shows nothing when no judgment of theirs is on the screen', () => {
    for (const status of ['loading', 'lookup_failed', 'not_found', 'not_permitted'] as const) {
      const { view } = setup({ status, text: null });
      expect(view.container.querySelectorAll('.ik-credit-mark__ground')).toHaveLength(0);
      expect(view.container.querySelector('img')).toBeNull();
      view.unmount();
    }
  });
});
