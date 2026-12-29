// Build switches read through one small module: "on" is on for everybody, "try" only in a browser that asked for
// the trial (localStorage arzi.try = "1"), and anything else is off. No mark is ever written for an ordinary browser.
export const TRY_KEY = 'arzi.try';

/** True while this browser has asked for the trial. A storage that throws reads as off. */
export const trialOn = (): boolean => {
  try {
    return localStorage.getItem(TRY_KEY) === '1';
  } catch {
    return false;
  }
};

/** The one reader of every feature switch value. */
export const switchOn = (value: string | undefined): boolean => {
  const v = (value ?? '').trim().toLowerCase();
  if (v === 'on') return true;
  if (v !== 'try') return false;
  return trialOn();
};

/** Sets or removes the trial mark; answers whether the store accepted it. */
export const setTrial = (on: boolean): boolean => {
  try {
    if (on) localStorage.setItem(TRY_KEY, '1');
    else localStorage.removeItem(TRY_KEY);
    return true;
  } catch {
    return false;
  }
};

/**
 * Reads ?try=1 (sets the mark) or ?try=0 (removes it), then takes the parameter out of the address, leaving the path,
 * the other parameters and the fragment as they were. Answers whether the address held the parameter.
 */
export const applyTryParam = (search: string, replace: (url: string) => void): boolean => {
  if (search === '') return false;
  const params = new URLSearchParams(search);
  if (!params.has('try')) return false;
  const value = params.get('try');
  if (value === '1') setTrial(true);
  else if (value === '0') setTrial(false);
  params.delete('try');
  const rest = params.toString();
  const pathname = typeof window === 'undefined' ? '' : window.location.pathname;
  const hash = typeof window === 'undefined' ? '' : window.location.hash;
  replace(`${pathname}${rest === '' ? '' : `?${rest}`}${hash}`);
  return true;
};

// Applied when this module first loads, so every switch read afterwards (including module-level reads when App.tsx
// loads) sees the answer. main.tsx imports this module before App; App also reaches it through its switch files.
if (typeof window !== 'undefined' && typeof window.location !== 'undefined' && typeof window.history !== 'undefined') {
  applyTryParam(window.location.search, (url) => window.history.replaceState(null, '', url));
}
