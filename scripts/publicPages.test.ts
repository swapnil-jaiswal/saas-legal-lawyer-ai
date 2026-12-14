// The two public pages are named on Google's consent screen: they must be there, name no private address and link to
// each other at the addresses the consent screen uses.
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const at = (name: string): string => {
  const path = [resolve('apps/web/public', name), resolve('../apps/web/public', name)].find((one) => existsSync(one));
  if (path === undefined) throw new Error(`${name} is missing`);
  return readFileSync(path, 'utf8');
};

describe('the public pages', () => {
  it('the privacy page names the Google policy with its Limited Use requirements', () => {
    const text = at('privacy.html').replace(/<[^>]+>/g, '');
    expect(text).toContain("Arzi's use of information received from Google APIs follows the Google API Services User Data "
      + 'Policy, including the Limited Use requirements.');
  });

  it('the privacy page has exactly one place for the contact address and holds no address itself', () => {
    const page = at('privacy.html');
    expect(page.match(/<!--contact-->[^<]+<!--\/contact-->/g)).toHaveLength(1);
    expect(page).not.toMatch(/[\w.+-]+@[\w-]+\.[\w.]+/);
    expect(at('about.html')).not.toMatch(/[\w.+-]+@[\w-]+\.[\w.]+/);
  });

  it('the pages link to each other and to the app, and load nothing from another host', () => {
    expect(at('about.html')).toContain('href="/privacy"');
    expect(at('privacy.html')).toContain('href="/about"');
    for (const name of ['about.html', 'privacy.html']) {
      expect(at(name)).toContain('href="/"');
      expect(at(name)).not.toMatch(/<script|src="http|<link[^>]+href="http/);
    }
    expect(at('pages.css')).not.toMatch(/url\(|@import/);
  });
});
