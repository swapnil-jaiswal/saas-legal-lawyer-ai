import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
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
const repoRoot = join(dirname(scriptPath), '..');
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
const kwCamel = { k: 'K' + 'ey', t: 'To' + 'ken', p: 'Pass' + 'word' } as const;
const kwLower = { k: kw.k.toLowerCase(), t: kw.t.toLowerCase(), s: kw.s.toLowerCase(), p: kw.p.toLowerCase() } as const;
// The addresses commits may carry. Assembled: the tree scan allows none of them.
const noreplyGithub = 'noreply' + at + 'github.com';
const noreplyAnthropic = 'noreply' + at + 'anthropic.com';
const noreplyUser = '1000+arzi-test' + at + 'users.noreply.github.com';

function rulesOf(path: string, text: string, allow: readonly AllowEntry[] = []): string[] {
  return scanText(path, text, allow).map((f) => f.rule);
}

/** Git with a fixed noreply identity, whatever the caller's environment says. */
function gitEnv(extra: Record<string, string> = {}): NodeJS.ProcessEnv {
  return {
    ...process.env,
    GIT_AUTHOR_NAME: 'Arzi Test',
    GIT_AUTHOR_EMAIL: noreplyUser,
    GIT_COMMITTER_NAME: 'Arzi Test',
    GIT_COMMITTER_EMAIL: noreplyUser,
    ...extra,
  };
}

function runGit(cwd: string, args: readonly string[], extraEnv: Record<string, string> = {}): string {
  const result = spawnSync('git', args, { cwd, encoding: 'utf8', env: gitEnv(extraEnv) });
  if (result.status !== 0) {
    throw new Error(`git ${args.join(' ')} failed: ${result.stderr}`);
  }
  return result.stdout.trim();
}

function runCli(
  cwd: string,
  args: readonly string[] = [],
): { status: number | null; stdout: string; stderr: string } {
  const result = spawnSync(process.execPath, [scriptPath, ...args], {
    cwd,
    encoding: 'utf8',
    env: gitEnv(),
    maxBuffer: 64 * 1024 * 1024,
  });
  return { status: result.status, stdout: result.stdout, stderr: result.stderr };
}

function initRepo(): string {
  const dir = mkdtempSync(join(tmpdir(), 'arzi-privacy-'));
  runGit(dir, ['init', '-q']);
  runGit(dir, ['config', '--local', 'user.name', 'Arzi Test']);
  runGit(dir, ['config', '--local', 'user.email', noreplyUser]);
  runGit(dir, ['config', '--local', 'commit.gpgsign', 'false']);
  // No hooks from the caller's own git setup run in a throwaway repository.
  runGit(dir, ['config', '--local', 'core.hooksPath', join(dir, '.git', 'no-hooks')]);
  return dir;
}

function writeRepoFile(dir: string, path: string, content: string | Buffer): void {
  const full = join(dir, path);
  mkdirSync(dirname(full), { recursive: true });
  writeFileSync(full, content);
}

