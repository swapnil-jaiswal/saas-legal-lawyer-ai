import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const webDir = resolve(dirname(fileURLToPath(import.meta.url)), '..') + '/';
const publicDir = `${webDir}public/`;
const readPublic = (name: string): string => readFileSync(`${publicDir}${name}`, 'utf8');

// Every address the app, its pages and its redirects use, as the path the server sees (the hash of an in-app place
// never reaches the server). Each must be served by a real file in public/ or a vite HTML input, so none relies on
// the old index.html fallback that a top-level 404.html turns off.
const ADDRESSES = [
  '/',
  '/about',
  '/privacy',
  '/admin',
  '/admin/',
  '/admin.html',
  '/pages.css',
  '/manifest.webmanifest',
  '/icon.svg',
  '/icon-192.png',
  '/icon-512.png',
  '/fonts/inter-latin.woff2',
  '/fonts/noto-sans-devanagari.woff2',
  '/fonts/source-serif-4-latin.woff2',
  '/fonts/noto-serif-devanagari.woff2',
  '/credits/ikanoon-desktop.png',
  '/credits/ikanoon-mobile.png',
  '/lucide-LICENSE.txt',
];

/** The file that serves a path: a vite HTML input at the root, else a public/ file with or without .html. */
const servedBy = (path: string): string | null => {
  const clean = path.replace(/\/+$/, '') || '/';
  if (clean === '/') return existsSync(`${webDir}index.html`) ? 'index.html' : null;
  for (const candidate of [`${publicDir}${clean.slice(1)}.html`, `${publicDir}${clean.slice(1)}`, `${webDir}${clean.slice(1)}.html`, `${webDir}${clean.slice(1)}`]) {
    if (existsSync(candidate)) return candidate.slice(webDir.length);
  }
  return null;
};

describe('public/404.html', () => {
  it('exists and uses the site stylesheet, with no script and no style of its own', () => {
    const html = readPublic('404.html');
    expect(html).toContain('<!doctype html>');
    expect(html).toContain('<link rel="stylesheet" href="/pages.css">');
    expect(html).not.toMatch(/<script/i);
    expect(html).not.toMatch(/<style/i);
    expect(html).not.toMatch(/\sstyle\s*=/i);
  });

  it('marks the English and the Hindi text with lang attributes', () => {
    const html = readPublic('404.html');
    expect(html).toContain('<html lang="en">');
    expect(html).toMatch(/<[a-z]+\b[^>]*\slang="hi"/);
    expect(html).toContain('Page not found');
    expect(html).toContain('पेज नहीं मिला');
    // every run of Devanagari sits inside an element marked lang="hi"
    const outside = html.replace(/<(section|span)\b[^>]*\slang="hi"[^>]*>[\s\S]*?<\/\1>/g, '');
    expect(outside).not.toMatch(/\p{Script=Devanagari}/u);
  });

  it('has exactly one link, to /', () => {
    const html = readPublic('404.html');
    const links = [...html.matchAll(/<a\b[^>]*>/gi)].map((match) => match[0]);
    expect(links).toHaveLength(1);
    expect(links[0]).toMatch(/\shref="\/"/);
  });
});

describe('the addresses the site uses', () => {
  it('each is served by a real file in public/ or a vite HTML input, never by a fallback', () => {
    for (const address of ADDRESSES) {
      const file = servedBy(address);
      expect(file, `${address} has no file of its own`).not.toBeNull();
    }
  });

  it('the vite inputs are the two root HTML documents', () => {
    const config = readFileSync(`${webDir}vite.config.ts`, 'utf8');
    expect(config).toContain('index.html');
    expect(config).toContain('admin.html');
    expect(existsSync(`${webDir}index.html`)).toBe(true);
    expect(existsSync(`${webDir}admin.html`)).toBe(true);
  });

  it('every _redirects source points to an address that resolves', () => {
    const lines = readPublic('_redirects')
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line !== '' && !line.startsWith('#'));
    expect(lines.length).toBeGreaterThan(0);
    for (const line of lines) {
      const [source, target] = line.split(/\s+/);
      expect(source).toBeDefined();
      expect(target, `no target for ${line}`).toBeDefined();
      expect(servedBy(target ?? ''), `${line} targets a path with no file`).not.toBeNull();
    }
  });

  it('the manifest start_url and icons resolve', () => {
    const manifest = JSON.parse(readPublic('manifest.webmanifest')) as {
      start_url: string;
      scope?: string;
      icons: { src: string }[];
    };
    expect(servedBy(manifest.start_url)).toBe('index.html');
    if (manifest.scope !== undefined) expect(servedBy(manifest.scope)).not.toBeNull();
    for (const icon of manifest.icons) expect(servedBy(icon.src), icon.src).not.toBeNull();
  });

  it('there is no service worker or offline file to keep working', () => {
    expect(existsSync(`${publicDir}sw.js`)).toBe(false);
    expect(existsSync(`${publicDir}service-worker.js`)).toBe(false);
  });
});
