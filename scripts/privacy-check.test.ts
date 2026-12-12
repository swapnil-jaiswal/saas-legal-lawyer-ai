import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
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
  match?: string;
}

interface PrivacyCheckModule {
  scanText: (path: string, text: string, allow: readonly AllowEntry[]) => Finding[];
  loadAllowList: (path: string) => AllowEntry[];
}

const scriptPath = fileURLToPath(new URL('./privacy-check.mjs', import.meta.url));
// A non-literal specifier keeps TypeScript from resolving the untyped .mjs module.
const moduleSpecifier: string = './privacy-check.mjs';

let scanText: PrivacyCheckModule['scanText'];
let loadAllowList: PrivacyCheckModule['loadAllowList'];

beforeAll(async () => {
  const mod = (await import(moduleSpecifier)) as PrivacyCheckModule;
  scanText = mod.scanText;
  loadAllowList = mod.loadAllowList;
});

// Every sample below that resembles a secret, phone, email or citation is
// assembled at runtime, so this file passes the privacy check itself.
const at = '@';
const otherEmail = 'other' + at + 'example.org';
const clerkEmail = 'clerk' + at + 'example.com';
const anthropicKey = 'sk-' + 'ant-' + 'a'.repeat(40);
const googleKey = 'AIza' + 'b'.repeat(35);
const awsKey = 'AKIA' + 'C'.repeat(16);
const privateKeyHeader = '-----BEGIN ' + 'PRIVATE KEY-----';
const pgpKeyHeader = '-----BEGIN PGP ' + 'PRIVATE KEY BLOCK-----';
const mobileHead = '98765';
const mobileTail = '43210';
const mobile = mobileHead + mobileTail;
const phone = '+91 ' + mobile;
// Real judgment citations are forbidden: year 2099 and number 999 only.
const Y = '2099';
const N = '999';
const citation = `(${Y}) ${N} SCC ${N}`;
const otherCitation = `AIR ${Y} SC ${N}`;
const literalValue = 'Xk29' + 'vB7'.repeat(6);

function rulesOf(path: string, text: string, allow: readonly AllowEntry[] = []): string[] {
  return scanText(path, text, allow).map((f) => f.rule);
}

function runGit(cwd: string, args: readonly string[]): string {
  const result = spawnSync('git', args, { cwd, encoding: 'utf8' });
  if (result.status !== 0) {
    throw new Error(`git ${args.join(' ')} failed: ${result.stderr}`);
  }
  return result.stdout.trim();
}

function runCli(
  cwd: string,
  args: readonly string[] = [],
): { status: number | null; stdout: string; stderr: string } {
  const result = spawnSync(process.execPath, [scriptPath, ...args], { cwd, encoding: 'utf8' });
  return { status: result.status, stdout: result.stdout, stderr: result.stderr };
}

function initRepo(): string {
  const dir = mkdtempSync(join(tmpdir(), 'arzi-privacy-'));
  runGit(dir, ['init', '-q']);
  runGit(dir, ['config', '--local', 'user.name', 'Arzi Test']);
  runGit(dir, ['config', '--local', 'user.email', 'advocate@example.com']);
  runGit(dir, ['config', '--local', 'commit.gpgsign', 'false']);
  return dir;
}

function writeRepoFile(dir: string, path: string, content: string | Buffer): void {
  const full = join(dir, path);
  mkdirSync(dirname(full), { recursive: true });
  writeFileSync(full, content);
}