function commitAll(dir: string, message: string, extraEnv: Record<string, string> = {}): string {
  runGit(dir, ['add', '-A']);
  runGit(dir, ['commit', '-q', '-m', message], extraEnv);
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

/** The last non-empty line of the output. */
function lastLine(output: string): string {
  const lines = output.split('\n').filter((line) => line.trim().length > 0);
  return lines[lines.length - 1] ?? '';
}

/** Lines of the output that report a finding, i.e. everything but the summaries. */
function linesMatching(output: string, pattern: RegExp): string[] {
  return output.split('\n').filter((line) => pattern.test(line));
}

function commitsLine(count: number): RegExp {
  return new RegExp(`(^|\\D)${count} commits?\\b`);
}

// --- speed (decided change 5) ------------------------------------------------

/** Repeats `unit` after `prefix` until the text is exactly `length` long. */
function hostile(prefix: string, unit: string, length: number): string {
  const body = unit.repeat(Math.ceil(Math.max(0, length - prefix.length) / unit.length) + 1);
  return (prefix + body).slice(0, length);
}

const jwtStart = 'ey' + 'J';

const hostileLines: ReadonlyArray<{ name: string; prefix: string; unit: string }> = [
  { name: 'letters', prefix: '', unit: 'a' },
  { name: 'digits', prefix: '', unit: '7' },
  { name: '"a-"', prefix: '', unit: 'a-' },
  { name: 'base64', prefix: 'Qm9v', unit: 'ay+/' },
  { name: 'JWT-like starts', prefix: '', unit: jwtStart },
  { name: 'JWT-like starts with a dash', prefix: '', unit: jwtStart + '-' },
  { name: 'JWT-like starts with a part', prefix: '', unit: jwtStart + 'a.' },
  { name: 'JWT-like starts with a part and a dash', prefix: '', unit: jwtStart + 'a-.' },
  { name: 'JWT-like starts after a word boundary', prefix: '', unit: ' ' + jwtStart + 'x.y' },
  { name: 'indentation then repeated assignments', prefix: ' '.repeat(100_000), unit: `${kw.k}=a ` },
  { name: 'tabs then repeated assignments', prefix: '\t'.repeat(100_000), unit: `API_${kw.k}=${literalValue} ` },
  { name: 'indentation then chained assignments', prefix: ' '.repeat(100_000), unit: `A_${kw.t}=` },
  { name: 'indentation then colon assignments', prefix: ' '.repeat(100_000), unit: `DB_${kw.p}: ` },
  { name: 'export then repeated assignments', prefix: 'export ', unit: `X_${kw.s}=b ` },
  { name: 'quoted assignments', prefix: '', unit: `api${kwCamel.k}: 'x', ` },
  { name: 'repeated bearer words', prefix: '', unit: 'Bear' + 'er ' },
  { name: 'repeated at signs', prefix: '', unit: 'a' + at + 'b.' },
  { name: 'repeated citation openings', prefix: '', unit: `(${Y}) ` },
  { name: 'repeated digit groups', prefix: '', unit: '98 ' },
  { name: 'repeated refresh-token starts', prefix: '', unit: '1//' + '0' },
];

/** The best of a few runs, so one slow tick of the machine does not decide. */
function bestScanTime(text: string, runs = 3): number {
  let best = Number.POSITIVE_INFINITY;
  for (let run = 0; run < runs; run += 1) {
    const start = performance.now();
    scanText('docs/long.txt', text, []);
    best = Math.min(best, performance.now() - start);
  }
  return best;
}

for (const { name, prefix, unit } of hostileLines) {
  test(`scans a 200,000 character line of ${name} in under 1 second, linearly`, () => {
    const small = hostile(prefix, unit, 200_000);
    const large = hostile(prefix, unit, 400_000);
    expect(small).toHaveLength(200_000);
    expect(large).toHaveLength(400_000);
    const first = performance.now();
    scanText('docs/long.txt', small, []);
    expect(performance.now() - first).toBeLessThan(1_000);
    const smallTime = bestScanTime(small);
    expect(smallTime).toBeLessThan(1_000);
    const largeTime = bestScanTime(large);
    // About three times at most; the small absolute slack absorbs timer noise
    // when both runs take only a few milliseconds.
    expect(largeTime).toBeLessThan(3 * smallTime + 40);
  }, 60_000);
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

// --- email ----------------------------------------------------------------------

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

// --- api_key --------------------------------------------------------------------

test('flags Anthropic-style key', () => {
  const findings = scanText('src/config.ts', `const key = '${anthropicKey}';`, []);
  expect(findings.map((f) => f.rule)).toContain('api_key');
});

test('flags Google-style key', () => {
  const findings = scanText('src/config.ts', `const key = '${googleKey}';`, []);
  expect(findings.map((f) => f.rule)).toContain('api_key');
});

const jwt = [
  jwtStart + 'hbGciOiJIUzI1NiJ9',
  jwtStart + 'zdWIiOiI5OTkifQ',
  'c2lnbmF0dXJl' + 'X3ZhbHVlXzk5OQ',
].join('.');

const bearer = 'Bear' + 'er ';

const apiKeyFlagged: ReadonlyArray<{ name: string; path: string; text: string }> = [
  { name: 'JSON Web Token', path: 'src/auth.ts', text: `const header = '${bearer}${jwt}';` },
  { name: 'bare JSON Web Token', path: 'docs/setup.md', text: `token ${jwt} here` },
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

// --- secret_assignment (decided changes 9 and 10) ---------------------------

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

// At least ten made-up random shapes that must still be found once the false
// alarms of decided change 9 are gone. None holds a "/" and none is made of
// words and a single number.
const randomShapes: ReadonlyArray<{ name: string; value: string }> = [
  { name: 'mixed case and digits', value: 'q8Zr2Lm5' + 'Tn9Wb4Hc7Jd1' },
  { name: 'digits first', value: '7fG2kP9x' + 'Q4mN8vR3tY6w' },
  { name: 'lower-case hex', value: '9f86d081' + '884c7d65' + '9a2feaa0' + 'c55ad015' },
  { name: 'upper-case hex', value: 'A3F9C2E7' + 'B1D4086F' + '5E2C9A71' },
  { name: 'base64-like', value: 'Zm9vYmFy' + 'YmF6cXV4' + 'MTIzNDU2' },
  { name: 'one dash', value: 'k3J9x7Q2' + '-pW8m4N1zR6' },
  { name: 'one underscore', value: 'Hq4vT8nB' + '_x2Lc9Pd7Wy' },
  { name: 'two dashes', value: 'r5Tz-8KqW' + '3n-Vb6Ym1Jx' },
  { name: 'alternating', value: 'a1B2c3D4' + 'e5F6g7H8i9J0' },
  { name: 'trailing equals', value: 'Pq7Rs2Tu' + '9Vw4Xy6Za3==' },
  { name: 'long random', value: 'mN3bV8cX' + '1zL6kJ4hG9fD2sA7pO5i' },
  { name: 'digits with few letters', value: '4821x9937' + '1k20576q3' },
];

const randomShapeNames: ReadonlyArray<{ path: string; build: (value: string) => string }> = [
  { path: 'deploy/settings.txt', build: (value) => `API_${kw.k}=${value}` },
  { path: 'src/config.ts', build: (value) => `const ACCESS_${kw.t} = '${value}';` },
  { path: 'src/config.ts', build: (value) => `const c = { session${kwCamel.k}: "${value}" };` },
  { path: 'deploy/settings.txt', build: (value) => `CLIENT_${kw.s}=${value}` },
  { path: 'src/config.ts', build: (value) => `db${kwCamel.p}: '${value}'` },
];

test('the random shapes list holds at least ten values', () => {
  expect(randomShapes.length).toBeGreaterThanOrEqual(10);
});

for (const { name, value } of randomShapes) {
  test(`secret_assignment flagged: random shape, ${name}`, () => {
    for (const { path, build } of randomShapeNames) {
      expect(rulesOf(path, build(value))).toContain('secret_assignment');
    }
  });
}

for (const { name, path, text } of assignmentFlagged) {
  test(`secret_assignment flagged: ${name}`, () => {
    const rules = rulesOf(path, text);
    expect(rules).toContain('secret_assignment');
    expect(rules).not.toContain('api_key');
  });
}

const assignmentNextLine: ReadonlyArray<{ name: string; path: string; text: string }> = [
  { name: 'TS constant, value after =', path: 'src/config.ts', text: `const CLIENT_${kw.s} =\n  '${passwordValue}';\n` },
  { name: 'TS constant, KEY, double quotes', path: 'src/config.ts', text: `export const API_${kw.k} =\n    "${literalValue}";\n` },
  { name: 'object field, value after :', path: 'src/config.ts', text: `const c = {\n  api${kwCamel.k}:\n    '${literalValue}',\n};\n` },
  { name: 'YAML, value after :', path: 'deploy/settings.yaml', text: `auth-${kwLower.t}:\n  "${literalValue}"\n` },
  { name: 'JSON, value after :', path: 'config/app.json', text: `{\n  "github${kwCamel.t}":\n    "${literalValue}"\n}\n` },
  { name: 'template literal', path: 'src/config.ts', text: `const db_${kwLower.p} =\n  \`${passwordValue}\`;\n` },
];

for (const { name, path, text } of assignmentNextLine) {
  test(`secret_assignment flagged with the quoted value on the next line: ${name}`, () => {
    const findings = scanText(path, text, []);
    const rules = findings.map((f) => f.rule);
    expect(rules).toContain('secret_assignment');
    const lines = findings.filter((f) => f.rule === 'secret_assignment').map((f) => f.line);
    for (const line of lines) {
      expect(line).toBeGreaterThanOrEqual(1);
      expect(line).toBeLessThanOrEqual(text.split('\n').length);
    }
  });
}

test('a placeholder on the next line is still not a finding', () => {
  expect(rulesOf('src/config.ts', `const API_${kw.k} =\n  '${'replace-with-your-'}${kwLower.k}';\n`)).not.toContain(
    'secret_assignment',
  );
});

const assignmentNotFlagged: ReadonlyArray<{ name: string; path: string; text: string }> = [
  // The three examples the first round named as must pass.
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
  // Decided change 9: a route or path value.
  { name: 'route for a PASSWORD name', path: 'apps/web/src/routes.ts', text: `const RESET_${kw.p} = '/account/reset-${kwLower.p}';` },
  { name: 'relative path for a SECRET name', path: 'apps/web/src/paths.ts', text: `const CLIENT_${kw.s}_FILE = './config/client-${kwLower.p}-store-v2';` },
  { name: 'route for a TOKEN name', path: 'apps/web/src/routes.ts', text: `const REFRESH_${kw.t} = "/api/v1/refresh/${'x9Y8z7W6v5U4'}";` },
  // Decided change 9: interface text equal to its own name.
  { name: 'label equal to its name', path: 'apps/web/src/labels.ts', text: `${kwLower.p}: '${kwCamel.p}',` },
  { name: 'label equal to its name, other case', path: 'apps/web/src/labels.ts', text: `const ${kwLower.p} = "${kw.p}";` },
  { name: 'secret label equal to its name', path: 'apps/web/src/labels.ts', text: `${kwLower.s}: '${'Sec' + 'ret'}',` },
  // Decided change 9: a kebab-case word list without digits.
  { name: 'autocomplete new-password', path: 'apps/web/src/form.tsx', text: `${kwLower.p}: 'new-${kwLower.p}',` },
  { name: 'autocomplete current-password', path: 'apps/web/src/form.tsx', text: `const ${kwLower.p} = 'current-${kwLower.p}';` },
  { name: 'kebab words for a SECRET', path: 'apps/web/src/form.tsx', text: `const CLIENT_${kw.s} = 'client-secret-field-label';` },
  // Decided change 9: names ending in KEY or TOKEN.
  { name: 'KEY: section heading with one number', path: 'apps/web/src/i18n.ts', text: `const HEADING_${kw.k} = '${'section-heading-2026a'}';` },
  { name: 'KEY: camel-case words and one number', path: 'apps/web/src/store.ts', text: `const DRAFTS_${kw.k} = '${'arziDraftsStorage2026'}';` },
  { name: 'KEY: a value holding "/"', path: 'apps/web/src/query.ts', text: `const MATTERS_QUERY_${kw.k} = '${'matters/list/byCourt2026x'}';` },
  { name: 'query key in camel case', path: 'apps/web/src/query.ts', text: `query${kwCamel.k}: '${'mattersListByCourt2026'}',` },
  { name: 'design token', path: 'apps/web/src/theme.ts', text: `const SPACING_${kw.t} = '${'space-inset-large-2026'}';` },
  { name: 'design token in camel case', path: 'apps/web/src/theme.ts', text: `color${kwCamel.t}: '${'colorPrimaryShade500'}',` },
  { name: 'TOKEN: value with "/"', path: 'apps/web/src/theme.ts', text: `const FONT_${kw.t} = '${'fonts/noto-sans/Regular2'}';` },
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

test('secret_assignment is cleared only by the whole assignment, never the bare value', () => {
  const path = 'deploy/settings.txt';
  const text = `DB_${kw.p}=${passwordValue}`;
  const entry: AllowEntry = { path, rule: 'secret_assignment', source: 'recorded', match: text };
  expect(rulesOf(path, text, [entry])).not.toContain('secret_assignment');
  expect(rulesOf(path, text, [{ ...entry, match: passwordValue }])).toContain('secret_assignment');
  expect(rulesOf(path, text, [{ ...entry, match: text + 'x' }])).toContain('secret_assignment');
  expect(rulesOf(path, text, [{ ...entry, match: text.slice(1) }])).toContain('secret_assignment');
  expect(rulesOf(path, text, [{ ...entry, source: '' }])).toContain('secret_assignment');
  expect(rulesOf('deploy/other.txt', text, [entry])).toContain('secret_assignment');
  const { match: _match, ...withoutMatch } = entry;
  expect(rulesOf(path, text, [withoutMatch])).toContain('secret_assignment');
});

// --- private_key ----------------------------------------------------------------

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

// --- secret_file (decided change 4) -------------------------------------------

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
  // Key material by extension.
  'certs/server.der',
  'android/release.jks',
  'keys/secring.gpg',
  'keys/AuthKey_ABC123.p8',
  'android/release.keystore',
  // Any case.
  '.ENV',
  'apps/relay/.Env',
  '.DEV.VARS',
  '.Dev.Vars.Production',
  '.ssh/ID_RSA',
  'Id_Ed25519',
  '.NPMRC',
  'SERVICE-ACCOUNT.JSON',
  'deploy/Client_Secret.json',
  'certs/SERVER.PEM',
  'certs/server.KEY',
  'certs/CLIENT.P12',
  'certs/client.PFX',
  'certs/server.DER',
  'android/RELEASE.JKS',
  'keys/SECRING.GPG',
  'keys/AuthKey.P8',
  'android/release.KeyStore',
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
  for (const path of [
    '.ssh/id_rsa.pub',
    'keys/id_ed25519.pub',
    'certs/server.key.pub',
    'certs/server.pem.pub',
    '.ssh/ID_RSA.PUB',
  ]) {
    expect(rulesOf(path, 'ssh-ed25519 AAAAC3Nza arzi\n')).not.toContain('secret_file');
  }
});

test('*.example is exempt by name but its content is scanned', () => {
  for (const path of [
    '.dev.vars.example',
    'apps/relay/.env.example',
    '.dev.vars.production.example',
    '.ENV.EXAMPLE',
  ]) {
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
    'docs/keystore-notes.md',
    'src/der.ts',
    'docs/gpg.md',
    'src/environment.ts',
  ]) {
    expect(rulesOf(path, 'plain text\n')).not.toContain('secret_file');
  }
});

// --- binary_document (decided changes 2 and 3) ---------------------------------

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
  // Under apps/web/public/ only images are exempt.
  'apps/web/public/order.pdf',
  'apps/web/public/docs/brief.docx',
  'apps/web/public/brief.doc',
  'apps/web/public/template.dotx',
  'apps/web/public/cases.xlsx',
  'apps/web/public/bundle.zip',
  'apps/web/public/ORDER.PDF',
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
    'apps/web/public/photo.jpeg',
    'apps/web/public/ICON.PNG',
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

// --- phone (decided change 11) -----------------------------------------------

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
  { name: 'mobile split by two spaces', text: `Call ${mobileHead}  ${mobileTail} today` },
  { name: 'mobile split by two spaces after +91', text: `Call +91 ${mobileHead}  ${mobileTail} today` },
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
  // Decided change 11: never across a line break, never more than two spaces.
  { name: 'halves split by a line break', text: `count ${mobileHead}\n${mobileTail} items` },
  { name: 'halves split by CR LF', text: `count ${mobileHead}\r\n${mobileTail} items` },
  { name: 'halves split by a space and a line break', text: `count ${mobileHead} \n${mobileTail} items` },
  { name: 'halves split by a line break after +91', text: `dial +91 ${mobileHead}\n${mobileTail} items` },
  { name: 'halves split by three spaces', text: `count ${mobileHead}   ${mobileTail} items` },
];

