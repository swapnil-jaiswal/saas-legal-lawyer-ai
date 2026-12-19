// DeepSeek 5: the export and import submit buttons are styled as the primary filled buttons again.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { BackupPanel } from './BackupPanel';

const original = { create: URL.createObjectURL, revoke: URL.revokeObjectURL };
beforeEach(() => {
  URL.createObjectURL = vi.fn(() => 'blob:fake');
  URL.revokeObjectURL = vi.fn();
});
afterEach(() => {
  URL.createObjectURL = original.create;
  URL.revokeObjectURL = original.revoke;
});

describe('BackupPanel primary buttons', () => {
  it('gives Export backup and Import backup the filled btn-primary style', () => {
    render(<BackupPanel onExport={vi.fn(async () => new Blob(['{}']))}
      onImport={vi.fn(async () => ({ imported: 0, conflictCopies: 0 }))} persistence="granted"
      onRequestPersistence={vi.fn()} />);
    expect(screen.getByRole('button', { name: 'Export backup' })).toHaveClass('btn-primary');
    expect(screen.getByRole('button', { name: 'Import backup' })).toHaveClass('btn-primary');
  });
});
