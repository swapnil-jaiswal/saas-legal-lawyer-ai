import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { performance } from 'node:perf_hooks';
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
  sha256?: string;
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
// assembled at runtime, so this file passes the privacy check itself. The
// secret-name words are split too, so no line here reads as an assignment.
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
const passwordValue = 'Tr0ub4dor' + '&3x!';
const kw = { k: 'K' + 'EY', t: 'TO' + 'KEN', s: 'SEC' + 'RET', p: 'PASS' + 'WORD' } as const;
const kwCamel = { k: 'K' + 'ey', t: 'To' + 'ken' } as const;
const kwLower = { k: kw.k.toLowerCase(), t: kw.t.toLowerCase(), p: kw.p.toLowerCase() } as const;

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

function shortOf(dir: string, sha: string): string {
  return runGit(dir, ['rev-parse', '--short', sha]);
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function sha256Hex(content: string | Buffer): string {
  return createHash('sha256').update(content).digest('hex');
}

/** UTF-16 little endian with its byte order mark. */
function utf16le(text: string): Buffer {
  return Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(text, 'utf16le')]);
}

/** UTF-16 big endian with its byte order mark. */
function utf16be(text: string): Buffer {
  return Buffer.concat([Buffer.from([0xfe, 0xff]), Buffer.from(text, 'utf16le').swap16()]);
}

// --- speed (new item 1) ------------------------------------------------------

const longLines: ReadonlyArray<{ name: string; text: string }> = [
  { name: 'letters', text: 'a'.repeat(200_000) },
  { name: 'digits', text: '7'.repeat(200_000) },
  { name: '"a-"', text: 'a-'.repeat(100_000) },
  { name: 'base64', text: 'Qm9v' + 'ay+/'.repeat(49_999) },
];

for (const { name, text } of longLines) {
  test(`scans a 200,000 character line of ${name} in linear time`, () => {
    expect(text).toHaveLength(200_000);
    const start = performance.now();
    scanText('docs/long.txt', text, []);
    expect(performance.now() - start).toBeLessThan(2_000);
  }, 30_000);
}

test('indexes line starts once: many findings in one file stay fast', () => {
  const count = 20_000;
  const text = Array.from({ length: count }, () => `Write to ${otherEmail}`).join('\n');
  const start = performance.now();
  const findings = scanText('docs/contact.md', text, []);
  expect(performance.now() - start).toBeLessThan(2_000);
  expect(findings.filter((f) => f.rule === 'email')).toHaveLength(count);
  expect(findings).toContainEqual({ path: 'docs/contact.md', line: count, rule: 'email' });
}, 30_000);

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

// --- api_key (item 3, new item 3) -------------------------------------------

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

const bearer = 'Bear' + 'er ';

const apiKeyFlagged: ReadonlyArray<{ name: string; path: string; text: string }> = [
  { name: 'JSON Web Token', path: 'src/auth.ts', text: `const header = '${bearer}${jwt}';` },
  { name: 'npm token', path: 'docs/setup.md', text: 'npm' + '_' + 'A1b2'.repeat(9) },
  { name: 'Google OAuth token', path: 'docs/setup.md', text: 'ya29' + '.' + 'a0Af' + 'Zx9'.repeat(14) },
  {
    name: 'Authorization Token header with hex',
    path: 'docs/setup.md',
    text: 'Authorization: ' + 'To' + 'ken ' + 'a1b2c3d4e5'.repeat(4),
  },
  { name: 'Bearer, 32 characters', path: 'src/auth.ts', text: `const h = '${bearer}${'Zx9Q'.repeat(8)}';` },
  { name: 'Bearer, 33 characters', path: 'docs/setup.md', text: `curl -H '${bearer}${'Zx9'.repeat(11)}'` },
  { name: 'Google refresh token', path: 'docs/setup.md', text: 'refresh ' + '1//' + '0' + 'gAb1_-x9'.repeat(3) },
];

for (const { name, path, text } of apiKeyFlagged) {
  test(`api_key flagged: ${name}`, () => {
    expect(rulesOf(path, text)).toContain('api_key');
  });
}

