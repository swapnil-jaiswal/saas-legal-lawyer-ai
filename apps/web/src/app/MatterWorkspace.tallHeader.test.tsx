// Design round 2, fix round A (item 3): a header taller than 40% of the window, or a window under 600 px tall, sets
// data-draft-header-tall on <html> so CSS lets the header and the Brief rail flow; the height goes on the root as
// --draft-header-h rounded up, and both are cleaned up on unmount.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen } from '@testing-library/react';
import { DEFAULT_TEMPLATE } from '@arzi/core/template';
import { emptyMatter } from '@arzi/core/matterOps';
import { DEVICE, NOW, fakeStore, record } from './appFakes';
import { MatterWorkspace } from './MatterWorkspace';

const TITLE = 'Invented tall header writ';
const noFetch = vi.fn() as unknown as typeof fetch;
const templates = [DEFAULT_TEMPLATE];
const getIdToken = (): string => 'fake-id-token';
const noRelayCall = (): void => undefined;
const newId = (): string => 'id-1';
const now = (): string => NOW;

class FakeResizeObserver {
  static instances: FakeResizeObserver[] = [];
  disconnected = false;
  targets: Element[] = [];
  constructor(private readonly callback: ResizeObserverCallback) {
    FakeResizeObserver.instances.push(this);
  }
  observe(target: Element): void {
    this.targets.push(target);
  }
  unobserve(): void {}
  disconnect(): void {
    this.disconnected = true;
  }
  fire(): void {
    this.callback([], this as unknown as ResizeObserver);
  }
}

const innerHeightDescriptor = Object.getOwnPropertyDescriptor(window, 'innerHeight');
const setInnerHeight = (value: number): void => {
  Object.defineProperty(window, 'innerHeight', { configurable: true, writable: true, value });
};

const headerOf = (): HTMLElement => {
  const node = document.querySelector('.draft-header');
  if (!(node instanceof HTMLElement)) throw new Error('no draft header');
  return node;
};

const withHeight = (header: HTMLElement, height: number): void => {
  header.getBoundingClientRect = () => ({
    height, width: 800, top: 0, left: 0, right: 800, bottom: height, x: 0, y: 0,
    toJSON: () => ({}),
  }) as DOMRect;
};

const mount = async () => {
  const { store } = fakeStore([record({ id: 'd1', title: TITLE }, emptyMatter())]);
  const view = render(
    <MatterWorkspace
      draftId="d1"
      store={store}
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
  await screen.findByRole('heading', { level: 1, name: TITLE });
  return view;
};

beforeEach(() => {
  FakeResizeObserver.instances = [];
  vi.stubGlobal('ResizeObserver', FakeResizeObserver);
  setInnerHeight(800);
  document.documentElement.removeAttribute('data-draft-header-tall');
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  if (innerHeightDescriptor === undefined) Reflect.deleteProperty(window, 'innerHeight');
  else Object.defineProperty(window, 'innerHeight', innerHeightDescriptor);
  document.documentElement.removeAttribute('data-draft-header-tall');
  document.documentElement.style.removeProperty('--draft-header-h');
});

describe('tall draft header', () => {
  it('sets data-draft-header-tall when the header is over 40% of the window and clears it when short', async () => {
    const view = await mount();
    const header = headerOf();
    const root = document.documentElement;
    // 800 px tall window: 40% is 320 px.
    withHeight(header, 321);
    act(() => { window.dispatchEvent(new Event('resize')); });
    expect(root.hasAttribute('data-draft-header-tall')).toBe(true);

    withHeight(header, 300);
    act(() => { window.dispatchEvent(new Event('resize')); });
    expect(root.hasAttribute('data-draft-header-tall')).toBe(false);
    view.unmount();
  });

  it('sets the attribute when the window is under 600 px tall even with a short header', async () => {
    const view = await mount();
    const header = headerOf();
    const root = document.documentElement;
    setInnerHeight(599);
    withHeight(header, 100);
    act(() => { window.dispatchEvent(new Event('resize')); });
    expect(root.hasAttribute('data-draft-header-tall')).toBe(true);

    setInnerHeight(600);
    act(() => { window.dispatchEvent(new Event('resize')); });
    expect(root.hasAttribute('data-draft-header-tall')).toBe(false);
    view.unmount();
  });

  it('reacts to the ResizeObserver, rounds the height up and cleans both up on unmount', async () => {
    const view = await mount();
    const header = headerOf();
    const root = document.documentElement;
    const observer = FakeResizeObserver.instances.find((one) => one.targets.includes(header));
    if (observer === undefined) throw new Error('no ResizeObserver watches the draft header');

    setInnerHeight(500);
    withHeight(header, 63.2);
    act(() => { observer.fire(); });
    expect(root.style.getPropertyValue('--draft-header-h')).toBe('64px');
    expect(root.hasAttribute('data-draft-header-tall')).toBe(true);

    view.unmount();
    expect(root.hasAttribute('data-draft-header-tall')).toBe(false);
    expect(root.style.getPropertyValue('--draft-header-h')).toBe('');
    expect(observer.disconnected).toBe(true);
  });
});
