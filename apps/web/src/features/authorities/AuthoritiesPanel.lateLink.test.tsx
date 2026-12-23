// A second address typed while the first one is being looked up is kept.
import { describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { AuthoritiesPanel } from './AuthoritiesPanel';

describe('AuthoritiesPanel: the link box', () => {
  it('keeps what was typed while the lookup ran', async () => {
    let done: () => void = () => {};
    const onAddLink = vi.fn(() => new Promise<{ ok: boolean; message: string }>((resolve) => {
      done = () => resolve({ ok: true, message: '' });
    }));
    render(<AuthoritiesPanel entries={[]} attribution={null} onSearch={vi.fn()} onAddHit={vi.fn(async () => {})}
      onAddLink={onAddLink} onRemove={vi.fn()} onOpen={vi.fn()} />);
    const input = screen.getByRole<HTMLInputElement>('textbox', { name: /link|address/i });
    fireEvent.change(input, { target: { value: 'https://indiankanoon.org/doc/1/' } });
    fireEvent.click(screen.getByRole('button', { name: /^Add/ }));
    fireEvent.change(input, { target: { value: 'https://indiankanoon.org/doc/2/' } });
    await act(async () => { done(); });
    expect(input.value).toBe('https://indiankanoon.org/doc/2/');
    cleanup();
  });
});