const apiKeyNotFlagged: ReadonlyArray<{ name: string; path: string; text: string }> = [
  { name: 'Bearer, 31 characters', path: 'docs/setup.md', text: `send ${bearer}${'Zx9'.repeat(10)}Q here` },
  { name: 'Bearer placeholder', path: 'docs/setup.md', text: `send ${bearer}<value> here` },
  { name: 'short refresh-like text', path: 'docs/setup.md', text: 'path ' + '1//' + '0' + 'abc' },
];

for (const { name, path, text } of apiKeyNotFlagged) {
  test(`api_key not flagged: ${name}`, () => {
    expect(rulesOf(path, text)).not.toContain('api_key');
  });
}

// --- secret_assignment (new item 2) -----------------------------------------

const assignmentFlagged: ReadonlyArray<{ name: string; path: string; text: string }> = [
  { name: 'env-style KEY', path: 'deploy/settings.txt', text: `API_${kw.k}=${literalValue}` },
  { name: 'quoted value, name-token', path: 'deploy/settings.yaml', text: `auth-${kwLower.t}: '${literalValue}'` },
  { name: 'quoted SECRET', path: 'src/config.ts', text: `const CLIENT_${kw.s} = '${literalValue}';` },
  { name: 'lower-case password', path: 'src/config.ts', text: `db_${kwLower.p} = "${literalValue}"` },
  { name: 'camel-case key in object', path: 'src/config.ts', text: `const c = { api${kwCamel.k}: '${literalValue}' };` },
  { name: 'camel-case token in JSON', path: 'config/app.json', text: `{ "github${kwCamel.t}": "${literalValue}" }` },
  { name: 'env-style PASSWORD with punctuation', path: 'deploy/settings.txt', text: `DB_${kw.p}=${passwordValue}` },
  { name: 'quoted PASSWORD of 8 characters', path: 'src/config.ts', text: `const ${kwLower.p} = '${'Tr0ub4!x'}';` },
  { name: 'KEY before a _PROD suffix', path: 'deploy/settings.txt', text: `API_${kw.k}_PROD=${literalValue}` },
  { name: 'SECRET before a suffix, quoted', path: 'src/config.ts', text: `const SESSION_${kw.s}_STAGING = '${passwordValue}';` },
  { name: 'KEY of exactly 20', path: 'deploy/settings.txt', text: `API_${kw.k}=${literalValue.slice(0, 20)}` },
  { name: 'KEY with two dashes', path: 'deploy/settings.txt', text: `API_${kw.k}=${'Xk29-vB7vB7-vB7vB7vB7'}` },
];

for (const { name, path, text } of assignmentFlagged) {
  test(`secret_assignment flagged: ${name}`, () => {
    const rules = rulesOf(path, text);
    expect(rules).toContain('secret_assignment');
    expect(rules).not.toContain('api_key');
  });
}

