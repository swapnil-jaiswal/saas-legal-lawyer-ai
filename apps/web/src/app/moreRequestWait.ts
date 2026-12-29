// One Request more sent to the relay's own path and given up after the app's short relay wait: only the answer the
// contract describes counts as sent, the call is aborted at the wait, and what answers later is dropped. stop()
// aborts it at once, for a screen that goes while the request is still on its way. Nothing is sent again by itself.
import { parseMoreRequestResponse } from '@arzi/core/limits';
import type { MoreRequestResponse } from '@arzi/core/limits';

export type MoreAsk = {
  done: Promise<MoreRequestResponse | null>;
  stop(): void;
};

export const askMoreRequest = (
  fetchImpl: typeof fetch,
  url: string,
  token: string,
  limit: string | null,
  note: string,
  waitMs: number,
): MoreAsk => {
  const own = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const ask = async (): Promise<MoreRequestResponse | null> => {
    try {
      const response = await fetchImpl(url, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ limit, note }),
        signal: own.signal,
      });
      // Only the answer the contract describes counts as sent: an empty or unreadable 200 is a failure, as in the
      // relay client, so the caller keeps the typed note and offers another try.
      if (!response.ok) return null;
      let body: unknown;
      try {
        body = JSON.parse(await response.text()) as unknown;
      } catch {
        return null;
      }
      return parseMoreRequestResponse(body);
    } catch {
      return null;
    }
  };
  const late = new Promise<null>((resolve) => {
    timer = setTimeout(() => {
      own.abort();
      resolve(null);
    }, waitMs);
  });
  const stop = (): void => {
    if (timer !== undefined) {
      clearTimeout(timer);
      timer = undefined;
    }
    own.abort();
  };
  const done = Promise.race([ask(), late]).finally(() => {
    if (timer !== undefined) {
      clearTimeout(timer);
      timer = undefined;
    }
  });
  return { done, stop };
};
