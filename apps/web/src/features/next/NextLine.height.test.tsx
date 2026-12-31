// The next-line bar's measured height is kept on the root as --next-line-h, so the navigation stacking, the page's
// bottom reserve and the scroll padding all follow it when large text makes the bar taller; cleaned up on unmount.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render } from '@testing-library/react';
import { translate } from '@arzi/core/i18n';
import type { NextState } from '@arzi/core/nextStep';
import { NextLine } from './NextLine';

const t = (key: string, params?: Readonly<Record<string, string | number>>) => translate('en', key, params);

const base: NextState = {
  docKind: 'petition', petitioners: 1, respondents: 1, orderAndFactsGiven: true,
  factsUnconfirmed: 0, datesUnconfirmed: 0, stoppingQuestions: 1,
  sections: { total: 2, drafted: 2, nextName: null }, sectionsToReview: [],
  basisParagraphs: [], downloadBlockers: 0, downloaded: false, lastDownloaded: null,
};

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

const withHeight = (node: HTMLElement, height: number): void => {
  node.getBoundingClientRect = () => ({
    height, width: 375, top: 0, left: 0, right: 375, bottom: height, x: 0, y: 0,
    toJSON: () => ({}),
  }) as DOMRect;
};

beforeEach(() => {
  FakeResizeObserver.instances = [];
  vi.stubGlobal('ResizeObserver', FakeResizeObserver);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  document.documentElement.style.removeProperty('--next-line-h');
});

describe('NextLine: measured bar height', () => {
  it('writes the rounded height on the root, follows the observer, and removes it on unmount', () => {
    const view = render(<NextLine state={base} t={t} onGo={() => undefined} />);
    const bar = document.querySelector('.next-line');
    if (!(bar instanceof HTMLElement)) throw new Error('no next-line bar');
    const root = document.documentElement;
    const observer = FakeResizeObserver.instances.find((one) => one.targets.includes(bar));
    if (observer === undefined) throw new Error('no ResizeObserver watches the next-line bar');

    withHeight(bar, 109.5);
    act(() => { observer.fire(); });
    expect(root.style.getPropertyValue('--next-line-h')).toBe('110px');

    withHeight(bar, 272.2);
    act(() => { observer.fire(); });
    expect(root.style.getPropertyValue('--next-line-h')).toBe('273px');

    view.unmount();
    expect(root.style.getPropertyValue('--next-line-h')).toBe('');
    expect(observer.disconnected).toBe(true);
  });
});
