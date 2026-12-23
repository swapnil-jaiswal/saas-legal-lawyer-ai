import { describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ImportPanel } from './ImportPanel';
import { useImport } from '../../app/useImport';

const read = {
  file: async () => ({ fileName: 'a.txt', mime: 'text/plain', bytes: null, pasted: null }),
  text: async () => ({ text: 'words from the file', annexure: null, messageKey: 'imported' }),
} as never;
function Harness() {
  const state = useImport({ onKeep: vi.fn(), read });
  return <ImportPanel {...state} />;
}

describe('pasted words not yet imported', () => {
  it.each([/keep/i, /discard/i])('survive %s of a chosen file', async (name) => {
    const { container } = render(<Harness />);
    await userEvent.type(screen.getByRole('textbox'), 'my typed facts');
    await userEvent.upload(container.querySelector('input[type=file]') as HTMLInputElement,
      new File(['x'], 'a.txt', { type: 'text/plain' }));
    await waitFor(() => expect(screen.getByRole('button', { name })).toBeEnabled());
    await userEvent.click(screen.getByRole('button', { name }));
    expect(screen.getByRole('textbox', { name: 'Paste text' })).toHaveValue('my typed facts');
  });

  it('shows the text that was read, so it can be checked before Keep', async () => {
    const { container } = render(<Harness />);
    await userEvent.upload(container.querySelector('input[type=file]') as HTMLInputElement,
      new File(['x'], 'a.txt', { type: 'text/plain' }));
    const waiting = await screen.findByRole('textbox', { name: 'Text waiting' });
    expect(waiting).toHaveValue('words from the file');
    expect(waiting).toHaveAttribute('readonly');
  });
});
