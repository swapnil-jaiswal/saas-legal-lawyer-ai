// Check citations while the automatic check runs, through the REAL workspace and the real checks.
//
// Opening the Authorities tab starts a local check by itself. While that run is going the button must show it is busy
// and must not be pressable, and a press that is still refused must not leave "A check is already running" on screen
// once the running check has ended. A real failure stays on screen, and no second run starts.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { MatterBodyV1, Party } from '@arzi/core/matter';
import { emptyMatter } from '@arzi/core/matterOps';
import { DEFAULT_TEMPLATE } from '@arzi/core/template';
import { DEVICE, NOW, fakeStore, record } from './appFakes';
import { MatterWorkspace } from './MatterWorkspace';

// The run is held here until the test lets it finish, so the automatic check is still going when the test looks.
const ctl = vi.hoisted(() => ({
  gate: null as Promise<void> | null,
  release: null as (() => void) | null,
  calls: 0,
  failNext: false,
}));

vi.mock('../authorities/runChecks', async (importOriginal) => {
  const real = await importOriginal<typeof import('../authorities/runChecks')>();
  const counted: typeof real.runChecks = async (input, deps) => {
    ctl.calls += 1;
    if (ctl.gate !== null) await ctl.gate;
    if (ctl.failNext) {
      ctl.failNext = false;
      throw new Error('the relay did not answer');
    }
    return real.runChecks(input, deps);
  };
  return { ...real, runChecks: counted };
});

const CHECK_BUTTON = 'Check citations';
const ALREADY_RUNNING = /A check is already running/;
const CHECKS_FAILED = 'The citation check could not be run. Try again.';

const parties: Party[] = [
  { id: 'p1', role: 'petitioner', order: 1, name: ['Zorvan', 'Quillfeather'].join(' '), aliases: [], description: '' },
  { id: 'p2', role: 'respondent', order: 2, name: ['Mirel', 'Tandakar'].join(' '), aliases: [], description: '' },
];

const matter = (over: Partial<MatterBodyV1> = {}): MatterBodyV1 => ({ ...emptyMatter(), parties, ...over });

const relay = () => vi.fn(async () => new Response(JSON.stringify({ error: { code: 'internal', message: 'generic' } }),
  { status: 500, headers: { 'content-type': 'application/json' } })) as unknown as typeof fetch;

const mount = (body: MatterBodyV1) => {
  const { store } = fakeStore([record({ id: 'd1', title: 'Invented petition', docType: 'petition' },
    body as unknown as Record<string, unknown>)]);
  render(
    <MatterWorkspace
      draftId="d1"
      store={store}
      deviceId={DEVICE}
      templates={[DEFAULT_TEMPLATE]}
      relayBaseUrl="https://relay.example.com"
      getIdToken={() => 'fake-id-token'}
      accountKey="sub-0001"
      fetchImpl={relay()}
      now={() => NOW}
      newId={() => 'id-1'}
      onRelayCall={() => undefined}
      onClose={() => undefined}
    />,
  );
};

/** Let the workspace finish what it started, a few ticks at a time. */
const flush = async (rounds = 10): Promise<void> => {
  for (let at = 0; at < rounds; at += 1) {
    await act(async () => { await vi.advanceTimersByTimeAsync(20); });
  }
};

const until = async (check: () => boolean): Promise<void> => {
  for (let at = 0; at < 100; at += 1) {
    if (check()) return;
    await flush(1);
  }
  throw new Error('the screen never reached the state this test waits for');
};

const openTab = async (name: string): Promise<void> => {
  fireEvent.click(screen.getByRole('tab', { name }));
  await flush(1);
};

const checkButton = () => screen.getByRole('button', { name: CHECK_BUTTON }) as HTMLButtonElement;

beforeEach(() => {
  ctl.gate = null;
  ctl.release = null;
  ctl.calls = 0;
  ctl.failNext = false;
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
});

afterEach(() => {
  ctl.release?.();
  cleanup();
  vi.useRealTimers();
});

/** Holds the next checks until the test calls release. */
const holdChecks = (): void => {
  ctl.gate = new Promise<void>((resolve) => { ctl.release = resolve; });
};

describe('Check citations while the automatic check runs', () => {
  it('shows the button busy and not pressable while the check that opening the tab started is still going', async () => {
    mount(matter());
    await flush(1);
    holdChecks();
    await openTab('Authorities');
    await until(() => ctl.calls === 1);

    expect(checkButton()).toBeDisabled();

    ctl.release?.();
    await flush();
    expect(checkButton()).toBeEnabled();
  });

  it('starts no second run when the button is pressed during the automatic check', async () => {
    mount(matter());
    await flush(1);
    holdChecks();
    await openTab('Authorities');
    await until(() => ctl.calls === 1);

    fireEvent.click(checkButton());
    await flush(1);
    ctl.release?.();
    await flush();

    expect(ctl.calls).toBe(1);
  });

  it('removes the "already running" line once the running check has ended', async () => {
    mount(matter());
    await flush(1);
    holdChecks();
    await openTab('Authorities');
    await until(() => ctl.calls === 1);

    fireEvent.click(checkButton());
    await flush(1);
    ctl.release?.();
    await flush();

    expect(screen.queryByText(ALREADY_RUNNING)).toBeNull();
  });

  it('keeps a real check failure on screen when the automatic check fails', async () => {
    mount(matter());
    await flush(1);
    ctl.failNext = true;
    await openTab('Authorities');
    await until(() => screen.queryByText(CHECKS_FAILED) !== null);

    expect(screen.getByText(CHECKS_FAILED)).toBeInTheDocument();
  });
});