const assignmentNotFlagged: ReadonlyArray<{ name: string; path: string; text: string }> = [
  // The three examples the brief names as must pass.
  { name: 'must pass: storage key name', path: 'apps/web/src/store.ts', text: "STORAGE_KEY = 'arzi-drafts-store-v1'" },
  { name: 'must pass: idempotency key', path: 'apps/web/src/sync.ts', text: "idempotencyKey: 'matter-local-0001'" },
  { name: 'must pass: replace-with placeholder', path: '.dev.vars.example', text: 'ANTHROPIC_API_KEY=replace-with-your-key' },
  // Placeholders by shape.
  { name: 'placeholder- value', path: 'deploy/settings.txt', text: `API_${kw.k}=placeholder-` + '0'.repeat(12) },
  { name: 'example- value', path: 'deploy/settings.txt', text: `AUTH_${kw.t}=example-` + 'value-'.repeat(3) },
  { name: 'test- value', path: 'deploy/settings.txt', text: `CLIENT_${kw.s}=test-` + 'value-'.repeat(3) },
  { name: 'fake- value', path: 'deploy/settings.txt', text: `DB_${kw.p}=fake-` + 'pw-value-123' },
  { name: 'your- value', path: 'deploy/settings.txt', text: `DB_${kw.p}=your-` + 'db-pass-here' },
  { name: 'replace- value', path: 'deploy/settings.txt', text: `CLIENT_${kw.s}=replace-` + 'me-before-deploy' },
  { name: 'changeme', path: 'deploy/settings.txt', text: `DB_${kw.p}=` + 'change' + 'me' },
  { name: 'xxx run', path: 'deploy/settings.txt', text: `DB_${kw.p}=` + 'x'.repeat(16) },
  { name: 'angle-bracket placeholder', path: 'src/config.ts', text: `const db_${kwLower.p} = '<` + 'db-pass>' + "';" },
  // Too short or the wrong shape for the name.
  { name: 'short literal', path: 'deploy/settings.txt', text: `DB_${kw.p}=` + 'abc123' },
  { name: 'PASSWORD of 7 characters', path: 'deploy/settings.txt', text: `DB_${kw.p}=` + 'Tr0u' + 'b4!' },
  { name: 'KEY of 19 characters', path: 'deploy/settings.txt', text: `API_${kw.k}=${literalValue.slice(0, 19)}` },
  { name: 'KEY of letters only', path: 'deploy/settings.txt', text: `API_${kw.k}=` + 'abcdefghij'.repeat(3) },
  { name: 'KEY of digits only', path: 'deploy/settings.txt', text: `API_${kw.k}=` + '1234567890'.repeat(3) },
  { name: 'KEY with three dashes', path: 'src/config.ts', text: `const API_${kw.k} = '` + 'Xk29-vB7v-B7vB-7vB7vB7' + "';" },
  { name: 'TOKEN with three underscores', path: 'src/config.ts', text: `const API_${kw.t} = '` + 'Xk29_vB7v_B7vB_7vB7vB7' + "';" },
  { name: 'unquoted value after a lower-case name', path: 'deploy/settings.yaml', text: `auth-${kwLower.t}: ${literalValue}` },
  { name: 'KEY not a word in the name', path: 'deploy/settings.txt', text: `${kw.k}BOARD_LAYOUT=${literalValue}` },
  // A bare identifier, a call or a type on the right.
  { name: 'type annotation', path: 'src/types.ts', text: `interface C { api${kwCamel.k}: string }` },
  { name: 'long type name', path: 'src/types.ts', text: `let refresh${kwCamel.t}: Refresh${kwCamel.t}Payload;` },
  { name: 'function call', path: 'src/auth.ts', text: `const ${kwLower.t} = getAccess${kwCamel.t}FromSource();` },
  { name: 'bare identifier', path: 'src/auth.ts', text: `const session${kwCamel.k} = storedSession${kwCamel.k}Value;` },
];

for (const { name, path, text } of assignmentNotFlagged) {
  test(`secret_assignment not flagged: ${name}`, () => {
    const rules = rulesOf(path, text);
    expect(rules).not.toContain('secret_assignment');
    expect(rules).not.toContain('api_key');
  });
}

test('a recognisable key shape in an assignment stays api_key', () => {
  const path = 'deploy/settings.txt';
  const text = `ANTHROPIC_API_${kw.k}=${anthropicKey}`;
  expect(rulesOf(path, text)).toContain('api_key');
  const allow: AllowEntry[] = [
    { path, rule: 'secret_assignment', source: 'recorded', match: anthropicKey },
    { path, rule: 'secret_assignment', source: 'recorded', match: text },
  ];
  expect(rulesOf(path, text, allow)).toContain('api_key');
});

test('secret_assignment is cleared only by an exact allow-list match', () => {
  const path = 'deploy/settings.txt';
  const text = `DB_${kw.p}=${passwordValue}`;
  const entry: AllowEntry = { path, rule: 'secret_assignment', source: 'recorded', match: passwordValue };
  expect(rulesOf(path, text, [entry])).not.toContain('secret_assignment');
  expect(rulesOf(path, text, [{ ...entry, match: passwordValue + 'x' }])).toContain('secret_assignment');
  expect(rulesOf(path, text, [{ ...entry, match: passwordValue.slice(1) }])).toContain(
    'secret_assignment',
  );
  expect(rulesOf(path, text, [{ ...entry, source: '' }])).toContain('secret_assignment');
  expect(rulesOf('deploy/other.txt', text, [entry])).toContain('secret_assignment');
  const { match: _match, ...withoutMatch } = entry;
  expect(rulesOf(path, text, [withoutMatch])).toContain('secret_assignment');
});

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

