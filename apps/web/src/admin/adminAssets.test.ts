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

  it('public/_headers guards /admin.html with the planned CSP and headers', () => {
    const headers = read('../../public/_headers');
    const block = headers.split(/\r?\n\r?\n/).find((part) => part.trim().startsWith('/admin.html'));
    expect(block).toBeDefined();
    const text = block ?? '';
    expect(text).toContain(
      `Content-Security-Policy: default-src 'none'; script-src 'self'; style-src 'self'; connect-src ${RELAY}; ` +
        "base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
    );
    expect(text).toContain('Cross-Origin-Opener-Policy: same-origin');
    expect(text).toContain('Referrer-Policy: no-referrer');
    expect(text).toContain('Cache-Control: no-store');
  });
});
