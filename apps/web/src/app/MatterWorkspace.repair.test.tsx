// Entry repairs (decision 18): a repair link that lands on Entry opens the fold that holds the fix (case details,
// import, parties, facts) and puts the keyboard on its first control. The checks list is stood in for by buttons
// that call the workspace's repair callback with each fold, so every fold is covered whatever the gate can block.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { DEFAULT_TEMPLATE } from '@arzi/core/template';
import { emptyMatter } from '@arzi/core/matterOps';
import { DEVICE, NOW, fakeStore, record } from './appFakes';
import { MatterWorkspace } from './MatterWorkspace';

vi.mock('../features/export/ExportChecks', async (importOriginal) => {
  const real = await importOriginal<typeof import('../features/export/ExportChecks')>();
  const React = await import('react');
  const Fake = ({ onRepair }: { onRepair?(target: string, fold?: string): void }) =>
    React.createElement('div', null,
      ...['case', 'import', 'parties', 'facts'].map((fold) =>
        React.createElement('button', { key: fold, type: 'button', onClick: () => onRepair?.('entry', fold) },
          `repair ${fold}`)),
      React.createElement('button', { type: 'button', onClick: () => onRepair?.('sections') }, 'repair sections'));
  return { ...real, ExportChecks: Fake };
});

// Stable functions and arrays, made once: a new one on every render would restart the workspace's effects.
const getIdToken = (): string => 'fake-id-token';
const noRelayCall = (): void => undefined;
const newId = (): string => 'id-1';
const now = (): string => NOW;
const noFetch = vi.fn(async () => new Response('{}', { status: 500 })) as unknown as typeof fetch;
const templates = [DEFAULT_TEMPLATE];

const mount = () => {
  const s = fakeStore([record({ id: 'd1', title: 'Invented repair draft', docType: 'petition' }, { ...emptyMatter() })]);
  render(
    <MatterWorkspace
      draftId="d1"
      store={s.store}
      deviceId={DEVICE}
      templates={templates}
      relayBaseUrl="https://relay.example.com"
      getIdToken={getIdToken}
      accountKey="sub-0001"
      fetchImpl={noFetch}
      now={now}
      newId={newId}
      onRelayCall={noRelayCall}
      onClose={() => undefined}
    />,
  );
};

const tick = async (ms = 0) => {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
};

const foldButton = (prefix: RegExp): HTMLElement => {
  const found = screen.getAllByRole('button', { name: prefix })
    .find((element) => element.hasAttribute('aria-expanded'));
  if (found === undefined) throw new Error(`no fold button for ${String(prefix)}`);
  return found;
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('MatterWorkspace: an Entry repair opens the right fold and focuses its first control', () => {
  const FOLDS: readonly (readonly [string, RegExp, string])[] = [
    ['case', /^Case and court details/, 'entry-case-fold'],
    ['import', /^Import/, 'entry-import-fold'],
    ['parties', /^Parties/, 'entry-parties-fold'],
    ['facts', /^Facts and dates/, 'entry-facts-fold'],
  ];

  for (const [fold, name, bodyId] of FOLDS) {
    it(`opens the ${fold} fold and focuses its first control`, async () => {
      mount();
      await tick(20);
      // The empty draft opens its folds: close this one so the repair has to open it again.
      const button = foldButton(name);
      if (button.getAttribute('aria-expanded') === 'true') fireEvent.click(button);
      expect(foldButton(name).getAttribute('aria-expanded')).toBe('false');
      expect(document.getElementById(bodyId)).toHaveAttribute('hidden');

      fireEvent.click(screen.getByRole('tab', { name: 'Export' }));
      await tick(20);
      fireEvent.click(screen.getByRole('button', { name: `repair ${fold}` }));
      await tick(20);

      expect(screen.getByRole('tab', { name: 'Entry' }).getAttribute('aria-selected')).toBe('true');
      expect(foldButton(name).getAttribute('aria-expanded')).toBe('true');
      const body = document.getElementById(bodyId) as HTMLElement;
      expect(body).not.toHaveAttribute('hidden');
      expect(body.closest('[hidden]')).toBeNull();
      const first = body.querySelector('input, select, textarea, button');
      expect(first).not.toBeNull();
      expect(document.activeElement).toBe(first);
    });
  }

  it('offers the quiet way back to the checks on the tab the repair opened', async () => {
    mount();
    await tick(20);
    fireEvent.click(screen.getByRole('tab', { name: 'Export' }));
    await tick(20);
    fireEvent.click(screen.getByRole('button', { name: 'repair case' }));
    await tick(20);
    expect(screen.getByRole('tab', { name: 'Entry' }).getAttribute('aria-selected')).toBe('true');
    const back = screen.getByRole('button', { name: 'Return to checks' });
    expect(back.className).toContain('btn-quiet');
    fireEvent.click(back);
    await tick(20);
    expect(screen.getByRole('tab', { name: 'Export' }).getAttribute('aria-selected')).toBe('true');
    expect(screen.queryByRole('button', { name: 'Return to checks' })).toBeNull();
  });
});
