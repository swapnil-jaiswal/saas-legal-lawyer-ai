import { describe, expect, it, vi } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { messageFor } from '@arzi/core/messages';
import { renderHindi } from '../i18n/testing';
import { ImportPanel } from '../features/matter/ImportPanel';
import { useImport } from './useImport';

const read = { file: async () => ({}), text: async () => ({ text: 'x', annexure: null, messageKey: 'imported' }) } as never;
function Harness() {
  const state = useImport({ onKeep: vi.fn(), read });
  return <ImportPanel {...state} />;
}

describe('the import result on a Hindi screen', () => {
  it('is not the English sentence', async () => {
    renderHindi(<Harness />);
    await userEvent.type(screen.getByRole('textbox'), 'a');
    await userEvent.click(screen.getByRole('button', { name: 'चिपकाया पाठ आयात करें' }));
    await waitFor(() => expect(screen.getByRole('status')).toBeInTheDocument());
    expect(screen.getByRole('status').textContent).not.toBe(messageFor('imported'));
  });
});
