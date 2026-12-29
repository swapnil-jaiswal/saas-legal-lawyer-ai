import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const read = (path: string): string => readFileSync(fileURLToPath(new URL(path, import.meta.url)), 'utf8');

const RELAY = 'https://arzi-relay.arzisupport.workers.dev';

describe('the admin page files', () => {
  it('admin.html loads the admin entry, not the advocate app', () => {
    const html = read('../../admin.html');
    expect(html).toContain('<div id="root"></div>');
    expect(html).toContain('<script type="module" src="/src/admin/main.tsx"></script>');
    expect(html).not.toContain('/src/main.tsx');
    expect(html).not.toContain('manifest.webmanifest');
  });

  it('vite.config.ts builds admin.html as a second input beside index.html', () => {
    const config = read('../../vite.config.ts');
    expect(config).toContain('index.html');
    expect(config).toContain('admin.html');
  });

  // Decision (AF3, Fable H3 and Opus M3): Pages serves the admin document at /admin (it drops .html), so the
  // header block is repeated for /admin, /admin.html and /admin/, and img-src 'self' allows the page's own icon.
  it('public/_headers guards /admin, /admin.html and /admin/ with the planned CSP and headers', () => {
    const headers = read('../../public/_headers');
    const blocks = headers.split(/\r?\n\r?\n/);
    for (const path of ['/admin', '/admin.html', '/admin/']) {
      const block = blocks.find((part) => part.trim().split(/\r?\n/)[0]?.trim() === path);
      expect(block, `no block for ${path}`).toBeDefined();
      const text = block ?? '';
      expect(text).toContain(
        `Content-Security-Policy: default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; ` +
          `connect-src ${RELAY}; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`,
      );
      expect(text).toContain('Cross-Origin-Opener-Policy: same-origin');
      expect(text).toContain('Referrer-Policy: no-referrer');
      expect(text).toContain('Cache-Control: no-store');
    }
  });

  // The main site may be framed by itself only, and it sets no Cross-Origin-Opener-Policy: Google sign-in opens its own
  // window and must keep working. The admin blocks keep their own 'none' frame policy, which the browser enforces beside
  // the site-wide one that Pages joins onto /admin.
  it('public/_headers frames the main site only by itself, with no opener policy, and keeps /admin unframed', () => {
    const headers = read('../../public/_headers');
    const blocks = headers.split(/\r?\n\r?\n/);
    const site = blocks.find((part) => part.trim().split(/\r?\n/)[0]?.trim() === '/*');
    expect(site, 'no block for /*').toBeDefined();
    const lines = (site ?? '').trim().split(/\r?\n/).map((line) => line.trim());
    expect(lines).toEqual(['/*', "Content-Security-Policy: frame-ancestors 'self'", 'X-Content-Type-Options: nosniff']);
    for (const path of ['/admin', '/admin.html', '/admin/']) {
      const block = blocks.find((part) => part.trim().split(/\r?\n/)[0]?.trim() === path) ?? '';
      expect(block).toContain("frame-ancestors 'none'");
    }
  });
});