// --- secret_file (item 5, new item 6) ---------------------------------------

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
  'id_ed25519',
  '.npmrc',
  'apps/web/.npmrc',
  'service-account.json',
  'deploy/service-account-prod.json',
  'client_secret.json',
  'deploy/client_secret_999-abc.apps.googleusercontent.com.json',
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

test('*.pub is never a secret file', () => {
  for (const path of ['.ssh/id_rsa.pub', 'keys/id_ed25519.pub', 'certs/server.key.pub', 'certs/server.pem.pub']) {
    expect(rulesOf(path, 'ssh-ed25519 AAAAC3Nza arzi\n')).not.toContain('secret_file');
  }
});

test('*.example is exempt by name but its content is scanned', () => {
  for (const path of ['.dev.vars.example', 'apps/relay/.env.example', '.dev.vars.production.example']) {
    expect(rulesOf(path, 'NAME=value\n')).toEqual([]);
    const rules = rulesOf(path, `NAME=${anthropicKey}\n`);
    expect(rules).not.toContain('secret_file');
    expect(rules).toContain('api_key');
  }
});

test('ordinary names are not secret files', () => {
  for (const path of [
    'docs/keys.md',
    'src/keyboard.ts',
    'docs/service-accounts.md',
    'src/pem.ts',
    'docs/client-secrets.md',
  ]) {
    expect(rulesOf(path, 'plain text\n')).not.toContain('secret_file');
  }
});

// --- binary_document (item 6, new items 7 and 8) ----------------------------

const binaryDocuments: readonly string[] = [
  'docs/brief.docx',
  'docs/brief.doc',
  'docs/template.dotx',
  'docs/order.pdf',
  'docs/cases.xlsx',
  'docs/bundle.zip',
  'docs/scan.png',
  'docs/photo.jpg',
  'docs/photo.jpeg',
  'docs/photo.heic',
  'docs/scan.tif',
  'docs/scan.tiff',
  'docs/hero.webp',
  'docs/SCAN.JPG',
  'apps/web/src/logo.png',
  'apps/web/publicity/flyer.png',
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

test('images under apps/web/public/ are not binary documents', () => {
  for (const path of [
    'apps/web/public/icon.png',
    'apps/web/public/img/hero.webp',
    'apps/web/public/photo.jpg',
  ]) {
    expect(rulesOf(path, '')).not.toContain('binary_document');
  }
});

test('binary_document is not cleared by an entry without sha256', () => {
  const path = 'docs/order.pdf';
  const recorded: AllowEntry = { path, rule: 'binary_document', source: 'blank court form' };
  expect(rulesOf(path, '', [recorded])).toContain('binary_document');
  expect(rulesOf(path, '', [{ ...recorded, source: '' }])).toContain('binary_document');
  expect(rulesOf(path, '', [{ ...recorded, path: 'docs/other.pdf' }])).toContain('binary_document');
  expect(rulesOf(path, '', [{ ...recorded, rule: 'citation', match: 'x' }])).toContain(
    'binary_document',
  );
});

test('text documents are not binary documents', () => {
  for (const path of ['docs/brief.md', 'docs/pdf-notes.txt', 'src/zip.ts', 'src/png.ts']) {
    expect(rulesOf(path, 'plain text\n')).not.toContain('binary_document');
  }
});

// --- phone (item 1, new item 4) ---------------------------------------------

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
  { name: 'landline STD in brackets', text: 'Office (' + '0522) ' + '234' + '5678' + ' today' },
  { name: 'mobile grouped 3-3-4', text: 'Call ' + '987 ' + '654 ' + '3210' + ' today' },
  { name: 'mobile grouped +91-2-4-4', text: 'Call +91-' + '98-' + '7654-' + '3210' + ' today' },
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
  { name: '3-3-4 grouping starting 1', text: 'ref ' + '123 ' + '456 ' + '7890' + ' end' },
];

for (const { name, text } of phoneNotFlagged) {
  test(`phone not flagged: ${name}`, () => {
    expect(rulesOf('docs/notes.md', text)).not.toContain('phone');
  });
}