for (const { name, text } of phoneNotFlagged) {
  test(`phone not flagged: ${name}`, () => {
    expect(rulesOf('docs/notes.md', text)).not.toContain('phone');
  });
}

// --- citation (decided change 11) --------------------------------------------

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

const nbsp = '\u00a0';
const spaceRuns: ReadonlyArray<{ name: string; run: string }> = [
  { name: 'no-break spaces', run: nbsp },
  { name: 'two no-break spaces', run: nbsp + nbsp },
  { name: 'a long run of spaces', run: ' '.repeat(9) },
  { name: 'mixed spaces and no-break spaces', run: ' ' + nbsp + '  ' + nbsp + ' ' },
];

for (const text of citationFlagged.filter((value) => value.includes(' '))) {
  for (const { name, run } of spaceRuns) {
    test(`citation flagged with ${name} between the parts: ${text}`, () => {
      const spaced = text.split(' ').join(run);
      const findings = scanText('docs/notes.md', `intro\nRelied on ${spaced}, para 9.\n`, []);
      expect(findings).toContainEqual(
        expect.objectContaining({ path: 'docs/notes.md', line: 2, rule: 'citation' }),
      );
    });
  }
}

// --- allow-list (decided change 6) --------------------------------------------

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
  const assignment = `DB_${kw.p}=${passwordValue}`;
  try {
    expect(loadAllowList(join(dir, 'missing.json'))).toEqual([]);

    const good: AllowEntry[] = [
      { path: 'docs/notes.md', rule: 'citation', source: 'recorded', match: citation },
      { path: 'docs/contact.md', rule: 'email', source: 'recorded', match: clerkEmail },
      { path: 'docs/contact.md', rule: 'phone', source: 'recorded', match: mobile },
      { path: 'deploy/settings.txt', rule: 'secret_assignment', source: 'recorded', match: assignment },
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
    expect(scanText('deploy/settings.txt', assignment, loaded)).toEqual([]);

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

test('loadAllowList: a match only on text rules, at least 6 characters; unknown rules refused', () => {
  const dir = mkdtempSync(join(tmpdir(), 'arzi-allow-'));
  const file = join(dir, 'privacy-allow.json');
  const write = (value: unknown): void => writeFileSync(file, JSON.stringify(value));
  try {
    // Exactly six characters is enough; five is not.
    for (const rule of ['email', 'phone', 'citation', 'secret_assignment']) {
      write([{ path: 'docs/x.md', rule, source: 'recorded', match: 'abcdef' }]);
      expect(loadAllowList(file)).toHaveLength(1);
      write([{ path: 'docs/x.md', rule, source: 'recorded', match: 'abcde' }]);
      expect(() => loadAllowList(file)).toThrow();
      write([{ path: 'docs/x.md', rule, source: 'recorded', match: '' }]);
      expect(() => loadAllowList(file)).toThrow();
    }

    // A binary entry may carry its sha256 but never a match.
    write([
      {
        path: 'docs/order.pdf',
        rule: 'binary_document',
        source: 'blank court form',
        sha256: sha256Hex('blank form'),
        match: 'blank court form text',
      },
    ]);
    expect(() => loadAllowList(file)).toThrow();

    // Secret rules may not carry a match of any length.
    for (const rule of ['secret_file', 'private_key', 'api_key']) {
      write([{ path: 'docs/x.md', rule, source: 'recorded', match: 'long enough match text' }]);
      expect(() => loadAllowList(file)).toThrow(rule);
    }

    // Unknown rules are refused, with or without a match.
    for (const rule of ['no_such_rule', 'Email', 'citations', '']) {
      write([{ path: 'docs/x.md', rule, source: 'recorded', match: 'long enough match text' }]);
      expect(() => loadAllowList(file)).toThrow();
      write([{ path: 'docs/x.md', rule, source: 'recorded' }]);
      expect(() => loadAllowList(file)).toThrow();
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

// --- lockfile ---------------------------------------------------------------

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

// --- the script itself (decided change 13, and what must not change) -------

test('the header comment lists the accepted limits', () => {
  const source = readFileSync(scriptPath, 'utf8');
  const start = source.indexOf('/**');
  const end = source.indexOf('*/', start);
  expect(start).toBeGreaterThanOrEqual(0);
  expect(end).toBeGreaterThan(start);
  // The header is the first thing in the file.
  expect(source.slice(0, start).trim()).toMatch(/^(#!.*)?$/);
  const header = source.slice(start, end).replace(/\s*\*\s*/g, ' ').replace(/\s+/g, ' ');
  expect(header).toMatch(/names? of (real )?people|people's names|person's name/i);
  expect(header).toMatch(/prose/i);
  expect(header).toMatch(/fields?/i);
  expect(header).toMatch(/invented|made[- ]up|fictional/i);
  expect(header).toMatch(/review/i);
  expect(header).toMatch(/passphrase/i);
  expect(header).toMatch(/YAML/i);
  expect(header).toMatch(/key formats?/i);
  expect(header).toMatch(/encoded/i);
  expect(header).toMatch(/split/i);
  expect(header).toMatch(/CI/);
  expect(header).toMatch(/push/i);
  expect(header).toMatch(/local/i);
});

test('the script has no dependencies: node: built-ins only', () => {
  const source = readFileSync(scriptPath, 'utf8');
  const specifiers = [
    ...source.matchAll(/^\s*import\s[^'"]*?from\s+['"]([^'"]+)['"]/gm),
    ...source.matchAll(/^\s*import\s+['"]([^'"]+)['"]/gm),
    ...source.matchAll(/\bimport\(\s*['"]([^'"]+)['"]\s*\)/g),
    ...source.matchAll(/\brequire\(\s*['"]([^'"]+)['"]\s*\)/g),
  ].map((match) => match[1]!);
  expect(specifiers.length).toBeGreaterThan(0);
  for (const specifier of specifiers) {
    expect(specifier.startsWith('node:')).toBe(true);
  }
});

test('the workflow keeps the job named ci and Node 22', () => {
  const workflows = join(repoRoot, '.github', 'workflows');
  expect(existsSync(workflows)).toBe(true);
  const text = readdirSync(workflows)
    .filter((name) => /\.ya?ml$/.test(name))
    .map((name) => readFileSync(join(workflows, name), 'utf8'))
    .join('\n');
  expect(text).toMatch(/^ {2}ci:\s*$/m);
  expect(readFileSync(join(repoRoot, '.nvmrc'), 'utf8').trim()).toMatch(/^v?22(\.|$)/);
});

// --- CLI ----------------------------------------------------------------------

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

test('CLI reports key material and secret names in any case', () => {
  const dir = initRepo();
  try {
    writeRepoFile(dir, 'README.md', '# Repo\n');
    const names = ['certs/server.der', 'android/release.keystore', 'keys/AuthKey.p8', 'keys/secring.gpg', 'android/app.jks', '.ENV', 'keys/ID_RSA'];
    for (const name of names) writeRepoFile(dir, name, Buffer.from([0x30, 0x82, 0x00, 0x01]));
    runGit(dir, ['add', '-A']);
    const result = runCli(dir);
    expect(result.status).toBe(1);
    for (const name of names) {
      expect(result.stdout).toMatch(new RegExp(`^${escapeRegExp(name)}:\\d+ secret_file$`, 'm'));
    }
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
    // UTF-16 with a byte order mark is decoded as before, not called binary.
    expect(result.stdout).not.toMatch(/^docs\/u16[lb]e\.txt:\d+ binary_document$/m);
    expect(result.stdout).toMatch(/^data\/blob\.xyz:\d+ binary_document$/m);
    expect(result.stdout).toMatch(/^docs\/scan\.png:\d+ binary_document$/m);
    expect(result.stdout).not.toContain('apps/web/public/icon.png');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}, 30_000);

test('CLI: a text file with NUL bytes is scanned without them and reported as binary_document', () => {
  const dir = initRepo();
  try {
    const body = `first line\nCall ${phone}\nWrite to ${otherEmail}\n`;
    writeRepoFile(dir, 'README.md', '# Repo\n');
    // UTF-16 without a byte order mark: every other byte is a NUL.
    writeRepoFile(dir, 'docs/u16-nobom.txt', Buffer.from(body, 'utf16le'));
    writeRepoFile(dir, 'docs/u16be-nobom.md', Buffer.from(body, 'utf16le').swap16());
    // One stray NUL in an otherwise ordinary file.
    writeRepoFile(dir, 'src/stray.ts', Buffer.concat([Buffer.from('const a = 1;\u0000\n'), Buffer.from(body)]));
    writeRepoFile(dir, 'apps/web/public/doc.pdf', Buffer.from('%PDF-1.7\n\u0000\n', 'latin1'));
    runGit(dir, ['add', '-A']);

    const result = runCli(dir);
    expect(result.status).toBe(1);
    const out = result.stdout;
    for (const path of ['docs/u16-nobom.txt', 'docs/u16be-nobom.md']) {
      expect(out).toContain(`${path}:2 phone`);
      expect(out).toContain(`${path}:3 email`);
      expect(out).toMatch(new RegExp(`^${escapeRegExp(path)}:\\d+ binary_document$`, 'm'));
    }
    expect(out).toContain('src/stray.ts:3 phone');
    expect(out).toContain('src/stray.ts:4 email');
    expect(out).toMatch(/^src\/stray\.ts:\d+ binary_document$/m);
    expect(out).toMatch(/^apps\/web\/public\/doc\.pdf:\d+ binary_document$/m);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}, 30_000);

test('CLI escapes control characters in printed paths: one finding, one line', () => {
  const dir = initRepo();
  try {
    writeRepoFile(dir, 'README.md', '# Repo\n');
    const names = ['new\nline.txt', 'tab\tname.txt', 'esc\u001bname.txt', 'cr\rname.txt', 'bell\u0007name.txt'];
    for (const name of names) writeRepoFile(dir, name, `first line\nCall ${phone}\n`);
    runGit(dir, ['add', '-A']);

    const result = runCli(dir);
    expect(result.status).toBe(1);
    const out = result.stdout;
    for (const control of ['\t', '\r', '\u001b', '\u0007']) {
      expect(out).not.toContain(control);
    }
    const phoneLines = linesMatching(out, / phone$/);
    expect(phoneLines).toHaveLength(names.length);
    for (const prefix of ['new', 'tab', 'esc', 'cr', 'bell']) {
      expect(phoneLines.filter((line) => line.startsWith(prefix))).toHaveLength(1);
    }
    for (const line of phoneLines) expect(line).toMatch(/(line|name)\.txt:2 phone$/);
    expect(out).not.toMatch(/^line\.txt/m);
    expect(lastLine(out)).toContain(`privacy: ${names.length} findings`);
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

test('CLI: in the allow-list only each entry\'s own match is blanked', () => {
  const dir = initRepo();
  try {
    writeRepoFile(dir, 'README.md', '# Repo\n');
    writeRepoFile(dir, 'docs/notes.md', `See ${citation}.\n`);
    const entries: AllowEntry[] = [
      { path: 'docs/notes.md', rule: 'citation', source: 'recorded', match: citation },
      // The citation again, but in a source field: that is scanned.
      { path: 'docs/contact.md', rule: 'email', source: `quoted in ${citation}`, match: clerkEmail },
    ];
    const text = JSON.stringify(entries, null, 2) + '\n';
    writeRepoFile(dir, 'scripts/privacy-allow.json', text);
    runGit(dir, ['add', '-A']);

    const result = runCli(dir);
    expect(result.status).toBe(1);
    const sourceLine = text.split('\n').findIndex((line) => line.includes('quoted in')) + 1;
    expect(result.stdout).toContain(`scripts/privacy-allow.json:${sourceLine} citation`);
    const matchLines = text
      .split('\n')
      .map((line, index) => ({ line, number: index + 1 }))
      .filter(({ line }) => line.includes('"match"'))
      .map(({ number }) => number);
    for (const number of matchLines) {
      expect(result.stdout).not.toMatch(new RegExp(`^scripts/privacy-allow\\.json:${number} `, 'm'));
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}, 30_000);

test('CLI: a secret_assignment entry names the whole assignment; key shapes in a match are findings', () => {
  const dir = initRepo();
  try {
    const assignment = `DB_${kw.p}=${passwordValue}`;
    writeRepoFile(dir, 'README.md', '# Repo\n');
    writeRepoFile(dir, 'deploy/settings.txt', assignment + '\n');
    const whole: AllowEntry = { path: 'deploy/settings.txt', rule: 'secret_assignment', source: 'recorded', match: assignment };
    writeRepoFile(dir, 'scripts/privacy-allow.json', JSON.stringify([whole], null, 2) + '\n');
    runGit(dir, ['add', '-A']);

    const clean = runCli(dir);
    expect(clean.status).toBe(0);
    expect(clean.stdout).toContain('privacy: 0 findings');

    // The bare value is not enough.
    writeRepoFile(dir, 'scripts/privacy-allow.json', JSON.stringify([{ ...whole, match: passwordValue }], null, 2) + '\n');
    runGit(dir, ['add', '-A']);
    const bare = runCli(dir);
    expect(bare.status).toBe(1);
    expect(bare.stdout).toMatch(/^deploy\/settings\.txt:1 secret_assignment$/m);

    // A match that itself holds a key is reported where it stands.
    const keyed: AllowEntry[] = [
      whole,
      { path: 'deploy/other.txt', rule: 'secret_assignment', source: 'recorded', match: `ANTHROPIC_API_${kw.k}=${anthropicKey}` },
      { path: 'deploy/other.txt', rule: 'secret_assignment', source: 'recorded', match: `PEM_${kw.k}=${privateKeyHeader}` },
    ];
    writeRepoFile(dir, 'scripts/privacy-allow.json', JSON.stringify(keyed, null, 2) + '\n');
    runGit(dir, ['add', '-A']);
    const dirty = runCli(dir);
    expect(dirty.status).toBe(1);
    expect(dirty.stdout).toMatch(/^scripts\/privacy-allow\.json:\d+ api_key$/m);
    expect(dirty.stdout).toMatch(/^scripts\/privacy-allow\.json:\d+ private_key$/m);
    expect(dirty.stdout).not.toMatch(/^deploy\/settings\.txt:/m);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}, 30_000);

test('CLI refuses an allow-list with an unknown rule or a short match', () => {
  const dir = initRepo();
  try {
    writeRepoFile(dir, 'README.md', '# Repo\n');
    runGit(dir, ['add', '-A']);
    for (const entry of [
      { path: 'README.md', rule: 'no_such_rule', source: 'recorded', match: 'long enough text' },
      { path: 'README.md', rule: 'citation', source: 'recorded', match: 'AIR 9' },
    ]) {
      writeRepoFile(dir, 'scripts/privacy-allow.json', JSON.stringify([entry]));
      runGit(dir, ['add', '-A']);
      const result = runCli(dir);
      expect(result.status).toBe(1);
      expect(result.stdout).not.toContain('privacy: 0 findings');
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}, 30_000);

// --- --history (decided changes 1, 7, 8, 12) ----------------------------------

test('CLI --history finds secrets committed and later removed', () => {
  const dir = initRepo();
  try {
    writeRepoFile(dir, 'README.md', '# Repo\n');
    writeRepoFile(dir, 'notes.txt', 'first line\nsecond line\n');
    const base = commitAll(dir, 'base');

    writeRepoFile(dir, 'notes.txt', `first line\nkey ${anthropicKey}\nsecond line\n`);
    const keyCommit = commitAll(dir, 'add key');
    writeRepoFile(dir, 'notes.txt', 'first line\nsecond line\n');
    const removeKey = commitAll(dir, 'remove key');

    writeRepoFile(dir, 'certs/server.key', 'harmless\n');
    const nameCommit = commitAll(dir, 'add key file');
    runGit(dir, ['rm', '-q', 'certs/server.key']);
    runGit(dir, ['commit', '-q', '-m', 'remove key file']);
    const removeFile = runGit(dir, ['rev-parse', 'HEAD']);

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
    // Deleted paths are skipped; the cleaned blob is clean.
    expect(history.stdout).not.toContain(`(commit ${shortOf(dir, removeFile)})`);
    expect(history.stdout).not.toContain(`(commit ${shortOf(dir, removeKey)})`);
    expect(lastLine(history.stdout)).toMatch(commitsLine(4));

    const unknown = runCli(dir, ['--history', 'no-such-base']);
    expect(unknown.status).toBe(1);
    expect(unknown.stdout).not.toContain('privacy: 0 findings');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}, 60_000);

test('CLI --history: an empty range fails and says so; all and an all-zero base do not', () => {
  const dir = initRepo();
  try {
    writeRepoFile(dir, 'README.md', '# Repo\n');
    commitAll(dir, 'only commit');

    const empty = runCli(dir, ['--history', 'HEAD']);
    expect(empty.status).toBe(1);
    expect(empty.stdout).not.toContain('privacy: 0 findings');
    expect(empty.stdout + empty.stderr).toMatch(/empty|no commits|0 commits/i);

    for (const base of ['all', '0'.repeat(40)]) {
      const whole = runCli(dir, ['--history', base]);
      expect(whole.status).toBe(0);
      expect(whole.stdout).toContain('privacy: 0 findings');
      expect(lastLine(whole.stdout)).toMatch(commitsLine(1));
    }

    writeRepoFile(dir, 'notes.txt', 'plain\n');
    const second = commitAll(dir, 'second commit');
    const two = runCli(dir, ['--history', 'all']);
    expect(two.status).toBe(0);
    expect(lastLine(two.stdout)).toMatch(commitsLine(2));
    const one = runCli(dir, ['--history', `${second}~1`]);
    expect(one.status).toBe(0);
    expect(lastLine(one.stdout)).toMatch(commitsLine(1));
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

test('CLI --history scans blobs whatever the name: tab, quote, trailing space, newline, Devanagari', () => {
  const dir = initRepo();
  try {
    writeRepoFile(dir, 'README.md', '# Repo\n');
    const base = commitAll(dir, 'base');

    const body = `first line\nCall ${phone}\n`;
    const names = ['tab\tname.txt', 'quote"name.txt', 'trail ', 'new\nline.txt', 'docs/निर्णय पत्र.txt'];
    for (const name of names) writeRepoFile(dir, name, body);
    const added = commitAll(dir, 'add awkward names');
    runGit(dir, ['rm', '-q', '--', ...names]);
    commitAll(dir, 'remove awkward names');

    const plain = runCli(dir);
    expect(plain.status).toBe(0);

    const history = runCli(dir, ['--history', base]);
    expect(history.status).toBe(1);
    const out = history.stdout;
    const short = escapeRegExp(shortOf(dir, added));
    expect(out).toMatch(new RegExp(`^quote"name\\.txt:2 phone \\(commit ${short}\\)$`, 'm'));
    expect(out).toMatch(new RegExp(`^trail :2 phone \\(commit ${short}\\)$`, 'm'));
    expect(out).toMatch(new RegExp(`^docs/निर्णय पत्र\\.txt:2 phone \\(commit ${short}\\)$`, 'm'));
    // Control characters are escaped, so each of these stays on one line.
    expect(out).toMatch(new RegExp(`^tab.{1,8}name\\.txt:2 phone \\(commit ${short}\\)$`, 'm'));
    expect(out).toMatch(new RegExp(`^new.{1,8}line\\.txt:2 phone \\(commit ${short}\\)$`, 'm'));
    expect(out).not.toContain('\t');
    expect(out).not.toMatch(/^line\.txt/m);
    expect(linesMatching(out, / phone \(commit /)).toHaveLength(names.length);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}, 60_000);

test('CLI --history does not depend on .gitattributes or on git calling a file binary', () => {
  const dir = initRepo();
  try {
    writeRepoFile(dir, 'README.md', '# Repo\n');
    writeRepoFile(dir, '.gitattributes', '* binary\n*.txt -diff -text\n');
    const base = commitAll(dir, 'base');

    const body = `first line\nCall ${phone}\nWrite to ${otherEmail}\n`;
    writeRepoFile(dir, 'notes.txt', body);
    writeRepoFile(dir, 'src/plain.ts', `// ${otherEmail}\n`);
    writeRepoFile(dir, 'docs/nul.txt', Buffer.concat([Buffer.from('x\u0000\n'), Buffer.from(body)]));
    writeRepoFile(dir, 'docs/u16-nobom.md', Buffer.from(body, 'utf16le'));
    const added = commitAll(dir, 'add files');
    runGit(dir, ['rm', '-q', 'notes.txt', 'src/plain.ts', 'docs/nul.txt', 'docs/u16-nobom.md']);
    commitAll(dir, 'remove files');

    const history = runCli(dir, ['--history', base]);
    expect(history.status).toBe(1);
    const out = history.stdout;
    const short = shortOf(dir, added);
    expect(out).toContain(`notes.txt:2 phone (commit ${short})`);
    expect(out).toContain(`notes.txt:3 email (commit ${short})`);
    expect(out).toContain(`src/plain.ts:1 email (commit ${short})`);
    expect(out).toContain(`docs/nul.txt:3 phone (commit ${short})`);
    expect(out).toMatch(new RegExp(`^docs/nul\\.txt:\\d+ binary_document \\(commit ${escapeRegExp(short)}\\)$`, 'm'));
    expect(out).toContain(`docs/u16-nobom.md:2 phone (commit ${short})`);
    expect(out).toMatch(
      new RegExp(`^docs/u16-nobom\\.md:\\d+ binary_document \\(commit ${escapeRegExp(short)}\\)$`, 'm'),
    );
    expect(out).not.toMatch(/^notes\.txt:\d+ binary_document/m);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}, 60_000);

test('CLI --history: one finding per blob, path, line and rule', () => {
  const dir = initRepo();
  try {
    writeRepoFile(dir, 'README.md', '# Repo\n');
    const base = commitAll(dir, 'base');

    const body = `first line\nCall ${phone}\n`;
    writeRepoFile(dir, 'notes.txt', body);
    const first = commitAll(dir, 'add phone');
    writeRepoFile(dir, 'other.txt', 'unrelated\n');
    commitAll(dir, 'unrelated change');
    writeRepoFile(dir, 'notes.txt', 'first line\n');
    commitAll(dir, 'remove phone');
    writeRepoFile(dir, 'notes.txt', body);
    const again = commitAll(dir, 'restore phone');
    // The same blob under another path is another finding.
    writeRepoFile(dir, 'copy.txt', body);
    const copy = commitAll(dir, 'copy');

    const history = runCli(dir, ['--history', base]);
    expect(history.status).toBe(1);
    const out = history.stdout;
    const notesLines = linesMatching(out, /^notes\.txt:2 phone \(commit /);
    expect(notesLines).toHaveLength(1);
    const allowedShorts = [shortOf(dir, first), shortOf(dir, again)];
    expect(allowedShorts.some((short) => notesLines[0] === `notes.txt:2 phone (commit ${short})`)).toBe(true);
    expect(linesMatching(out, /^copy\.txt:2 phone \(commit /)).toEqual([
      `copy.txt:2 phone (commit ${shortOf(dir, copy)})`,
    ]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}, 60_000);

test('CLI --history reports a blob it cannot read or that is too large as unscannable', () => {
  const dir = initRepo();
  try {
    writeRepoFile(dir, 'README.md', '# Repo\n');
    const base = commitAll(dir, 'base');

    // Twice the 4 MiB limit, in a text file that is removed again.
    const line = 'filler text line\n';
    writeRepoFile(dir, 'data/big.txt', line.repeat(Math.ceil((8 * 1024 * 1024) / line.length)));
    const bigCommit = commitAll(dir, 'add big file');
    runGit(dir, ['rm', '-q', 'data/big.txt']);
    commitAll(dir, 'remove big file');

    // A blob whose object is gone from the repository.
    writeRepoFile(dir, 'docs/lost.txt', 'clean text\n');
    const lostCommit = commitAll(dir, 'add lost file');
    const blob = runGit(dir, ['rev-parse', 'HEAD:docs/lost.txt']);
    rmSync(join(dir, '.git', 'objects', blob.slice(0, 2), blob.slice(2)), { force: true });

    const history = runCli(dir, ['--history', base]);
    expect(history.status).toBe(1);
    const out = history.stdout;
    expect(out).toMatch(
      new RegExp(`^data/big\\.txt:\\d+ unscannable \\(commit ${escapeRegExp(shortOf(dir, bigCommit))}\\)$`, 'm'),
    );
    expect(out).toMatch(
      new RegExp(`^docs/lost\\.txt:\\d+ unscannable \\(commit ${escapeRegExp(shortOf(dir, lostCommit))}\\)$`, 'm'),
    );
    expect(out).not.toContain('privacy: 0 findings');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}, 120_000);

test('CLI --history compares a merge commit with its first parent', () => {
  const dir = initRepo();
  try {
    writeRepoFile(dir, 'README.md', '# Repo\n');
    const base = commitAll(dir, 'base');
    const mainBranch = runGit(dir, ['rev-parse', '--abbrev-ref', 'HEAD']);

    runGit(dir, ['checkout', '-q', '-b', 'side']);
    writeRepoFile(dir, 'side.txt', `first line\nCall ${phone}\n`);
    const sideCommit = commitAll(dir, 'side work');

    runGit(dir, ['checkout', '-q', mainBranch]);
    writeRepoFile(dir, 'main.txt', 'main work\n');
    commitAll(dir, 'main work');
    // The merge itself adds a file neither parent has.
    runGit(dir, ['merge', '-q', '--no-ff', '--no-commit', 'side']);
    writeRepoFile(dir, 'merge-only.txt', `Write to ${otherEmail}\n`);
    runGit(dir, ['add', '-A']);
    runGit(dir, ['commit', '-q', '-m', 'merge side']);
    const merge = runGit(dir, ['rev-parse', 'HEAD']);

    const history = runCli(dir, ['--history', base]);
    expect(history.status).toBe(1);
    const out = history.stdout;
    // side.txt is one blob at one path: reported once, by the side commit or
    // by the merge that brings it in against the first parent.
    const sideLines = linesMatching(out, /^side\.txt:2 phone \(commit /);
    expect(sideLines).toHaveLength(1);
    expect(
      [shortOf(dir, sideCommit), shortOf(dir, merge)].some((short) => sideLines[0] === `side.txt:2 phone (commit ${short})`),
    ).toBe(true);
    expect(out).toContain(`merge-only.txt:1 email (commit ${shortOf(dir, merge)})`);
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
      expect(lastLine(history.stdout)).toMatch(commitsLine(2));
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}, 60_000);

test('CLI --history scans commit messages with the text rules; noreply addresses are allowed', () => {
  const dir = initRepo();
  try {
    writeRepoFile(dir, 'README.md', '# Repo\n');
    const base = commitAll(dir, 'base');

    writeRepoFile(dir, 'a.txt', 'a\n');
    const withPhone = commitAll(dir, `call the clerk\n\nOn ${phone} after lunch`);
    writeRepoFile(dir, 'b.txt', 'b\n');
    const withEmail = commitAll(dir, `reply to ${otherEmail}`);
    writeRepoFile(dir, 'c.txt', 'c\n');
    const withCitation = commitAll(dir, `follow ${citation}`);
    writeRepoFile(dir, 'd.txt', 'd\n');
    const trailers = [
      'tidy',
      '',
      `Co-Authored-By: Claude <${noreplyAnthropic}>`,
      `Co-authored-by: Arzi Bot <${noreplyUser}>`,
      `Signed-off-by: GitHub <${noreplyGithub}>`,
    ].join('\n');
    const noreply = commitAll(dir, trailers);

    const history = runCli(dir, ['--history', base]);
    expect(history.status).toBe(1);
    const out = history.stdout;
    expect(out).toMatch(new RegExp(`^commit message:\\d+ phone \\(commit ${escapeRegExp(shortOf(dir, withPhone))}\\)$`, 'm'));
    expect(out).toMatch(new RegExp(`^commit message:\\d+ email \\(commit ${escapeRegExp(shortOf(dir, withEmail))}\\)$`, 'm'));
    expect(out).toMatch(
      new RegExp(`^commit message:\\d+ citation \\(commit ${escapeRegExp(shortOf(dir, withCitation))}\\)$`, 'm'),
    );
    expect(out).not.toContain(`(commit ${shortOf(dir, noreply)})`);
    expect(out).not.toContain('commit_email');

    const plain = runCli(dir);
    expect(plain.status).toBe(0);
    expect(plain.stdout).not.toContain('commit message');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}, 60_000);

test('CLI --history reports author and committer addresses that are not noreply, without printing them', () => {
  const dir = initRepo();
  try {
    writeRepoFile(dir, 'README.md', '# Repo\n');
    const base = commitAll(dir, 'base');

    writeRepoFile(dir, 'a.txt', 'a\n');
    const byAuthor = commitAll(dir, 'author address', { GIT_AUTHOR_EMAIL: otherEmail });
    writeRepoFile(dir, 'b.txt', 'b\n');
    const byCommitter = commitAll(dir, 'committer address', { GIT_COMMITTER_EMAIL: clerkEmail });
    writeRepoFile(dir, 'c.txt', 'c\n');
    const advocate = 'advocate' + at + 'example.com';
    const byAdvocate = commitAll(dir, 'advocate address', { GIT_AUTHOR_EMAIL: advocate, GIT_COMMITTER_EMAIL: advocate });
    writeRepoFile(dir, 'd.txt', 'd\n');
    const fine = commitAll(dir, 'noreply addresses', {
      GIT_AUTHOR_EMAIL: noreplyAnthropic,
      GIT_COMMITTER_EMAIL: noreplyGithub,
    });

    const history = runCli(dir, ['--history', base]);
    expect(history.status).toBe(1);
    const out = history.stdout + history.stderr;
    for (const commit of [byAuthor, byCommitter, byAdvocate]) {
      expect(history.stdout).toMatch(new RegExp(`commit_email \\(commit ${escapeRegExp(shortOf(dir, commit))}\\)$`, 'm'));
    }
    expect(history.stdout).not.toContain(`(commit ${shortOf(dir, fine)})`);
    for (const address of [otherEmail, clerkEmail, advocate]) {
      expect(out).not.toContain(address);
    }
    for (const line of linesMatching(history.stdout, /commit_email/)) {
      expect(line).not.toContain(at);
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}, 60_000);
