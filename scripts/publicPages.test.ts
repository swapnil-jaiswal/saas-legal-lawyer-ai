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

  it('the pages say how dictation works, without claiming the sound is kept', () => {
    const plain = (name: string): string => at(name).replace(/<[^>]+>/g, '').replace(/\s+/g, ' ');
    const privacy = plain('privacy.html');
    for (const sentence of [
      "what you speak is sent in short parts through Arzi's server to Cloudflare's speech service to be turned into text.",
      'Arzi does not store the sound.',
      'Names you speak are not masked in the sound.',
      "Arzi's server counts the seconds used each day.",
      'You check the text before you put it into the draft.',
    ]) expect(privacy, `${sentence} is missing`).toContain(sentence);
    const about = plain('about.html');
    for (const phrase of [
      "What the advocate speaks is sent in short parts through Arzi's server to Cloudflare's speech service.",
      'Arzi does not store the sound',
      'spoken names are not masked in the sound',
      "Arzi's server counts the seconds used each day.",
      'The advocate checks the text before it goes into the draft.',
      'The button appears only when the office has switched dictation on.',
    ]) expect(about, `${phrase} is missing`).toContain(phrase);
    for (const name of ['about.html', 'privacy.html']) {
      expect(at(name)).not.toMatch(/Arzi (stores|keeps|records) the sound/i);
    }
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