// --- citation (item 2, new item 5) ------------------------------------------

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
  `${Y} (${N}) ALJ ${N}`,
  `(${Y}) ${N} SCC (Cri) ${N}`,
  `${Y} LiveLaw (SC) ${N}`,
  `${Y} LiveLaw (AB) ${N}`,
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
      { path: 'deploy/settings.txt', rule: 'secret_assignment', source: 'recorded', match: passwordValue },
      {
        path: 'docs/order.pdf',
        rule: 'binary_document',
        source: 'blank court form',
        sha256: sha256Hex('blank form'),
      },
    ];
    write(good);
    const loaded = loadAllowList(file);
    expect(loaded).toEqual(good);
    expect(scanText('docs/notes.md', `See ${citation}.`, loaded)).toEqual([]);
    expect(scanText('deploy/settings.txt', `DB_${kw.p}=${passwordValue}`, loaded)).toEqual([]);

    for (const rule of ['secret_file', 'private_key', 'api_key']) {
      write([{ path: 'docs/x.md', rule, source: 'recorded', match: 'x' }]);
      expect(() => loadAllowList(file)).toThrow(rule);
    }

    for (const rule of ['email', 'phone', 'citation', 'secret_assignment']) {
      write([{ path: 'docs/x.md', rule, source: 'recorded' }]);
      expect(() => loadAllowList(file)).toThrow();
    }

    write([{ path: 'docs/order.pdf', rule: 'binary_document', source: 'blank court form' }]);
    expect(() => loadAllowList(file)).toThrow();

    write([{ path: 'docs/notes.md', rule: 'citation', match: citation }]);
    expect(() => loadAllowList(file)).toThrow();

    writeFileSync(file, '[{ not json');
    expect(() => loadAllowList(file)).toThrow();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

// --- lockfile (item 8, new item 9) ------------------------------------------

// Base64 integrity value holding key shapes between '/' separators: it is
// clean only while the root lockfile's well-formed digests are exempt.
const integrity = 'sha512-' + '/' + googleKey + '/' + awsKey + '/' + 'Q'.repeat(24) + '==';

// Well-formed digests of the other accepted lengths, each holding a key shape.
const wellFormedDigests: readonly string[] = [
  integrity,
  'sha384-' + awsKey + 'Q'.repeat(44),
  'sha256-' + awsKey + 'Q'.repeat(23) + '=',
  'sha1-' + awsKey + 'Q'.repeat(7) + '=',
];

const malformedDigests: ReadonlyArray<{ name: string; value: string }> = [
  { name: 'sha512 too short', value: 'sha512-' + awsKey + 'Q'.repeat(10) },
  { name: 'sha256 with a sha512 length', value: 'sha256-' + integrity.slice('sha512-'.length) },
  { name: 'unknown algorithm', value: 'md5-' + awsKey + 'Q'.repeat(2) + '==' },
  { name: 'no algorithm', value: anthropicKey },
  { name: 'digest then extra text', value: integrity + ' ' + anthropicKey },
];

