// N5: the notice reads in both languages, offers the button only where a press can help, and never sends by itself.
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { relayFault } from '@arzi/core/relayFaults';
import { RelayFaultNotice } from './RelayFaultNotice';
import { englishLeft, renderHindi } from '../i18n/testing';

describe('RelayFaultNotice', () => {
  it('says what happened, that the text is safe, whether it counted and what to do now, in English', () => {
    render(<RelayFaultNotice fault={relayFault('model', 'upstream_timeout')} />);
    const notice = screen.getByRole('alert');
    expect(notice).toHaveTextContent('The service took too long to answer, so this call was stopped.');
    expect(notice).toHaveTextContent('Your text is safe. Nothing you typed was changed or lost.');
    expect(notice).toHaveTextContent('The app cannot tell whether this call used part of a monthly draft.');
    expect(notice).toHaveTextContent('Press Try again. Nothing more is sent until you do.');
  })

  it('offers Try again for a timeout, and the press calls the one action it was given', async () => {
    const onTryAgain = vi.fn();
    render(<RelayFaultNotice fault={relayFault('model', 'upstream_timeout')} onTryAgain={onTryAgain} />);
    const button = screen.getByRole('button', { name: 'Try again' });
    expect(button).toBeInTheDocument();
    await userEvent.click(button);
    expect(onTryAgain).toHaveBeenCalledTimes(1);
  })

  it('never calls the action by itself, however long it stays on the screen', async () => {
    const onTryAgain = vi.fn();
    vi.useFakeTimers();
    try {
      render(<RelayFaultNotice fault={relayFault('model', 'upstream_timeout')} onTryAgain={onTryAgain} />);
      vi.advanceTimersByTime(120_000);
      expect(onTryAgain).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  })

  it('offers no button where pressing again cannot help, and says who to ask instead', () => {
    const onTryAgain = vi.fn();
    render(<RelayFaultNotice fault={relayFault('model', 'not_configured')} onTryAgain={onTryAgain} />);
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('Tell the person who runs the app that drafting needs to be set up.');
    expect(screen.getByRole('alert')).toHaveTextContent('This call did not use up one of your monthly drafts.');
  })

  it('keeps a paying route honest: a bad answer may have counted, and the app says it cannot tell', () => {
    render(<RelayFaultNotice fault={relayFault('model', 'upstream_error')} />);
    expect(screen.getByRole('alert')).toHaveTextContent(
      'The app cannot tell whether this call used part of a monthly draft. Check the usage meter.');
    expect(screen.getByRole('alert')).not.toHaveTextContent('Nothing more is sent or charged until you choose.');
  })

  it('reads every line in Hindi, with no English left on the screen', () => {
    renderHindi(<RelayFaultNotice fault={relayFault('reading', 'upstream_timeout')} onTryAgain={() => undefined} />);
    const notice = screen.getByRole('alert');
    expect(notice).toHaveTextContent('सेवा ने जवाब देने में बहुत समय लिया, इसलिए यह कॉल रोक दी गई।');
    expect(notice).toHaveTextContent('फिर कोशिश करें');
    expect(screen.getByRole('button', { name: 'फिर कोशिश करें' })).toBeInTheDocument();
    expect(englishLeft(notice)).toEqual([]);
  })

  it('reads the month\'s allowance in Hindi too, and the button is gone because a press cannot help', () => {
    renderHindi(<RelayFaultNotice fault={relayFault('reading', 'quota_exceeded')} onTryAgain={() => undefined} />);
    const notice = screen.getByRole('alert');
    expect(notice).toHaveTextContent('इस महीने के लिए आपके खाते के सारे सारांश और समीक्षाएँ पूरे हो गए।');
    expect(notice).toHaveTextContent('इससे इस महीने का कोई सारांश या समीक्षा नहीं गई।');
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  })

  it('shows no button when the caller has no action to offer, even on a retryable code', () => {
    render(<RelayFaultNotice fault={relayFault('ik', 'network')} />);
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    // The line that explains nothing was charged is still shown, because the code is the one worth pressing again.
    expect(screen.getByRole('alert')).toHaveTextContent('The app will not repeat this call by itself.');
  })

  it('reads the Indian Kanoon cap in that route\'s own words', () => {
    render(<RelayFaultNotice fault={relayFault('ik', 'ik_cap_reached')} />);
    const notice = screen.getByRole('alert');
    expect(notice).toHaveTextContent('You have used all the research searches your account allows this month.');
    expect(notice).toHaveTextContent('This did not use one of your research searches.');
  })

  it('offers Try again after an answer that could not be used, on every route it is shown', async () => {
    for (const route of ['model', 'reading', 'ik'] as const) {
      const onTryAgain = vi.fn();
      const { unmount } = render(<RelayFaultNotice fault={relayFault(route, 'invalid_output')} onTryAgain={onTryAgain} />);
      const notice = screen.getByRole('alert');
      expect(notice).toHaveTextContent('Press Try again');
      expect(notice).not.toHaveTextContent(/make the section shorter/i);
      await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
      expect(onTryAgain).toHaveBeenCalledTimes(1);
      unmount();
    }
  })
})

describe('RelayFaultNotice: a paused service', () => {
  it('reads the pause words on drafting, reading and Indian Kanoon, with no Try again button, in English and Hindi', () => {
    const routes = ['model', 'reading', 'ik'] as const;
    for (const route of routes) {
      const onTryAgain = vi.fn();
      const { unmount } = render(<RelayFaultNotice fault={relayFault(route, 'service_paused')} onTryAgain={onTryAgain} />);
      const notice = screen.getByRole('alert');
      expect(notice).toHaveTextContent(
        'This service is paused for now by the person who runs the app, so this call was not made.');
      expect(notice).not.toHaveTextContent('Something went wrong on the app side');
      expect(screen.queryByRole('button')).not.toBeInTheDocument();
      unmount();
    }
    for (const route of routes) {
      const onTryAgain = vi.fn();
      const { unmount } = renderHindi(
        <RelayFaultNotice fault={relayFault(route, 'service_paused')} onTryAgain={onTryAgain} />);
      const notice = screen.getByRole('alert');
      expect(notice).toHaveTextContent('ऐप चलाने वाले ने यह सेवा अभी रोकी हुई है, इसलिए यह कॉल नहीं हुई।');
      expect(notice).toHaveTextContent('बाद में दोबारा कोशिश करें, जब यह फिर चालू हो।');
      expect(notice).not.toHaveTextContent('ऐप की ओर से कुछ गड़बड़ हुई');
      expect(englishLeft(notice)).toEqual([]);
      expect(screen.queryByRole('button')).not.toBeInTheDocument();
      unmount();
    }
  });
});

describe('RelayFaultNotice: the words never name a button that is not drawn', () => {
  it('on any route and code, a notice without a Try again button never tells the advocate to press it', () => {
    for (const route of ['model', 'reading', 'ik'] as const) {
      for (const code of ['bad_request', 'unauthenticated', 'not_allowed', 'quota_exceeded', 'spend_ceiling_reached',
        'ik_cap_reached', 'service_paused', 'upstream_unavailable', 'upstream_busy', 'internal', 'payload_too_large',
        'not_configured', 'upstream_error', 'upstream_timeout', 'network', 'invalid_output', 'unmasked_name', 'truncated']) {
        const { unmount } = render(<RelayFaultNotice fault={relayFault(route, code)} onTryAgain={() => undefined} />);
        const notice = screen.getByRole('alert');
        if (screen.queryByRole('button') === null) {
          expect(notice.textContent ?? '', `${route} ${code}`).not.toMatch(/press Try again/i);
          expect(notice.textContent ?? '', `${route} ${code}`).not.toContain('फिर कोशिश करें');
        }
        unmount();
      }
    }
  });
});

describe('RelayFaultNotice: a section cut at the output limit', () => {
  it('says the answer was too long and cut off, advises a shorter section, and offers Try again', async () => {
    const onTryAgain = vi.fn();
    render(<RelayFaultNotice fault={relayFault('model', 'truncated')} onTryAgain={onTryAgain} />);
    const notice = screen.getByRole('alert');
    expect(notice).toHaveTextContent(
      'The answer was too long and was cut off, so it was not used. Ask for a shorter section.');
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(onTryAgain).toHaveBeenCalledTimes(1);
  });

  it('reads the cut-off words in Hindi too, with the button', () => {
    renderHindi(<RelayFaultNotice fault={relayFault('model', 'truncated')} onTryAgain={() => undefined} />);
    const notice = screen.getByRole('alert');
    expect(notice).toHaveTextContent('छोटा भाग माँगें');
    expect(screen.getByRole('button', { name: 'फिर कोशिश करें' })).toBeInTheDocument();
    expect(englishLeft(notice)).toEqual([]);
  });
});