function commitAll(dir: string, message: string): string {
  runGit(dir, ['add', '-A']);
  runGit(dir, ['commit', '-q', '-m', message]);
  return runGit(dir, ['rev-parse', 'HEAD']);
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// --- email (item 9) ---------------------------------------------------------

test('allows advocate address', () => {
  expect(scanText('docs/contact.md', 'advocate@example.com', [])).toEqual([]);
});

test('flags other email', () => {
  const findings = scanText('docs/contact.md', `Write to ${otherEmail}`, []);
  expect(findings).toContainEqual(
    expect.objectContaining({ path: 'docs/contact.md', line: 1, rule: 'email' }),
  );
});

const emailNotFlagged: ReadonlyArray<{ name: string; text: string }> = [
  { name: 'advocate address', text: 'Write to advocate@example.com today' },
  { name: 'SSH remote', text: 'git clone ' + 'git' + at + 'github.com:arzi/arzi.git' },
  { name: 'retina file name', text: '![logo](assets/logo' + at + '2x.png)' },
  { name: 'bare retina file name', text: 'logo' + at + '2x.png' },
];

for (const { name, text } of emailNotFlagged) {
  test(`email not flagged: ${name}`, () => {
    expect(rulesOf('docs/contact.md', text)).not.toContain('email');
  });
}

test('flags other example.com addresses', () => {
  expect(rulesOf('docs/contact.md', `Write to ${clerkEmail}`)).toContain('email');
});

// --- api_key (item 3) -------------------------------------------------------

test('flags Anthropic-style key', () => {
  const findings = scanText('src/config.ts', `const key = '${anthropicKey}';`, []);
  expect(findings.map((f) => f.rule)).toContain('api_key');
});

test('flags Google-style key', () => {
  const findings = scanText('src/config.ts', `const key = '${googleKey}';`, []);
  expect(findings.map((f) => f.rule)).toContain('api_key');
});

const jwt = [
  'eyJ' + 'hbGciOiJIUzI1NiJ9',
  'eyJ' + 'zdWIiOiI5OTkifQ',
  'c2lnbmF0dXJl' + 'X3ZhbHVlXzk5OQ',
].join('.');

const apiKeyFlagged: ReadonlyArray<{ name: string; path: string; text: string }> = [
  { name: 'JSON Web Token', path: 'src/auth.ts', text: `const header = 'Bearer ${jwt}';` },
  { name: 'npm token', path: 'docs/setup.md', text: 'npm' + '_' + 'A1b2'.repeat(9) },
  { name: 'Google OAuth token', path: 'docs/setup.md', text: 'ya29' + '.' + 'a0Af' + 'Zx9'.repeat(14) },
  { name: 'NAME_KEY=value', path: 'deploy/settings.txt', text: 'API' + '_KEY=' + literalValue },
  { name: 'name-token: value', path: 'deploy/settings.yaml', text: 'auth' + '-token: ' + literalValue },
  { name: 'quoted SECRET', path: 'src/config.ts', text: `const CLIENT${'_'}SECRET = '${literalValue}';` },
  { name: 'lower-case password', path: 'src/config.ts', text: `db${'_'}password = "${literalValue}"` },
  { name: 'camel-case key in object', path: 'src/config.ts', text: `const c = { api${'Key'}: '${literalValue}' };` },
];

for (const { name, path, text } of apiKeyFlagged) {
  test(`api_key flagged: ${name}`, () => {
    expect(rulesOf(path, text)).toContain('api_key');
  });
}

const apiKeyNotFlagged: ReadonlyArray<{ name: string; path: string; text: string }> = [
  { name: 'placeholder value', path: 'deploy/settings.txt', text: 'API' + '_KEY=placeholder_' + '0'.repeat(12) },
  { name: 'example value', path: 'deploy/settings.txt', text: 'AUTH' + '_TOKEN=example-' + 'value-'.repeat(3) },
  { name: 'test value', path: 'deploy/settings.txt', text: 'CLIENT' + '_SECRET=test_' + 'value_'.repeat(3) },
  { name: 'short literal', path: 'deploy/settings.txt', text: 'DB' + '_PASSWORD=' + 'abc123' },
  { name: 'type annotation', path: 'src/types.ts', text: 'interface C { apiKey: string }' },
  { name: 'long type name', path: 'src/types.ts', text: 'let refresh' + 'Token: Refresh' + 'TokenPayload;' },
  { name: 'function call', path: 'src/auth.ts', text: 'const token = ' + 'getAccessToken' + 'FromSource();' },
];

for (const { name, path, text } of apiKeyNotFlagged) {
  test(`api_key not flagged: ${name}`, () => {
    expect(rulesOf(path, text)).not.toContain('api_key');
  });
}

// --- private_key (item 4) ---------------------------------------------------

test('flags private key block', () => {
  const findings = scanText('certs/server.pem', `${privateKeyHeader}\nMIIE\n`, []);
  expect(findings.map((f) => f.rule)).toContain('private_key');
});

test('flags PGP private key block', () => {
  const findings = scanText('docs/keys.txt', `intro\n${pgpKeyHeader}\nlQOYBF\n`, []);
  expect(findings).toContainEqual(
    expect.objectContaining({ path: 'docs/keys.txt', line: 2, rule: 'private_key' }),
  );
});

// --- secret_file (item 5) ---------------------------------------------------

test('flags secret files', () => {
  for (const path of ['.dev.vars', 'apps/relay/.env']) {
    const findings = scanText(path, 'NAME=value\n', []);
    expect(findings).toContainEqual(expect.objectContaining({ path, rule: 'secret_file' }));
  }
});

const secretFileNames: readonly string[] = [
  '.dev.vars.production',
  'apps/relay/.dev.vars.staging',
  'certs/server.pem',
  'certs/client.p12',
  'certs/client.pfx',
  'certs/server.key',
  '.ssh/id_rsa',
  '.ssh/id_rsa.pub',
  'id_ed25519',
  'keys/id_ed25519.pub',
  '.npmrc',
  'apps/web/.npmrc',
  'service-account.json',
  'deploy/service-account-prod.json',
];

for (const path of secretFileNames) {
  test(`secret_file by name, whatever the content: ${path}`, () => {
    for (const text of ['', 'harmless\n', '\u0000\u0001binary']) {
      expect(scanText(path, text, [])).toContainEqual(
        expect.objectContaining({ path, rule: 'secret_file' }),
      );
    }
  });
}

test('*.example is exempt by name but its content is scanned', () => {
  for (const path of ['.dev.vars.example', 'apps/relay/.env.example', '.dev.vars.production.example']) {
    expect(rulesOf(path, 'NAME=value\n')).toEqual([]);
    const rules = rulesOf(path, `NAME=${anthropicKey}\n`);
    expect(rules).not.toContain('secret_file');
    expect(rules).toContain('api_key');
  }
});

test('ordinary names are not secret files', () => {
  for (const path of ['docs/keys.md', 'src/keyboard.ts', 'docs/service-accounts.md', 'src/pem.ts']) {
    expect(rulesOf(path, 'plain text\n')).not.toContain('secret_file');
  }
});

// --- binary_document (item 6) -----------------------------------------------

const binaryDocuments: readonly string[] = [
  'docs/brief.docx',
  'docs/brief.doc',
  'docs/template.dotx',
  'docs/order.pdf',
  'docs/cases.xlsx',
  'docs/bundle.zip',
];

for (const path of binaryDocuments) {
  test(`binary_document by name: ${path}`, () => {
    for (const text of ['', 'PK\u0003\u0004\u0000\u0000']) {
      expect(scanText(path, text, [])).toContainEqual(
        expect.objectContaining({ path, rule: 'binary_document' }),
      );
    }
  });
}

test('binary_document cleared only by an allow-list entry with a source', () => {
  const path = 'docs/order.pdf';
  const recorded: AllowEntry = { path, rule: 'binary_document', source: 'blank court form' };
  expect(rulesOf(path, '', [recorded])).not.toContain('binary_document');
  expect(rulesOf(path, '', [{ ...recorded, source: '' }])).toContain('binary_document');
  expect(rulesOf(path, '', [{ ...recorded, path: 'docs/other.pdf' }])).toContain('binary_document');
  expect(rulesOf(path, '', [{ ...recorded, rule: 'citation', match: 'x' }])).toContain(
    'binary_document',
  );
});

test('text documents are not binary documents', () => {
  for (const path of ['docs/brief.md', 'docs/pdf-notes.txt', 'src/zip.ts']) {
    expect(rulesOf(path, 'plain text\n')).not.toContain('binary_document');
  }
});

// --- phone (item 1) ---------------------------------------------------------

test('flags phone', () => {
  const findings = scanText('docs/notes.md', `Call ${phone} today`, []);
  expect(findings.map((f) => f.rule)).toContain('phone');
});

const phoneFlagged: ReadonlyArray<{ name: string; text: string }> = [
  { name: 'bare mobile', text: `Call ${mobile} today` },
  { name: 'mobile with 0', text: `Call 0${mobile} today` },
  { name: 'mobile with 91', text: `Call 91${mobile} today` },
  { name: 'mobile with +91', text: `Call +91${mobile} today` },
  { name: 'mobile with +91 and space', text: `Call +91 ${mobile} today` },
  { name: 'mobile split by space', text: `Call ${mobileHead} ${mobileTail} today` },
  { name: 'mobile split by hyphen', text: `Call ${mobileHead}-${mobileTail} today` },
  { name: 'mobile starting 6', text: `Call 6${mobile.slice(1)} today` },
  { name: 'mobile at line start', text: `${mobile}` },
  { name: 'landline 3-digit STD, hyphen', text: `Office 0522-${'2345678'}` },
  { name: 'landline 2-digit STD, space', text: `Office 011 ${'23456789'}` },
  { name: 'landline 4-digit STD, 6 digits', text: `Office 05248-${'234567'}` },
];

for (const { name, text } of phoneFlagged) {
  test(`phone flagged: ${name}`, () => {
    expect(rulesOf('docs/notes.md', text)).toContain('phone');
  });
}

const phoneNotFlagged: ReadonlyArray<{ name: string; text: string }> = [
  { name: 'longer digit string', text: `id 5${mobile}5 end` },
  { name: 'timestamp', text: `at 17${mobile}1 ms` },
  { name: 'ten digits starting 1 to 5', text: `ref ${'12345'}${'67890'} end` },
  { name: 'decimal fraction', text: `ratio 0.${mobile} end` },
  { name: 'decimal integer part', text: `value ${mobile}.25 end` },
  { name: 'hex string', text: `hash deadbeef${mobile}cafe end` },
  { name: 'hex literal', text: `mask 0x${mobile}ff end` },
  { name: 'identifier suffix', text: `const user_${mobile} = 1;` },
  { name: 'identifier prefix', text: `const v${mobile}x = 1;` },
  { name: 'landline local part too long', text: `ref 0522-${'2345678901'}5 end` },
];

for (const { name, text } of phoneNotFlagged) {
  test(`phone not flagged: ${name}`, () => {
    expect(rulesOf('docs/notes.md', text)).not.toContain('phone');
  });
}

// --- citation (item 2) ------------------------------------------------------

test('flags citation shape', () => {
  const findings = scanText('docs/notes.md', `See ${citation}.`, []);
  expect(findings.map((f) => f.rule)).toContain('citation');
});

const citationFlagged: readonly string[] = [
  `AIR ${Y} SC ${N}`,
  `AIR ${Y} All ${N}`,
  `${Y} SCC OnLine SC ${N}`,
  `${Y} SCC OnLine All ${N}`,
  `${Y}:AHC:${N}`,
  `${Y}:AHC-LKO:${N}`,
  `${Y} (${N}) ADJ ${N}`,
  `${Y} (${N}) AWC ${N}`,
  `${Y} (${N}) UPLBEC ${N}`,
  `${Y} (${N}) LCD ${N}`,
  `[${Y}] ${N} SCR ${N}`,
  `(${Y}) ${N} All LJ ${N}`,
  `${Y} Cri LJ ${N}`,
  `${Y} CrLJ ${N}`,
  `MANU/SC/${N}/${Y}`,
  `MANU/UP/${N}/${Y}`,
];

for (const text of citationFlagged) {
  test(`citation flagged: ${text}`, () => {
    const findings = scanText('docs/notes.md', `intro\nRelied on ${text}, para 9.\n`, []);
    expect(findings).toContainEqual(
      expect.objectContaining({ path: 'docs/notes.md', line: 2, rule: 'citation' }),
    );
  });
}

// --- allow-list (item 7) ----------------------------------------------------

test('allow-list suppresses only the matched text', () => {
  const allow: AllowEntry[] = [
    { path: 'docs/notes.md', rule: 'citation', source: 'recorded', match: citation },
  ];
  expect(scanText('docs/notes.md', `See ${citation}.`, allow)).toEqual([]);
  expect(scanText('docs/notes.md', `See ${citation}.\nAlso ${otherCitation}.\n`, allow)).toEqual([
    { path: 'docs/notes.md', line: 2, rule: 'citation' },
  ]);
});

test('allow-list entry without match does not suppress', () => {
  const allow: AllowEntry[] = [{ path: 'docs/notes.md', rule: 'citation', source: 'recorded' }];
  expect(rulesOf('docs/notes.md', `See ${citation}.`, allow)).toContain('citation');
});

const matchCases: ReadonlyArray<{ rule: string; allowed: string; other: string }> = [
  { rule: 'email', allowed: clerkEmail, other: otherEmail },
  { rule: 'phone', allowed: mobile, other: `7${mobile.slice(1)}` },
  { rule: 'citation', allowed: citation, other: otherCitation },
];

for (const { rule, allowed, other } of matchCases) {
  test(`allow-list match for ${rule} spares other text, even on the same line`, () => {
    const path = 'docs/contact.md';
    const allow: AllowEntry[] = [{ path, rule, source: 'recorded', match: allowed }];
    expect(rulesOf(path, `See ${allowed} here`, allow)).not.toContain(rule);
    expect(scanText(path, `See ${allowed} and ${other} here`, allow)).toContainEqual({
      path,
      line: 1,
      rule,
    });
    expect(rulesOf(path, `See ${allowed} here`, [{ ...allow[0]!, source: '' }])).toContain(rule);
    expect(rulesOf('docs/other.md', `See ${allowed} here`, allow)).toContain(rule);
  });
}

test('scanText ignores allow-list entries for secret rules', () => {
  const cases: ReadonlyArray<{ path: string; rule: string; text: string; match: string }> = [
    { path: '.npmrc', rule: 'secret_file', text: 'registry=x\n', match: 'registry=x' },
    { path: 'docs/keys.txt', rule: 'private_key', text: `${privateKeyHeader}\n`, match: privateKeyHeader },
    { path: 'src/config.ts', rule: 'api_key', text: `k = '${anthropicKey}'`, match: anthropicKey },
  ];
  for (const { path, rule, text, match } of cases) {
    const allow: AllowEntry[] = [{ path, rule, source: 'recorded', match }];
    expect(rulesOf(path, text, allow)).toContain(rule);
  }
});

test('loadAllowList reads entries and refuses bad ones', () => {
  const dir = mkdtempSync(join(tmpdir(), 'arzi-allow-'));
  const file = join(dir, 'privacy-allow.json');
  const write = (value: unknown): void => writeFileSync(file, JSON.stringify(value));
  try {
    expect(loadAllowList(join(dir, 'missing.json'))).toEqual([]);

    const good: AllowEntry[] = [
      { path: 'docs/notes.md', rule: 'citation', source: 'recorded', match: citation },
      { path: 'docs/contact.md', rule: 'email', source: 'recorded', match: clerkEmail },
      { path: 'docs/contact.md', rule: 'phone', source: 'recorded', match: mobile },
      { path: 'docs/order.pdf', rule: 'binary_document', source: 'blank court form' },
    ];
    write(good);
    const loaded = loadAllowList(file);
    expect(loaded).toEqual(good);
    expect(scanText('docs/notes.md', `See ${citation}.`, loaded)).toEqual([]);
    expect(scanText('docs/order.pdf', '', loaded)).toEqual([]);

    for (const rule of ['secret_file', 'private_key', 'api_key']) {
      write([{ path: 'docs/x.md', rule, source: 'recorded', match: 'x' }]);
      expect(() => loadAllowList(file)).toThrow(rule);
    }

    for (const rule of ['email', 'phone', 'citation']) {
      write([{ path: 'docs/x.md', rule, source: 'recorded' }]);
      expect(() => loadAllowList(file)).toThrow();
    }

    write([{ path: 'docs/notes.md', rule: 'citation', match: citation }]);
    expect(() => loadAllowList(file)).toThrow();

    writeFileSync(file, '[{ not json');
    expect(() => loadAllowList(file)).toThrow();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

// --- lockfile (item 8) ------------------------------------------------------

// Base64 integrity value holding key shapes between '/' separators: it is
// clean only while the root lockfile's integrity values are exempt.
const integrity = 'sha512-' + '/' + googleKey + '/' + awsKey + '/' + 'Q'.repeat(24) + '==';

function lockfileText(extra: Record<string, string> = {}, indent = 2): string {
  return JSON.stringify(
    {
      name: 'arzi',
      lockfileVersion: 3,
      packages: {
        'node_modules/example': {
          version: '1.0.0',
          resolved: 'https://registry.npmjs.org/example/-/example-1.0.0.tgz',
          integrity,
          ...extra,
        },
      },
    },
    null,
    indent,
  );
}

test('skips integrity values in the root lockfile', () => {
  expect(integrity).toHaveLength(7 + 88);
  expect(rulesOf('docs/hash.txt', integrity)).toContain('api_key');
  expect(scanText('package-lock.json', lockfileText(), [])).toEqual([]);
  expect(scanText('package-lock.json', lockfileText({}, 0), [])).toEqual([]);
});

const lockfileRules: ReadonlyArray<{ rule: string; value: string }> = [
  { rule: 'api_key', value: anthropicKey },
  { rule: 'private_key', value: privateKeyHeader },
  { rule: 'email', value: otherEmail },
  { rule: 'phone', value: phone },
  { rule: 'citation', value: citation },
];

for (const { rule, value } of lockfileRules) {
  test(`root lockfile still flags ${rule} outside integrity values`, () => {
    expect(rulesOf('package-lock.json', lockfileText({ note: value }))).toContain(rule);
    expect(rulesOf('package-lock.json', lockfileText({ note: value }, 0))).toContain(rule);
  });
}

test('lockfiles outside the root are scanned in full', () => {
  for (const path of ['apps/web/package-lock.json', 'npm-shrinkwrap.json', 'yarn.lock']) {
    expect(rulesOf(path, lockfileText())).toContain('api_key');
  }
});

// --- CLI --------------------------------------------------------------------

test('CLI exit codes', () => {
  const dir = initRepo();
  try {
    writeRepoFile(dir, 'README.md', '# Clean repo\n');
    runGit(dir, ['add', 'README.md']);

    const clean = runCli(dir);
    expect(clean.status).toBe(0);
    expect(clean.stdout).toContain('privacy: 0 findings');

    writeRepoFile(dir, 'notes.txt', `first line\nCall ${phone}\n`);
    runGit(dir, ['add', 'notes.txt']);

    const dirty = runCli(dir);
    expect(dirty.status).toBe(1);
    expect(dirty.stdout).toContain('notes.txt:2 phone');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}, 30_000);

test('CLI reports forbidden and binary names before reading content', () => {
  const dir = initRepo();
  try {
    writeRepoFile(dir, 'README.md', '# Repo\n');
    writeRepoFile(dir, 'certs/client.p12', Buffer.from([0x30, 0x82, 0x00, 0x00, 0x01]));
    writeRepoFile(dir, 'docs/order.pdf', Buffer.from('%PDF-1.7\n\u0000\u0001\n', 'latin1'));
    runGit(dir, ['add', '-A']);

    const first = runCli(dir);
    expect(first.status).toBe(1);
    expect(first.stdout).toMatch(/^certs\/client\.p12:\d+ secret_file$/m);
    expect(first.stdout).toMatch(/^docs\/order\.pdf:\d+ binary_document$/m);

    const allow: AllowEntry[] = [
      { path: 'docs/order.pdf', rule: 'binary_document', source: 'blank court form' },
    ];
    writeRepoFile(dir, 'scripts/privacy-allow.json', JSON.stringify(allow));
    runGit(dir, ['add', '-A']);

    const second = runCli(dir);
    expect(second.status).toBe(1);
    expect(second.stdout).toMatch(/^certs\/client\.p12:\d+ secret_file$/m);
    expect(second.stdout).not.toContain('binary_document');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}, 30_000);

// --- --history (item 10) ----------------------------------------------------

test('CLI --history finds secrets committed and later removed', () => {
  const dir = initRepo();
  try {
    writeRepoFile(dir, 'README.md', '# Repo\n');
    writeRepoFile(dir, 'notes.txt', 'first line\nsecond line\n');
    const base = commitAll(dir, 'base');

    writeRepoFile(dir, 'notes.txt', `first line\nkey ${anthropicKey}\nsecond line\n`);
    const keyCommit = commitAll(dir, 'add key');
    writeRepoFile(dir, 'notes.txt', 'first line\nsecond line\n');
    commitAll(dir, 'remove key');

    writeRepoFile(dir, 'certs/server.key', 'harmless\n');
    const nameCommit = commitAll(dir, 'add key file');
    runGit(dir, ['rm', '-q', 'certs/server.key']);
    runGit(dir, ['commit', '-q', '-m', 'remove key file']);

    const keyShort = runGit(dir, ['rev-parse', '--short', keyCommit]);
    const nameShort = runGit(dir, ['rev-parse', '--short', nameCommit]);

    const plain = runCli(dir);
    expect(plain.status).toBe(0);
    expect(plain.stdout).toContain('privacy: 0 findings');
    expect(plain.stdout).not.toContain('(commit ');

    const history = runCli(dir, ['--history', base]);
    expect(history.status).toBe(1);
    expect(history.stdout).toContain(`notes.txt:2 api_key (commit ${keyShort})`);
    expect(history.stdout).toMatch(
      new RegExp(`^certs/server\\.key:\\d+ secret_file \\(commit ${escapeRegExp(nameShort)}\\)$`, 'm'),
    );
    expect(history.stdout).not.toContain('privacy: 0 findings');

    const empty = runCli(dir, ['--history', 'HEAD']);
    expect(empty.status).toBe(0);
    expect(empty.stdout).toContain('privacy: 0 findings');

    const unknown = runCli(dir, ['--history', 'no-such-base']);
    expect(unknown.status).toBe(1);
    expect(unknown.stdout).not.toContain('privacy: 0 findings');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}, 60_000);