function lockfileText(extra: Record<string, string> = {}, indent = 2, digest = integrity): string {
  return JSON.stringify(
    {
      name: 'arzi',
      lockfileVersion: 3,
      packages: {
        'node_modules/example': {
          version: '1.0.0',
          resolved: 'https://registry.npmjs.org/example/-/example-1.0.0.tgz',
          integrity: digest,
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

test('skips each well-formed sha512, sha384, sha256 and sha1 digest', () => {
  for (const digest of wellFormedDigests) {
    expect(rulesOf('docs/hash.txt', digest)).toContain('api_key');
    expect(scanText('package-lock.json', lockfileText({}, 2, digest), [])).toEqual([]);
    expect(scanText('package-lock.json', lockfileText({}, 0, digest), [])).toEqual([]);
  }
});

for (const { name, value } of malformedDigests) {
  test(`root lockfile scans an integrity value that is not a digest: ${name}`, () => {
    expect(rulesOf('package-lock.json', lockfileText({}, 2, value))).toContain('api_key');
    expect(rulesOf('package-lock.json', lockfileText({}, 0, value))).toContain('api_key');
  });
}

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

test('CLI reports forbidden and binary names; binary entries need the file sha256', () => {
  const dir = initRepo();
  try {
    const pdf = Buffer.from('%PDF-1.7\n\u0000\u0001\n', 'latin1');
    writeRepoFile(dir, 'README.md', '# Repo\n');
    writeRepoFile(dir, 'certs/client.p12', Buffer.from([0x30, 0x82, 0x00, 0x00, 0x01]));
    writeRepoFile(dir, 'docs/order.pdf', pdf);
    runGit(dir, ['add', '-A']);

    const first = runCli(dir);
    expect(first.status).toBe(1);
    expect(first.stdout).toMatch(/^certs\/client\.p12:\d+ secret_file$/m);
    expect(first.stdout).toMatch(/^docs\/order\.pdf:\d+ binary_document$/m);

    const allow: AllowEntry[] = [
      { path: 'docs/order.pdf', rule: 'binary_document', source: 'blank court form', sha256: sha256Hex(pdf) },
    ];
    writeRepoFile(dir, 'scripts/privacy-allow.json', JSON.stringify(allow));
    runGit(dir, ['add', '-A']);

    const second = runCli(dir);
    expect(second.status).toBe(1);
    expect(second.stdout).toMatch(/^certs\/client\.p12:\d+ secret_file$/m);
    expect(second.stdout).not.toContain('binary_document');

    // The entry stops working as soon as the file changes.
    writeRepoFile(dir, 'docs/order.pdf', Buffer.concat([pdf, Buffer.from('%%EOF\n')]));
    runGit(dir, ['add', '-A']);
    const changed = runCli(dir);
    expect(changed.status).toBe(1);
    expect(changed.stdout).toMatch(/^docs\/order\.pdf:\d+ binary_document$/m);

    // Without sha256 the entry clears nothing.
    runGit(dir, ['rm', '-q', '--cached', 'certs/client.p12']);
    writeRepoFile(dir, 'docs/order.pdf', pdf);
    const { sha256: _sha256, ...withoutHash } = allow[0]!;
    writeRepoFile(dir, 'scripts/privacy-allow.json', JSON.stringify([withoutHash]));
    runGit(dir, ['add', 'docs/order.pdf', 'scripts/privacy-allow.json']);
    const unhashed = runCli(dir);
    expect(unhashed.status).toBe(1);
    expect(unhashed.stdout).not.toContain('privacy: 0 findings');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}, 30_000);

test('CLI decodes UTF-16 text and reports unknown files with NUL bytes', () => {
  const dir = initRepo();
  try {
    const body = `first line\nCall ${phone}\n`;
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d]);
    writeRepoFile(dir, 'README.md', '# Repo\n');
    writeRepoFile(dir, 'docs/u16le.txt', utf16le(body));
    writeRepoFile(dir, 'docs/u16be.txt', utf16be(body));
    writeRepoFile(dir, 'data/blob.xyz', Buffer.from([0x41, 0x00, 0x42, 0x00, 0x43]));
    writeRepoFile(dir, 'apps/web/public/icon.png', png);
    writeRepoFile(dir, 'docs/scan.png', png);
    runGit(dir, ['add', '-A']);

    const result = runCli(dir);
    expect(result.status).toBe(1);
    expect(result.stdout).toContain('docs/u16le.txt:2 phone');
    expect(result.stdout).toContain('docs/u16be.txt:2 phone');
    expect(result.stdout).toMatch(/^data\/blob\.xyz:\d+ binary_document$/m);
    expect(result.stdout).toMatch(/^docs\/scan\.png:\d+ binary_document$/m);
    expect(result.stdout).not.toContain('apps/web/public/icon.png');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}, 30_000);

test('CLI: allow-list match texts are not findings, the rest of the file is scanned', () => {
  const dir = initRepo();
  try {
    const entry: AllowEntry = { path: 'docs/notes.md', rule: 'citation', source: 'recorded', match: citation };
    writeRepoFile(dir, 'README.md', '# Repo\n');
    writeRepoFile(dir, 'docs/notes.md', `See ${citation}.\n`);
    writeRepoFile(dir, 'scripts/privacy-allow.json', JSON.stringify([entry], null, 2) + '\n');
    runGit(dir, ['add', '-A']);

    const clean = runCli(dir);
    expect(clean.status).toBe(0);
    expect(clean.stdout).toContain('privacy: 0 findings');

    const noisy = JSON.stringify([{ ...entry, source: `letter from ${otherEmail}` }], null, 2) + '\n';
    writeRepoFile(dir, 'scripts/privacy-allow.json', noisy);
    runGit(dir, ['add', '-A']);

    const dirty = runCli(dir);
    expect(dirty.status).toBe(1);
    expect(dirty.stdout).toMatch(/^scripts\/privacy-allow\.json:\d+ email$/m);
    expect(dirty.stdout).not.toContain('citation');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}, 30_000);

// --- --history (item 10, new item 11) ---------------------------------------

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

    const keyShort = shortOf(dir, keyCommit);
    const nameShort = shortOf(dir, nameCommit);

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

test('CLI --history applies the allow-list as the tree scan does, binaries by blob hash', () => {
  const dir = initRepo();
  try {
    writeRepoFile(dir, 'README.md', '# Repo\n');
    const base = commitAll(dir, 'base');

    const pdf = Buffer.from('%PDF-1.7\n\u0000\u0001\n', 'latin1');
    const allow: AllowEntry[] = [
      { path: 'docs/notes.md', rule: 'citation', source: 'recorded', match: citation },
      { path: 'docs/order.pdf', rule: 'binary_document', source: 'blank court form', sha256: sha256Hex(pdf) },
    ];
    writeRepoFile(dir, 'docs/notes.md', `intro\nSee ${citation}.\n`);
    writeRepoFile(dir, 'docs/order.pdf', pdf);
    writeRepoFile(dir, 'scripts/privacy-allow.json', JSON.stringify(allow, null, 2) + '\n');
    const recorded = commitAll(dir, 'add recorded citation and form');

    const plainBefore = runCli(dir);
    expect(plainBefore.status).toBe(0);
    const clean = runCli(dir, ['--history', base]);
    expect(clean.status).toBe(0);
    expect(clean.stdout).toContain('privacy: 0 findings');

    writeRepoFile(dir, 'docs/order.pdf', Buffer.concat([pdf, Buffer.from('%%EOF\n')]));
    const changed = commitAll(dir, 'change form');
    writeRepoFile(dir, 'docs/order.pdf', pdf);
    commitAll(dir, 'restore form');

    const history = runCli(dir, ['--history', base]);
    expect(history.status).toBe(1);
    expect(history.stdout).not.toContain('citation');
    expect(history.stdout).toMatch(
      new RegExp(
        `^docs/order\\.pdf:\\d+ binary_document \\(commit ${escapeRegExp(shortOf(dir, changed))}\\)$`,
        'm',
      ),
    );
    expect(history.stdout).not.toContain(`(commit ${shortOf(dir, recorded)})`);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}, 60_000);

test('CLI --history reads names with -z: non-ASCII names, renames and UTF-16 blobs', () => {
  const dir = initRepo();
  try {
    const filler = Array.from({ length: 12 }, (_, i) => `filler line ${i + 1}`).join('\n') + '\n';
    const body = `first line\nCall ${phone}\n`;
    writeRepoFile(dir, 'README.md', '# Repo\n');
    writeRepoFile(dir, 'config.txt', 'harmless\n');
    writeRepoFile(dir, 'notes.txt', filler);
    writeRepoFile(dir, 'brief.txt', 'draft\n');
    const base = commitAll(dir, 'base');

    writeRepoFile(dir, 'docs/आदेश.txt', `Call ${phone}\n`);
    writeRepoFile(dir, 'docs/आदेश.pdf', Buffer.from('%PDF-1.7\n', 'latin1'));
    writeRepoFile(dir, 'docs/u16le.txt', utf16le(body));
    writeRepoFile(dir, 'docs/u16be.txt', utf16be(body));
    const added = commitAll(dir, 'add files');

    runGit(dir, ['mv', 'config.txt', '.env']);
    const renamedSecret = commitAll(dir, 'rename to secret file');

    runGit(dir, ['mv', 'notes.txt', 'moved.txt']);
    writeRepoFile(dir, 'moved.txt', filler + `Call ${phone}\n`);
    const renamedEdit = commitAll(dir, 'rename and edit');

    runGit(dir, ['mv', 'brief.txt', 'docs/brief.docx']);
    const renamedBinary = commitAll(dir, 'rename to document');

    runGit(dir, ['rm', '-q', '-r', 'docs', '.env', 'moved.txt']);
    runGit(dir, ['commit', '-q', '-m', 'remove all']);

    const plain = runCli(dir);
    expect(plain.status).toBe(0);
    expect(plain.stdout).toContain('privacy: 0 findings');

    const addedShort = escapeRegExp(shortOf(dir, added));
    const history = runCli(dir, ['--history', base]);
    expect(history.status).toBe(1);
    const out = history.stdout;
    expect(out).toContain(`docs/आदेश.txt:1 phone (commit ${shortOf(dir, added)})`);
    expect(out).toMatch(new RegExp(`^docs/आदेश\\.pdf:\\d+ binary_document \\(commit ${addedShort}\\)$`, 'm'));
    expect(out).toContain(`docs/u16le.txt:2 phone (commit ${shortOf(dir, added)})`);
    expect(out).toContain(`docs/u16be.txt:2 phone (commit ${shortOf(dir, added)})`);
    expect(out).toMatch(
      new RegExp(`^\\.env:\\d+ secret_file \\(commit ${escapeRegExp(shortOf(dir, renamedSecret))}\\)$`, 'm'),
    );
    expect(out).toContain(`moved.txt:13 phone (commit ${shortOf(dir, renamedEdit)})`);
    expect(out).toMatch(
      new RegExp(
        `^docs/brief\\.docx:\\d+ binary_document \\(commit ${escapeRegExp(shortOf(dir, renamedBinary))}\\)$`,
        'm',
      ),
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}, 60_000);

test('CLI --history compares a merge commit with its first parent', () => {
  const dir = initRepo();
  try {
    writeRepoFile(dir, 'README.md', '# Repo\n');
    const base = commitAll(dir, 'base');
    const mainBranch = runGit(dir, ['rev-parse', '--abbrev-ref', 'HEAD']);

    runGit(dir, ['checkout', '-q', '-b', 'side']);
    writeRepoFile(dir, 'side.txt', `first line\nCall ${phone}\n`);
    commitAll(dir, 'side work');

    runGit(dir, ['checkout', '-q', mainBranch]);
    writeRepoFile(dir, 'main.txt', 'main work\n');
    commitAll(dir, 'main work');
    runGit(dir, ['merge', '-q', '--no-ff', '-m', 'merge side', 'side']);
    const merge = runGit(dir, ['rev-parse', 'HEAD']);

    const history = runCli(dir, ['--history', base]);
    expect(history.status).toBe(1);
    expect(history.stdout).toContain(`side.txt:2 phone (commit ${shortOf(dir, merge)})`);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}, 60_000);

test('CLI --history never takes "++ " or "-- " content lines for headers', () => {
  const dir = initRepo();
  try {
    writeRepoFile(dir, 'README.md', '# Repo\n');
    writeRepoFile(dir, 'notes.txt', 'first\n-- old line\nsecond\n');
    const base = commitAll(dir, 'base');

    writeRepoFile(dir, 'notes.txt', `first\nsecond\nCall ${phone}\n`);
    writeRepoFile(dir, 'plus.txt', `intro\n++ ${otherEmail}\n`);
    writeRepoFile(dir, 'zeta.txt', `Write to ${clerkEmail}\n`);
    const commit = commitAll(dir, 'edit');
    const short = shortOf(dir, commit);

    const history = runCli(dir, ['--history', base]);
    expect(history.status).toBe(1);
    expect(history.stdout).toContain(`notes.txt:3 phone (commit ${short})`);
    expect(history.stdout).toContain(`plus.txt:2 email (commit ${short})`);
    expect(history.stdout).toContain(`zeta.txt:1 email (commit ${short})`);
    expect(history.stdout).not.toMatch(/^\+/m);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}, 60_000);

test('CLI --history all, or an all-zero base, includes the root commit', () => {
  const dir = initRepo();
  try {
    writeRepoFile(dir, 'notes.txt', `first line\nCall ${phone}\n`);
    const root = commitAll(dir, 'root');
    writeRepoFile(dir, 'notes.txt', 'first line\n');
    commitAll(dir, 'remove phone');

    const plain = runCli(dir);
    expect(plain.status).toBe(0);

    const expected = `notes.txt:2 phone (commit ${shortOf(dir, root)})`;
    for (const base of ['all', '0'.repeat(40)]) {
      const history = runCli(dir, ['--history', base]);
      expect(history.status).toBe(1);
      expect(history.stdout).toContain(expected);
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}, 60_000);
