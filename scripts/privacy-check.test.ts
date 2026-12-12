import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeAll, expect, test } from 'vitest';

interface Finding {
  path: string;
  line: number;
  rule: string;
}

interface AllowEntry {
  path: string;
  rule: string;
  source: string;
}

interface PrivacyCheckModule {
  scanText: (path: string, text: string, allow: readonly AllowEntry[]) => Finding[];
}

const scriptPath = fileURLToPath(new URL('./privacy-check.mjs', import.meta.url));
// A non-literal specifier keeps TypeScript from resolving the untyped .mjs module.
const moduleSpecifier: string = './privacy-check.mjs';

let scanText: PrivacyCheckModule['scanText'];

beforeAll(async () => {
  const mod = (await import(moduleSpecifier)) as PrivacyCheckModule;
  scanText = mod.scanText;
});

const otherEmail = 'other' + '@' + 'example.org';
const anthropicKey = 'sk-' + 'ant-' + 'a'.repeat(40);
const googleKey = 'AIza' + 'b'.repeat(35);
const privateKeyHeader = '-----BEGIN ' + 'PRIVATE KEY-----';
const phone = '+91 ' + '9' + '0'.repeat(9);
const citation = '(2099) 99 ' + 'SCC 999';

function runGit(cwd: string, args: readonly string[]): void {
  const result = spawnSync('git', args, { cwd, encoding: 'utf8' });
  if (result.status !== 0) {
    throw new Error(`git ${args.join(' ')} failed: ${result.stderr}`);
  }
}

function runCli(cwd: string): { status: number | null; stdout: string } {
  const result = spawnSync(process.execPath, [scriptPath], { cwd, encoding: 'utf8' });
  return { status: result.status, stdout: result.stdout };
}

test('allows advocate address', () => {
  expect(scanText('docs/contact.md', 'advocate@example.com', [])).toEqual([]);
});

test('flags other email', () => {
  const findings = scanText('docs/contact.md', `Write to ${otherEmail}`, []);
  expect(findings).toContainEqual(
    expect.objectContaining({ path: 'docs/contact.md', line: 1, rule: 'email' }),
  );
});

test('flags Anthropic-style key', () => {
  const findings = scanText('src/config.ts', `const key = '${anthropicKey}';`, []);
  expect(findings.map((f) => f.rule)).toContain('api_key');
});

test('flags Google-style key', () => {
  const findings = scanText('src/config.ts', `const key = '${googleKey}';`, []);
  expect(findings.map((f) => f.rule)).toContain('api_key');
});

test('flags private key block', () => {
  const findings = scanText('certs/server.pem', `${privateKeyHeader}\nMIIE\n`, []);
  expect(findings.map((f) => f.rule)).toContain('private_key');
});

test('flags secret files', () => {
  for (const path of ['.dev.vars', 'apps/relay/.env']) {
    const findings = scanText(path, 'NAME=value\n', []);
    expect(findings).toContainEqual(expect.objectContaining({ path, rule: 'secret_file' }));
  }
});

test('flags phone', () => {
  const findings = scanText('docs/notes.md', `Call ${phone} today`, []);
  expect(findings.map((f) => f.rule)).toContain('phone');
});

test('flags citation shape', () => {
  const findings = scanText('docs/notes.md', `See ${citation}.`, []);
  expect(findings.map((f) => f.rule)).toContain('citation');
});

test('allow-list suppresses', () => {
  const allow: AllowEntry[] = [{ path: 'docs/notes.md', rule: 'citation', source: 'recorded' }];
  expect(scanText('docs/notes.md', `See ${citation}.`, allow)).toEqual([]);
});

test('skips lockfile for key rules', () => {
  const integrity = 'sha512-' + 'Q'.repeat(43) + 'z'.repeat(43) + '==';
  const lockfile = JSON.stringify(
    {
      name: 'arzi',
      lockfileVersion: 3,
      packages: {
        'node_modules/example': {
          version: '1.0.0',
          resolved: 'https://registry.npmjs.org/example/-/example-1.0.0.tgz',
          integrity,
        },
      },
    },
    null,
    2,
  );
  expect(scanText('package-lock.json', lockfile, [])).toEqual([]);
});

test('CLI exit codes', () => {
  const dir = mkdtempSync(join(tmpdir(), 'arzi-privacy-'));
  try {
    runGit(dir, ['init', '-q']);
    writeFileSync(join(dir, 'README.md'), '# Clean repo\n');
    runGit(dir, ['add', 'README.md']);

    const clean = runCli(dir);
    expect(clean.status).toBe(0);
    expect(clean.stdout).toContain('privacy: 0 findings');

    writeFileSync(join(dir, 'notes.txt'), `first line\nCall ${phone}\n`);
    runGit(dir, ['add', 'notes.txt']);

    const dirty = runCli(dir);
    expect(dirty.status).toBe(1);
    expect(dirty.stdout).toContain('notes.txt:2 phone');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}, 30_000);
