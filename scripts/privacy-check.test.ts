import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { performance } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';
import { beforeAll, expect, test } from 'vitest';

// Third round (briefs/priv5-tests.md) on top of the second-round suite.
//
// Notes for the coder on the "looks like words" rule (decided change 2),
// checked by hand against every example below:
//  - As written, 'arziDraftsStorage2026' (a must-pass example) fails: after the
//    split its last part is 'Storage2026', which mixes letters and digits in
//    neither the v1 nor the 2026a style. Adjusted rule: a part made of a word
//    (3 or more letters with a vowel) directly followed by a number of up to 4
//    digits, optionally plus one letter, is split into the word and the number
//    ('Storage2026' -> 'Storage' + '2026'; also 'Court2026x', 'Shade500',
//    'Regular2' from the kept second-round cases). A part such as 'Xk29' (no
//    word before the digits) is not split and still fails.
//  - Empty parts (the leading '/' of '/drafts/list') are ignored.
//  - "A short known part of up to 3 letters" is read as any letters-only part
//    of up to 3 letters ('id', 'by', 'v'); the half-of-the-letters condition
//    keeps random camel case ('xQvZkTb...') out. Every must-be-found example
//    also fails under the stricter reading (a fixed list of known parts).
//  - Vowels are a e i o u; no example depends on y.
// looksLikeWordsReference() implements the rule with these adjustments and is
// checked against both lists, so a wrong example fails there first.
//
// Old cases changed: 'KEY with three dashes', 'TOKEN with three underscores'
// and 'KEY of digits only' were "not flagged"; under the word rule they do not
// look like words and change 2 asks for three - or _ signs to be found, so
// they moved to the found list.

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
  extraEnv: Record<string, string> = {},
): { status: number | null; stdout: string; stderr: string } {
  const result = spawnSync(process.execPath, [scriptPath, ...args], {
    cwd,
    encoding: 'utf8',
    env: gitEnv(extraEnv),
    maxBuffer: 64 * 1024 * 1024,
    // A scan that blocks (on a FIFO, say) fails the test instead of hanging it.
    timeout: 120_000,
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
  // Third round: JWT parts without a length limit, and the assignment scanner.
  { name: 'one long JWT-like token', prefix: jwtStart, unit: 'Ab1_' },
  { name: 'long JWT-like parts', prefix: '', unit: jwtStart + 'Ab1_'.repeat(2_000) + '.' },
  { name: 'JWT-like parts of two', prefix: '', unit: jwtStart + 'Ab.' + jwtStart + 'Cd.' },
  { name: 'compact nested objects', prefix: '', unit: `{a:{${kwLower.p}:'x'},` },
  { name: 'repeated case labels', prefix: '', unit: "case 'a':" },
  { name: 'repeated empty assignments', prefix: '', unit: `E_${kw.k}=\n` },
  { name: 'repeated colons and newlines', prefix: '', unit: `env:\n  A_${kw.t}:` },
  { name: 'a name then indentation before a quoted value', prefix: `API_${kw.k} =\n`, unit: ' ' },
  { name: 'repeated names after one open quote', prefix: `${kwLower.p}: '`, unit: `${kwLower.t}= ` },
  { name: 'one long quoted value', prefix: `${kwLower.p}: '`, unit: 'Ab1/' },
  { name: 'repeated quoted names', prefix: '', unit: `"${kwLower.p}":"` },
  { name: 'repeated unterminated quotes', prefix: '', unit: `${kwLower.s}='x\n` },
];

/** A fixed amount of plain work, to tell a slow scanner from a busy machine. */
function baselineMs(): number {
  const start = performance.now();
  const hash = createHash('sha256');
  const block = Buffer.alloc(1 << 20, 7);
  for (let i = 0; i < 16; i += 1) hash.update(block);
  hash.digest();
  return performance.now() - start;
}

let idleBaseline = Number.POSITIVE_INFINITY;

beforeAll(() => {
  for (let run = 0; run < 3; run += 1) idleBaseline = Math.min(idleBaseline, baselineMs());
});

function timeOnce(run: () => unknown): number {
  const start = performance.now();
  run();
  return performance.now() - start;
}

function median(values: readonly number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)]!;
}

/**
 * Decided change 10: 1 second at 200,000 characters, 3 seconds when CI is set
 * or the first run was slow because the machine is busy (the fixed baseline
 * work now takes clearly longer than it did when the suite started).
 */
function limitMs(firstRunMs: number): number {
  if (process.env.CI) return 3_000;
  if (firstRunMs >= 1_000 && baselineMs() > 1.5 * idleBaseline) return 3_000;
  return 1_000;
}

/** Median of three runs for the 200,000 case; the doubled input may take 4x. */
function expectLinearAndFast(scan: (text: string) => unknown, small: string, large: string): void {
  const first = timeOnce(() => scan(small));
  const limit = limitMs(first);
  const smallMedian = median([first, timeOnce(() => scan(small)), timeOnce(() => scan(small))]);
  expect(smallMedian).toBeLessThan(limit);
  const largeMedian = median([0, 1, 2].map(() => timeOnce(() => scan(large))));
  // The small absolute slack absorbs timer noise when both take milliseconds.
  expect(largeMedian).toBeLessThan(4 * smallMedian + 40);
}

for (const { name, prefix, unit } of hostileLines) {
  test(`scans 200,000 characters of ${name} in under 1 second, linearly`, () => {
    const small = hostile(prefix, unit, 200_000);
    const large = hostile(prefix, unit, 400_000);
    expect(small).toHaveLength(200_000);
    expect(large).toHaveLength(400_000);
    expectLinearAndFast((text) => scanText('docs/long.txt', text, []), small, large);
  }, 120_000);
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

test('api_key flagged: JSON Web Token with parts of any length (change 3)', () => {
  for (const length of [401, 2_000, 20_000]) {
    const token = [jwtStart + 'hbGci' + 'Q'.repeat(length), jwtStart + 'zdWIi' + 'R'.repeat(length), 'c2ln' + 'S'.repeat(length)].join('.');
    expect([length, rulesOf('docs/setup.md', `token ${token} here`)]).toEqual([length, expect.arrayContaining(['api_key'])]);
  }
});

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
  // Moved from the not-flagged list: they do not look like words (change 2).
  { name: 'KEY with three dashes', path: 'src/config.ts', text: `const API_${kw.k} = '` + 'Xk29-vB7v-B7vB-7vB7vB7' + "';" },
  { name: 'TOKEN with three underscores', path: 'src/config.ts', text: `const API_${kw.t} = '` + 'Xk29_vB7v_B7vB_7vB7vB7' + "';" },
  { name: 'KEY of digits only', path: 'deploy/settings.txt', text: `API_${kw.k}=` + '1234567890'.repeat(3) },
  { name: 'PASSPHRASE name, stricter like PASSWORD', path: 'deploy/settings.txt', text: `DB_PASS${'PHRASE'}=${passwordValue}` },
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

// Third round (decided change 2): random shapes that must be found for KEY,
// TOKEN, SECRET and PASSWORD names, quoted and unquoted. A finding is either
// secret_assignment or, where the value happens to match a key format, api_key.
const newRandomShapes: ReadonlyArray<{ name: string; value: string }> = [
  { name: 'base64 of 40 characters with slashes', value: 'kQ7v' + '/Zp2Xw9+Lr4T' + '/mB8nYc3Hd6Fs1Jg' + '/Ue5Ra0W' },
  { name: 'a single run of digits', value: 'qXvTzKpWbRnM' + '48213957' + 'hJdLc' },
  { name: 'mixed case without digits', value: 'xQvZkTbW' + 'nRpLmJhGfDsCyK' },
  { name: 'three dashes', value: 'r5Tz-8KqW' + '-3nVb-6Ym1Jx' },
  { name: 'three underscores', value: 'Hq4v_T8nB' + '_x2Lc_9Pd7Wy' },
  { name: 'dashes and underscores', value: 'k3J9-x7Q2' + '_pW8m-4N1zR6' },
  { name: 'lower-case letters without vowels', value: 'qzxwvtkrmb' + 'plndfghjcswx' },
  { name: 'lower-case letters without sense', value: 'mxkqtbzrwpla' + 'ovjhndgfscrq' },
  { name: 'lower-case hex of 40', value: '9f86d081884c' + '7d659a2feaa0' + 'c55ad015a3bf' + '4f1b' },
  { name: 'upper-case hex', value: 'A3F9C2E7' + 'B1D4086F' + '5E2C9A71' },
  { name: 'mixed case and digits, dotted', value: 'q8Zr2Lm5' + '.Tn9Wb4Hc7Jd1' },
  { name: 'words glued to random parts', value: 'draft' + 'Q7xZ9kW2pR4vM8' },
  { name: 'camel case with digit runs', value: 'aB3cD9eF2' + 'gH7iJ4kL8mN' },
];

const newRandomShapeNames: ReadonlyArray<{ name: string; path: string; build: (value: string) => string }> = [
  { name: 'KEY unquoted', path: 'deploy/settings.txt', build: (value) => `API_${kw.k}=${value}` },
  { name: 'KEY quoted', path: 'src/config.ts', build: (value) => `const c = { session${kwCamel.k}: "${value}" };` },
  { name: 'TOKEN unquoted', path: 'deploy/settings.txt', build: (value) => `ACCESS_${kw.t}=${value}` },
  { name: 'TOKEN quoted', path: 'src/config.ts', build: (value) => `const ACCESS_${kw.t} = '${value}';` },
  { name: 'SECRET unquoted', path: 'deploy/settings.txt', build: (value) => `CLIENT_${kw.s}=${value}` },
  { name: 'SECRET quoted', path: 'src/config.ts', build: (value) => `const CLIENT_${kw.s} = \`${value}\`;` },
  { name: 'PASSWORD unquoted', path: 'deploy/settings.txt', build: (value) => `export DB_${kw.p}=${value}` },
  { name: 'PASSWORD quoted', path: 'src/config.ts', build: (value) => `db${kwCamel.p}: '${value}'` },
];

test('the new random shapes: at least 12, with the kinds change 2 names', () => {
  expect(newRandomShapes.length).toBeGreaterThanOrEqual(12);
  const base64 = newRandomShapes.find((shape) => shape.name.startsWith('base64'))!.value;
  expect(base64).toHaveLength(40);
  expect(base64).toMatch(/^[A-Za-z0-9+/]+$/);
  expect(base64.split('/').length).toBeGreaterThan(2);
  const digitRuns = newRandomShapes.find((shape) => shape.name === 'a single run of digits')!.value.match(/\d+/g);
  expect(digitRuns).toHaveLength(1);
  expect(newRandomShapes.find((shape) => shape.name === 'mixed case without digits')!.value).toMatch(/^(?=.*[a-z])(?=.*[A-Z])[A-Za-z]+$/);
  expect(newRandomShapes.find((shape) => shape.name === 'lower-case letters without sense')!.value).toMatch(/^[a-z]+$/);
  expect(newRandomShapes.find((shape) => shape.name === 'lower-case hex of 40')!.value).toMatch(/^[0-9a-f]{40}$/);
  for (const name of ['three dashes', 'three underscores']) {
    expect(newRandomShapes.find((shape) => shape.name === name)!.value.replace(/[^-_]/g, '')).toHaveLength(3);
  }
  for (const { value } of [...randomShapes, ...newRandomShapes]) {
    expect(value.length).toBeGreaterThanOrEqual(18);
  }
});

for (const { name, value } of newRandomShapes) {
  for (const builder of newRandomShapeNames) {
    test(`random shape found: ${name}, ${builder.name}`, () => {
      const rules = rulesOf(builder.path, builder.build(value));
      expect(rules.some((rule) => rule === 'secret_assignment' || rule === 'api_key')).toBe(true);
    });
  }
}

/** The "looks like words" rule of change 2 with the adjustments in the header. */
function looksLikeWordsReference(value: string, isKnownShort: (part: string) => boolean = () => true): boolean {
  const parts = value
    .split(/[-_./:]/)
    .flatMap((part) => part.split(/(?<=[a-z])(?=[A-Z])/))
    .flatMap((part) => {
      const glued = /^([A-Za-z]{3,})(\d{1,4}[A-Za-z]?)$/.exec(part);
      return glued !== null && /[aeiou]/i.test(glued[1]!) ? [glued[1]!, glued[2]!] : [part];
    })
    .filter((part) => part.length > 0);
  if (parts.length === 0) return false;
  let letters = 0;
  let wordLetters = 0;
  for (const part of parts) {
    letters += part.replace(/[^A-Za-z]/g, '').length;
    if (/^[A-Za-z]+$/.test(part)) {
      const vowel = /[aeiou]/i.test(part);
      const word = vowel && !/[^aeiou]{5}/i.test(part);
      if (!word && !(part.length <= 3 && isKnownShort(part))) return false;
      if (word && part.length >= 3) wordLetters += part.length;
    } else if (!/^(\d{1,4}|[A-Za-z]\d{1,4}|\d{1,4}[A-Za-z])$/.test(part)) {
      return false;
    }
  }
  return wordLetters * 2 >= letters;
}

const strictKnownShort = (part: string): boolean => ['id', 'by', 'v', 'db', 'api', 'url', 'ui'].includes(part.toLowerCase());

// Decided change 2: values that look like words pass for KEY and TOKEN names.
const wordLikeValues: readonly string[] = [
  'section-heading-2026a',
  'arziDraftsStorage2026',
  'matter-2026-01',
  'arzi-device-id',
  '/drafts/list',
  'drafts/list/open',
  'user.profile.name',
  'theme-color-primary-500',
];

// Second-round KEY and TOKEN values kept as must-pass; they now pass by the word rule.
const keptWordLikeValues: readonly string[] = [
  'arzi-drafts-store-v1',
  'matter-local-0001',
  'matters/list/byCourt2026x',
  'mattersListByCourt2026',
  'space-inset-large-2026',
  'colorPrimaryShade500',
  'fonts/noto-sans/Regular2',
  'abcdefghij'.repeat(3),
];

test('the reference reading of the word rule agrees with every example', () => {
  for (const value of [...wordLikeValues, ...keptWordLikeValues]) {
    expect([value, looksLikeWordsReference(value)]).toEqual([value, true]);
  }
  for (const { value } of [...randomShapes, ...newRandomShapes]) {
    expect([value, looksLikeWordsReference(value)]).toEqual([value, false]);
    expect([value, looksLikeWordsReference(value, strictKnownShort)]).toEqual([value, false]);
  }
  for (const value of ['Xk29-vB7v-B7vB-7vB7vB7', 'Xk29_vB7v_B7vB_7vB7vB7', '1234567890'.repeat(3), literalValue]) {
    expect([value, looksLikeWordsReference(value)]).toEqual([value, false]);
  }
});

const wordLikeBuilders: ReadonlyArray<{ path: string; build: (value: string) => string }> = [
  { path: 'apps/web/src/i18n.ts', build: (value) => `const HEADING_${kw.k} = '${value}';` },
  { path: 'apps/web/src/query.ts', build: (value) => `query${kwCamel.k}: "${value}",` },
  { path: 'apps/web/src/theme.ts', build: (value) => `const SPACING_${kw.t} = '${value}';` },
  { path: 'apps/web/src/theme.ts', build: (value) => `color${kwCamel.t}: \`${value}\`,` },
  { path: 'config/app.json', build: (value) => `{ "device${kwCamel.k}": "${value}" }` },
];

for (const value of wordLikeValues) {
  test(`looks like words, no finding for a quoted KEY or TOKEN value: ${value}`, () => {
    for (const { path, build } of wordLikeBuilders) {
      const rules = rulesOf(path, build(value));
      expect(rules).not.toContain('secret_assignment');
      expect(rules).not.toContain('api_key');
    }
  });
}

test('PASSWORD and SECRET names keep the stricter treatment: short random values are found', () => {
  const short = 'q8Zr2Lm5' + 'Tn';
  expect(rulesOf('deploy/settings.txt', `DB_${kw.p}=${short}`)).toContain('secret_assignment');
  expect(rulesOf('src/config.ts', `const CLIENT_${kw.s} = '${short}';`)).toContain('secret_assignment');
  expect(rulesOf('deploy/settings.txt', `DB_PASS${'PHRASE'}=${short}`)).toContain('secret_assignment');
  // Too short for a KEY or TOKEN, as before.
  expect(rulesOf('deploy/settings.txt', `API_${kw.k}=${short}`)).not.toContain('secret_assignment');
});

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

// --- the assignment scanner (third round, decided change 5) ------------------

const rnd = 'q8Zr2Lm5' + 'Tn9Wb4Hc7Jd1';

const scannerFound: ReadonlyArray<{ name: string; path: string; text: string; line: number | null }> = [
  { name: 'YAML env: then an indented assignment', path: 'deploy/app.yaml', text: `env:\n  API_${kw.t}: ${rnd}\n`, line: 2 },
  { name: 'GitHub Actions env: then a quoted value', path: '.github/workflows/deploy.yml', text: `jobs:\n  ci:\n    env:\n      CLIENT_${kw.s}: '${rnd}'\n`, line: 4 },
  { name: 'docker-compose environment: then a mapping', path: 'docker-compose.yml', text: `services:\n  relay:\n    environment:\n      DB_${kw.p}: ${passwordValue}\n`, line: 4 },
  { name: 'docker-compose environment: then a list item', path: 'docker-compose.yml', text: `services:\n  relay:\n    environment:\n      - DB_${kw.p}=${passwordValue}\n`, line: 4 },
  { name: "case 'a': then an assignment on the same line", path: 'src/pick.ts', text: `switch (k) {\n  case 'a': ${kwLower.s} = '${rnd}'; break;\n}\n`, line: 2 },
  { name: "case 'a': then an assignment on the next line", path: 'src/pick.ts', text: `switch (k) {\n  case 'a':\n    api${kwCamel.t} = '${rnd}';\n}\n`, line: 3 },
  { name: 'an empty KEY= line then another assignment', path: 'deploy/settings.txt', text: `EMPTY_${kw.k}=\nDB_${kw.p}=${passwordValue}\n`, line: 2 },
  { name: 'an empty KEY: line then a YAML assignment', path: 'deploy/app.yaml', text: `EMPTY_${kw.k}:\nCLIENT_${kw.s}: ${rnd}\n`, line: 2 },
  { name: 'nested compact object', path: 'src/config.ts', text: `const cfg={auth:{${kwLower.p}:'${rnd}'}};`, line: 1 },
  { name: 'deeper compact object', path: 'src/config.ts', text: `const cfg={a:{b:{c:{api${kwCamel.k}:"${rnd}"}}}};`, line: 1 },
  { name: 'compact JSON', path: 'config/app.json', text: `{"auth":{"${kwLower.t}":"${rnd}"}}`, line: 1 },
  { name: 'quoted value after 40 spaces on the next line', path: 'src/config.ts', text: `const API_${kw.k} =\n${' '.repeat(40)}'${rnd}';\n`, line: null },
  { name: 'quoted value after 20 tabs on the next line', path: 'src/config.ts', text: `const CLIENT_${kw.s} =\n${'\t'.repeat(20)}"${rnd}";\n`, line: null },
  { name: 'quoted value after 500 spaces on the next line', path: 'config/app.yaml', text: `auth-${kwLower.t}:\n${' '.repeat(500)}'${rnd}'\n`, line: null },
];

for (const { name, path, text, line } of scannerFound) {
  test(`secret_assignment found by the scanner: ${name}`, () => {
    const lines = scanText(path, text, [])
      .filter((f) => f.rule === 'secret_assignment')
      .map((f) => f.line);
    expect(lines.length).toBeGreaterThan(0);
    if (line !== null) {
      expect(lines).toContain(line);
    } else {
      for (const found of lines) expect([1, 2]).toContain(found);
    }
  });
}

test('an empty assignment line is not itself a finding', () => {
  const findings = scanText('deploy/settings.txt', `EMPTY_${kw.k}=\nDB_${kw.p}=${passwordValue}\n`, []);
  expect(findings).not.toContainEqual({ path: 'deploy/settings.txt', line: 1, rule: 'secret_assignment' });
});

const compactSlots: ReadonlyArray<(value: string) => string> = [
  (value) => `auth:{${kwLower.p}:'${value}'}`,
  (value) => `api:{${kwLower.t}:'${value}'}`,
  (value) => `db:{${kwLower.s}:"${value}"}`,
  (value) => `c:{session${kwCamel.k}:\`${value}\`}`,
];

test('several secrets on one line: each one is judged on its own', () => {
  const placeholder = '<placeholder>';
  const line = (real: number): string =>
    `const cfg={${compactSlots.map((slot, index) => slot(index === real ? rnd : placeholder)).join(',')}};`;
  expect(rulesOf('src/config.ts', line(-1))).not.toContain('secret_assignment');
  for (let real = 0; real < compactSlots.length; real += 1) {
    expect([real, rulesOf('src/config.ts', line(real))]).toEqual([real, expect.arrayContaining(['secret_assignment'])]);
  }
  const text = [line(0), line(1), line(2), line(3)].join('\n') + '\n';
  const lines = scanText('src/config.ts', text, [])
    .filter((f) => f.rule === 'secret_assignment')
    .map((f) => f.line);
  expect([...new Set(lines)].sort()).toEqual([1, 2, 3, 4]);
});

test('a value on the next line counts only when it starts with a quote', () => {
  for (const text of [
    `API_${kw.t}=\n${rnd}\n`,
    `const c = {\n  api${kwCamel.t}:\n    ${rnd},\n};\n`,
    `CLIENT_${kw.s}:\n  ${rnd}\n`,
  ]) {
    expect([text, rulesOf('deploy/settings.txt', text)]).toEqual([text, expect.not.arrayContaining(['secret_assignment'])]);
  }
});

test('quoted values have no 300 character limit; long ones are judged on their first 8,192', () => {
  for (const length of [301, 1_000, 8_192, 20_000]) {
    const value = rnd.repeat(Math.ceil(length / rnd.length)).slice(0, length);
    for (const text of [
      `const DB_${kw.p} = '${value}';`,
      `const API_${kw.k} = "${value}";`,
      `{ "access${kwCamel.t}": "${value}" }`,
    ]) {
      expect([length, rulesOf('src/config.ts', text)]).toEqual([length, expect.arrayContaining(['secret_assignment'])]);
    }
  }
  // Without a closing quote the value is read to the end of the line.
  const open = scanText('src/config.ts', `const DB_${kw.p} = '${rnd}\nnext line\n`, []);
  expect(open).toContainEqual({ path: 'src/config.ts', line: 1, rule: 'secret_assignment' });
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

test('an .env file with only Vite settings is public by construction, and its content is still scanned', () => {
  const path = 'apps/web/.env.production';
  // A VITE_ value is inlined into the browser bundle, so it can never be a secret.
  expect(rulesOf(path, 'VITE_RELAY_URL=https://relay.example.com\n')).toEqual([]);
  expect(rulesOf(path, '# a comment\n\nVITE_RELAY_URL=https://relay.example.com\nVITE_TITLE="Arzi"\n')).toEqual([]);
  expect(rulesOf('apps/web/.env.production.local', 'VITE_A=1\n')).toEqual([]);

  // One setting that is not a Vite setting, and the file is a secret file again.
  expect(rulesOf(path, 'VITE_RELAY_URL=https://relay.example.com\nGOOGLE_CLIENT_SECRET=abc\n')).toContain('secret_file');
  expect(rulesOf(path, 'STRIPE=abcdef\n')).toContain('secret_file');
  expect(rulesOf(path, 'VITE_lower_case=1\n')).toContain('secret_file');
  // A file with no setting at all proves nothing, so it stays refused.
  expect(rulesOf(path, '')).toContain('secret_file');
  expect(rulesOf(path, '# only a comment\n')).toContain('secret_file');
  // A .dev.vars file is never public build settings, whatever it holds.
  expect(rulesOf('apps/relay/.dev.vars', 'VITE_A=1\n')).toContain('secret_file');

  // The value itself is scanned like any other text.
  expect(rulesOf(path, `VITE_NOTES="write to ${otherEmail}"\n`)).toContain('email');
  expect(rulesOf(path, `VITE_KEY=${anthropicKey}\n`)).toContain('api_key');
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
    'apps/web/public/anim.gif',
    'apps/web/public/img/hero.avif',
    'apps/web/public/favicon.ico',
    'apps/web/public/FAVICON.ICO',
    'apps/web/public/logo.svg',
    'apps/web/public/fonts/Inter.woff',
    'apps/web/public/fonts/Inter.woff2',
    'apps/web/public/fonts/INTER.WOFF2',
    'apps/web/public/icon.png',
    'apps/web/public/img/hero.webp',
    'apps/web/public/photo.jpg',
    'apps/web/public/photo.jpeg',
    'apps/web/public/ICON.PNG',
  ]) {
    expect(rulesOf(path, '')).not.toContain('binary_document');
  }
});

test('apps/web/public/: images and fonts pass, key material does not (change 9)', () => {
  for (const path of ['apps/web/public/favicon.ico', 'apps/web/public/fonts/Inter.woff2', 'apps/web/public/anim.gif']) {
    // Binary bytes in an image or font are not a text file with NUL bytes.
    expect([path, scanText(path, '\u0000\u0001\u0002\u0000', [])]).toEqual([path, []]);
  }
  for (const path of ['apps/web/public/certs/app.p12', 'apps/web/public/server.pem', 'apps/web/public/release.keystore']) {
    expect(rulesOf(path, '')).toContain('secret_file');
  }
  // An .svg is text: its content is scanned.
  expect(rulesOf('apps/web/public/logo.svg', `<svg><title>${otherEmail}</title></svg>`)).toContain('email');
  expect(rulesOf('apps/web/public/logo.svg', '<svg><title>Arzi</title></svg>')).toEqual([]);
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
  // Third round, decided change 8.
  { name: 'narrow no-break spaces', run: '\u202f' },
  { name: 'thin spaces', run: '\u2009' },
  { name: 'thin, narrow and plain spaces', run: '\u2009 \u202f' },
];

test('secret_assignment flagged: a password that only starts like a template', () => {
  for (const start of ['$', '(', '[', '{']) {
    const value = [start, 'M7q4', '!rZ9', 'w2Vk8'].join('');
    expect(scanText('src/a.ts', `const password = '${value}'\n`, [])).toContainEqual({ path: 'src/a.ts', line: 1, rule: 'secret_assignment' });
  }
  for (const value of ['${' + 'DB_PASSWORD}', '$(' + 'cat file)', '{{ ' + 'password }}', '$' + 'DB_PASSWORD']) {
    expect(scanText('src/a.ts', `const password = '${value}'\n`, [])).toEqual([]);
  }
});

test('citation flagged: the compact form without spaces', () => {
  for (const text of [`[${Y}]${N}SCR${N}`, `See [${Y}]${N}SCR${N}, para 9.`]) {
    expect(scanText('docs/notes.md', `intro\n${text}\n`, [])).toContainEqual({ path: 'docs/notes.md', line: 2, rule: 'citation' });
  }
});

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

// --- allow-list, third round (decided change 6) -------------------------------

test('loadAllowList: only a plain array of entries; other shapes and unknown fields are refused', () => {
  const dir = mkdtempSync(join(tmpdir(), 'arzi-allow-'));
  const file = join(dir, 'privacy-allow.json');
  const write = (value: unknown): void => writeFileSync(file, JSON.stringify(value));
  const good: AllowEntry = { path: 'docs/notes.md', rule: 'citation', source: 'recorded', match: citation };
  try {
    write([good]);
    expect(loadAllowList(file)).toEqual([good]);
    write([]);
    expect(loadAllowList(file)).toEqual([]);
    for (const shape of [
      {},
      { entries: [good] },
      good,
      null,
      'text',
      42,
      true,
      [good, 'x'],
      [good, null],
      [good, 7],
      [[good]],
      [{ ...good, note: 'extra' }],
      [{ ...good, comment: 'extra' }],
      [{ ...good, Match: citation }],
    ]) {
      write(shape);
      expect(() => loadAllowList(file), JSON.stringify(shape)).toThrow();
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('loadAllowList: error messages never quote the file content', () => {
  const dir = mkdtempSync(join(tmpdir(), 'arzi-allow-'));
  const file = join(dir, 'privacy-allow.json');
  const marker = 'Qz9' + 'vKmarker';
  const broken: string[] = [
    `[{"path":"docs/x.md","rule":"email","source":"${otherEmail} ${marker}","match":"${clerkEmail}"`,
    `[{ ${marker} }]`,
    `${marker}`,
    JSON.stringify({ note: `${marker} ${otherEmail}` }),
    JSON.stringify([{ path: 'docs/x.md', rule: 'email', source: 'recorded', match: clerkEmail, note: marker }]),
    JSON.stringify([{ path: 'docs/x.md', rule: `zz_${marker}`, source: 'recorded', match: clerkEmail }]),
    JSON.stringify([{ path: 'docs/x.md', rule: 'citation', source: 'recorded', match: marker.slice(0, 5) }]),
  ];
  try {
    for (const text of broken) {
      writeFileSync(file, text);
      let message = '';
      try {
        loadAllowList(file);
      } catch (error) {
        message = error instanceof Error ? `${error.message}\n${error.stack ?? ''}` : String(error);
      }
      expect(message.length, text).toBeGreaterThan(0);
      for (const secret of [marker, marker.slice(0, 5), otherEmail, clerkEmail]) {
        expect(message.includes(secret), `${text} -> ${message}`).toBe(false);
      }
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('allow-list entries are looked up in a map: 5,000 entries and a 200,000 character line stay fast', () => {
  const path = 'docs/long.txt';
  const address = (index: number): string => `user${String(index).padStart(5, '0')}` + at + 'example.org';
  const entries: AllowEntry[] = Array.from({ length: 5_000 }, (_, index) => ({
    path,
    rule: 'email',
    source: 'recorded',
    match: address(index),
  }));
  const allowedLine = (count: number): string =>
    Array.from({ length: count }, (_, index) => address(index % 5_000)).join(' ');
  const small = allowedLine(10_000);
  const large = allowedLine(20_000);
  expect(small.length).toBeGreaterThanOrEqual(200_000);
  // Every address is recorded: nothing is reported.
  expect(scanText(path, small, entries)).toEqual([]);
  // One address more is reported.
  expect(rulesOf(path, `${small} ${address(5_000)}`, entries)).toContain('email');
  expectLinearAndFast((text) => scanText(path, text, entries), small, large);
}, 120_000);

test('a quoted name: the assignment as it stands clears it, with or without the opening quote', () => {
  const path = 'config/app.json';
  const name = `db${kwCamel.p}`;
  for (const [text, assignment] of [
    [`{ "${name}": "${rnd}" }`, `"${name}": "${rnd}"`],
    [`{"${kwLower.p}":"${rnd}"}`, `"${kwLower.p}":"${rnd}"`],
  ] as const) {
    expect(rulesOf(path, text)).toContain('secret_assignment');
    const entry: AllowEntry = { path, rule: 'secret_assignment', source: 'recorded', match: assignment };
    expect(rulesOf(path, text, [entry])).not.toContain('secret_assignment');
    expect(rulesOf(path, text, [{ ...entry, match: assignment.slice(1) }])).not.toContain('secret_assignment');
    // Not the bare value, nor a changed spelling.
    expect(rulesOf(path, text, [{ ...entry, match: rnd }])).toContain('secret_assignment');
    expect(rulesOf(path, text, [{ ...entry, match: assignment.replace(/"/g, '') }])).toContain('secret_assignment');
  }
});

test('scanText stays pure: the same answer twice, frozen entries untouched', () => {
  const allow = Object.freeze([
    Object.freeze({ path: 'docs/notes.md', rule: 'citation', source: 'recorded', match: citation }),
  ]) as readonly AllowEntry[];
  const text = `See ${citation}.\nCall ${phone}\n`;
  const first = scanText('docs/notes.md', text, allow);
  expect(scanText('docs/notes.md', text, allow)).toEqual(first);
  expect(first).toEqual([{ path: 'docs/notes.md', line: 2, rule: 'phone' }]);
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
  // Third round, decided change 2: a password made of real words passes.
  expect(header).toMatch(/password[^.]{0,120}(real |dictionary |plain )?words|words[^.]{0,120}password/i);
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

// --- third round: CLI ---------------------------------------------------------

test('CLI: a broken allow-list fails without quoting its content', () => {
  const dir = initRepo();
  try {
    writeRepoFile(dir, 'README.md', '# Repo\n');
    const marker = 'Qz9' + 'vKmarker';
    for (const text of [
      `[{"path":"README.md","rule":"email","source":"${marker}","match":"${clerkEmail}"`,
      JSON.stringify({ entries: [{ path: 'README.md', rule: 'email', source: marker, match: clerkEmail }] }),
      JSON.stringify([{ path: 'README.md', rule: 'email', source: 'recorded', match: clerkEmail, note: marker }]),
    ]) {
      writeRepoFile(dir, 'scripts/privacy-allow.json', text);
      runGit(dir, ['add', '-A']);
      const result = runCli(dir);
      expect(result.status).toBe(1);
      expect(result.stdout).not.toContain('privacy: 0 findings');
      const out = result.stdout + result.stderr;
      expect(out).not.toContain(marker);
      expect(out).not.toContain(clerkEmail);
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}, 60_000);

test('CLI: allow-list masking follows the parsed place of each match, not equal text', () => {
  const dir = initRepo();
  try {
    writeRepoFile(dir, 'README.md', '# Repo\n');
    writeRepoFile(dir, 'docs/notes.md', `See ${citation}.\n`);
    const entries: AllowEntry[] = [
      { path: 'docs/notes.md', rule: 'citation', source: 'recorded', match: citation },
      // The same text as a whole source value: it is scanned.
      { path: 'docs/contact.md', rule: 'email', source: citation, match: clerkEmail },
    ];
    // Pretty: the source line is reported, the match lines are not.
    const pretty = JSON.stringify(entries, null, 2) + '\n';
    writeRepoFile(dir, 'scripts/privacy-allow.json', pretty);
    runGit(dir, ['add', '-A']);
    const first = runCli(dir);
    expect(first.status).toBe(1);
    const sourceLine = pretty.split('\n').findIndex((line) => line.includes('"source"') && line.includes('SCC')) + 1;
    expect(sourceLine).toBeGreaterThan(0);
    expect(first.stdout).toContain(`scripts/privacy-allow.json:${sourceLine} citation`);
    expect(first.stdout).not.toMatch(/^scripts\/privacy-allow\.json:\d+ email$/m);
    expect(first.stdout).not.toMatch(/^docs\/notes\.md:/m);

    // Compact, everything on one line: still only the match values are blanked.
    writeRepoFile(dir, 'scripts/privacy-allow.json', JSON.stringify(entries));
    runGit(dir, ['add', '-A']);
    const compact = runCli(dir);
    expect(compact.status).toBe(1);
    expect(compact.stdout).toContain('scripts/privacy-allow.json:1 citation');
    expect(compact.stdout).not.toContain('scripts/privacy-allow.json:1 email');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}, 60_000);

test('CLI --history fails in a shallow clone and says to fetch the full history', () => {
  const dir = initRepo();
  const parent = mkdtempSync(join(tmpdir(), 'arzi-shallow-'));
  try {
    writeRepoFile(dir, 'README.md', '# Repo\n');
    commitAll(dir, 'one');
    writeRepoFile(dir, 'a.txt', 'a\n');
    commitAll(dir, 'two');
    writeRepoFile(dir, 'b.txt', 'b\n');
    commitAll(dir, 'three');
    const shallow = join(parent, 'shallow');
    runGit(parent, ['clone', '-q', '--depth', '1', `file://${dir}`, shallow]);
    expect(runGit(shallow, ['rev-parse', '--is-shallow-repository'])).toBe('true');

    for (const args of [['--history', 'all'], ['--history', '0'.repeat(40)], ['--history', 'HEAD~1']]) {
      const result = runCli(shallow, args);
      expect(result.status).toBe(1);
      expect(result.stdout).not.toContain('privacy: 0 findings');
      expect(result.stdout + result.stderr).toMatch(/shallow|full history|unshallow|fetch-depth/i);
      expect(result.stdout + result.stderr).toMatch(/fetch/i);
    }
    // The tree scan still works in a shallow clone.
    expect(runCli(shallow).status).toBe(0);
  } finally {
    rmSync(dir, { recursive: true, force: true });
    rmSync(parent, { recursive: true, force: true });
  }
}, 60_000);

test('CLI: a symbolic link is never followed; its target text is scanned', () => {
  const dir = initRepo();
  const outside = mkdtempSync(join(tmpdir(), 'arzi-outside-'));
  try {
    writeRepoFile(dir, 'README.md', '# Repo\n');
    writeRepoFile(dir, 'notes.txt', `first line\nCall ${phone}\n`);
    writeFileSync(join(outside, 'private.txt'), `first line\nCall ${phone}\nWrite to ${clerkEmail}\n`);
    mkdirSync(join(dir, 'docs'), { recursive: true });
    symlinkSync('../notes.txt', join(dir, 'docs', 'inside.txt'));
    symlinkSync(join(outside, 'private.txt'), join(dir, 'docs', 'outside.txt'));
    symlinkSync(otherEmail, join(dir, 'docs', 'mail-link'));
    symlinkSync('..', join(dir, 'docs', 'up'));
    runGit(dir, ['add', '-A']);

    const result = runCli(dir);
    expect(result.status).toBe(1);
    const out = result.stdout;
    expect(out).toContain('notes.txt:2 phone');
    expect(out).toMatch(/^docs\/mail-link:1 email$/m);
    expect(out).not.toMatch(/^docs\/inside\.txt:\d+ phone/m);
    expect(out).not.toMatch(/^docs\/outside\.txt:\d+ (phone|email)/m);
    expect(out).not.toMatch(/^docs\/up\//m);
    expect(linesMatching(out, / phone$/)).toEqual(['notes.txt:2 phone']);
    expect(out).not.toMatch(/unscannable/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
    rmSync(outside, { recursive: true, force: true });
  }
}, 60_000);

test('CLI: a tracked path that is neither a file nor a link is unscannable', () => {
  const dir = initRepo();
  try {
    writeRepoFile(dir, 'README.md', '# Repo\n');
    writeRepoFile(dir, 'docs/pipe', 'placeholder\n');
    runGit(dir, ['add', '-A']);
    rmSync(join(dir, 'docs', 'pipe'));
    const fifo = spawnSync('mkfifo', [join(dir, 'docs', 'pipe')]);
    expect(fifo.status).toBe(0);

    const result = runCli(dir);
    expect(result.status).toBe(1);
    expect(result.stdout).toMatch(/^docs\/pipe:\d+ unscannable$/m);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}, 60_000);

test('CLI: a tracked file missing or unreadable in the working copy is read from the index', () => {
  const dir = initRepo();
  try {
    writeRepoFile(dir, 'README.md', '# Repo\n');
    writeRepoFile(dir, 'missing.txt', `first line\nCall ${phone}\n`);
    writeRepoFile(dir, 'locked.txt', `Write to ${otherEmail}\n`);
    writeRepoFile(dir, 'gone.txt', `gone text ${'7c1e'}\n`);
    runGit(dir, ['add', '-A']);
    rmSync(join(dir, 'missing.txt'));
    chmodSync(join(dir, 'locked.txt'), 0o000);
    // Neither in the working copy nor in the object store.
    const blob = runGit(dir, ['rev-parse', ':gone.txt']);
    rmSync(join(dir, 'gone.txt'));
    rmSync(join(dir, '.git', 'objects', blob.slice(0, 2), blob.slice(2)), { force: true });

    const result = runCli(dir);
    chmodSync(join(dir, 'locked.txt'), 0o644);
    expect(result.status).toBe(1);
    expect(result.stdout).toContain('missing.txt:2 phone');
    expect(result.stdout).toContain('locked.txt:1 email');
    expect(result.stdout).toMatch(/^gone\.txt:\d+ unscannable$/m);
    expect(result.stderr).not.toMatch(/\bat .*privacy-check\.mjs:\d+/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}, 60_000);

test('CLI: UTF-16 of odd length is binary_document, never an exception', () => {
  const dir = initRepo();
  try {
    writeRepoFile(dir, 'README.md', '# Repo\n');
    writeRepoFile(dir, 'docs/odd-le.txt', Buffer.from([0xff, 0xfe, 0x41, 0x00, 0x42]));
    writeRepoFile(dir, 'docs/odd-be.txt', Buffer.from([0xfe, 0xff, 0x00, 0x41, 0x00]));
    writeRepoFile(dir, 'docs/bom-only.md', Buffer.from([0xff, 0xfe, 0x41]));
    runGit(dir, ['add', '-A']);
    const base = commitAll(dir, 'odd utf-16');
    writeRepoFile(dir, 'docs/odd-later.txt', Buffer.from([0xff, 0xfe, 0x43, 0x00, 0x44]));
    commitAll(dir, 'later');

    const result = runCli(dir);
    expect(result.status).toBe(1);
    for (const path of ['docs/odd-le.txt', 'docs/odd-be.txt', 'docs/bom-only.md', 'docs/odd-later.txt']) {
      expect(result.stdout).toMatch(new RegExp(`^${escapeRegExp(path)}:\\d+ binary_document$`, 'm'));
    }
    expect(result.stderr).not.toMatch(/Error|\bat .*\.mjs:\d+/);
    expect(lastLine(result.stdout)).toMatch(/privacy: \d+ findings/);

    const history = runCli(dir, ['--history', `${base}~0`]);
    expect(history.stderr).not.toMatch(/Error|\bat .*\.mjs:\d+/);
    expect(history.stdout).toMatch(/^docs\/odd-later\.txt:\d+ binary_document \(commit /m);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}, 60_000);

test('CLI works on the whole repository when started in a subfolder', () => {
  const dir = initRepo();
  try {
    writeRepoFile(dir, 'README.md', '# Repo\n');
    writeRepoFile(dir, 'notes.txt', `first line\nCall ${phone}\n`);
    writeRepoFile(dir, 'docs/deep/mail.txt', `Write to ${otherEmail}\n`);
    writeRepoFile(dir, 'docs/deep/cite.md', `See ${citation}.\n`);
    const entry: AllowEntry = { path: 'docs/deep/cite.md', rule: 'citation', source: 'recorded', match: citation };
    writeRepoFile(dir, 'scripts/privacy-allow.json', JSON.stringify([entry], null, 2) + '\n');
    runGit(dir, ['add', '-A']);
    const base = commitAll(dir, 'base');
    writeRepoFile(dir, 'other/later.txt', `Call ${phone}\n`);
    commitAll(dir, 'later');

    for (const cwd of [dir, join(dir, 'docs'), join(dir, 'docs', 'deep')]) {
      const result = runCli(cwd);
      expect(result.status).toBe(1);
      expect(result.stdout).toContain('notes.txt:2 phone');
      expect(result.stdout).toContain('docs/deep/mail.txt:1 email');
      expect(result.stdout).toContain('other/later.txt:1 phone');
      expect(result.stdout).not.toContain('citation');
      expect(lastLine(result.stdout)).toContain('privacy: 3 findings');

      const history = runCli(cwd, ['--history', base]);
      expect(history.stdout).toMatch(/^other\/later\.txt:1 phone \(commit /m);
      expect(lastLine(history.stdout)).toMatch(commitsLine(1));
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}, 120_000);

test('CLI: a path holding an email, phone or key is a finding, printed with that part as ***', () => {
  const dir = initRepo();
  try {
    writeRepoFile(dir, 'README.md', '# Repo\n');
    writeRepoFile(dir, `docs/${otherEmail}.txt`, 'clean text\n');
    writeRepoFile(dir, `docs/call-${mobile}.txt`, `first line\nWrite to ${clerkEmail}\n`);
    writeRepoFile(dir, `keys/${anthropicKey}.txt`, 'clean text\n');
    runGit(dir, ['add', '-A']);
    const base = commitAll(dir, 'awkward names');
    runGit(dir, ['rm', '-q', '-r', 'docs', 'keys']);
    commitAll(dir, 'remove them');

    const check = (out: string): void => {
      for (const secret of [otherEmail, mobile, mobileHead + mobileTail, anthropicKey, anthropicKey.slice(0, 12)]) {
        expect(out).not.toContain(secret);
      }
      // The address pattern may take the extension with it: docs/*** or docs/***.txt.
      expect(out).toMatch(/^docs\/\*\*\*(\.txt)?:\d+ \w+/m);
      expect(out).toMatch(/^docs\/call-\*\*\*\.txt:\d+ \w+/m);
      expect(out).toMatch(/^docs\/call-\*\*\*\.txt:2 email/m);
      expect(out).toMatch(/^keys\/\*\*\*\.txt:\d+ \w+/m);
    };

    runGit(dir, ['checkout', '-q', base]);
    const tree = runCli(dir);
    expect(tree.status).toBe(1);
    check(tree.stdout + tree.stderr);

    runGit(dir, ['checkout', '-q', '-']);
    const history = runCli(dir, ['--history', 'all']);
    expect(history.status).toBe(1);
    check(history.stdout + history.stderr);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}, 60_000);

test('CLI escapes C1 controls, U+2028 and U+2029 in printed paths: one finding, one line', () => {
  const dir = initRepo();
  try {
    writeRepoFile(dir, 'README.md', '# Repo\n');
    const names = ['nel\u0085name.txt', 'csi\u009bname.txt', 'ls\u2028name.txt', 'ps\u2029name.txt', 'del\u007fname.txt'];
    for (const name of names) writeRepoFile(dir, name, `first line\nCall ${phone}\n`);
    runGit(dir, ['add', '-A']);

    const result = runCli(dir);
    expect(result.status).toBe(1);
    const out = result.stdout;
    for (const control of ['\u0085', '\u009b', '\u2028', '\u2029', '\u007f']) {
      expect(out).not.toContain(control);
    }
    const phoneLines = linesMatching(out, / phone$/);
    expect(phoneLines).toHaveLength(names.length);
    for (const prefix of ['nel', 'csi', 'ls', 'ps', 'del']) {
      expect(phoneLines.filter((line) => line.startsWith(prefix))).toHaveLength(1);
    }
    for (const line of phoneLines) expect(line).toMatch(/name\.txt:2 phone$/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}, 30_000);

test('CLI: under apps/web/public/ images and fonts pass, .ico is not text, documents and keys do not', () => {
  const dir = initRepo();
  try {
    const binary = Buffer.from([0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x10, 0x10, 0x00, 0x00]);
    writeRepoFile(dir, 'README.md', '# Repo\n');
    for (const name of ['favicon.ico', 'anim.gif', 'hero.avif', 'hero.webp', 'fonts/Inter.woff', 'fonts/Inter.woff2']) {
      writeRepoFile(dir, `apps/web/public/${name}`, binary);
    }
    writeRepoFile(dir, 'apps/web/public/logo.svg', '<svg xmlns="http://www.w3.org/2000/svg"><title>Arzi</title></svg>\n');
    writeRepoFile(dir, 'apps/web/public/mail.svg', `<svg><title>${otherEmail}</title></svg>\n`);
    writeRepoFile(dir, 'apps/web/public/order.pdf', Buffer.from('%PDF-1.7\n', 'latin1'));
    writeRepoFile(dir, 'apps/web/public/bundle.zip', Buffer.from('PK\u0003\u0004', 'latin1'));
    writeRepoFile(dir, 'apps/web/public/certs/app.p12', binary);
    runGit(dir, ['add', '-A']);

    const result = runCli(dir);
    expect(result.status).toBe(1);
    const out = result.stdout;
    for (const name of ['favicon.ico', 'anim.gif', 'hero.avif', 'hero.webp', 'fonts/Inter.woff', 'fonts/Inter.woff2', 'logo.svg']) {
      expect(out).not.toContain(`apps/web/public/${name}:`);
    }
    expect(out).toMatch(/^apps\/web\/public\/mail\.svg:1 email$/m);
    expect(out).toMatch(/^apps\/web\/public\/order\.pdf:\d+ binary_document$/m);
    expect(out).toMatch(/^apps\/web\/public\/bundle\.zip:\d+ binary_document$/m);
    expect(out).toMatch(/^apps\/web\/public\/certs\/app\.p12:\d+ secret_file$/m);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}, 30_000);
// --- fourth round (briefs/priv6.md) ------------------------------------------
//
// One word test for quoted and unquoted KEY and TOKEN values, escaped quotes,
// printed paths, symlinked folders, the index fallback, documents and photos
// in the public folder, allow-list masking by token, untracked files and
// connection strings.

// Every value that must pass the word test, quoted and unquoted.
const wordRuleMustPass: readonly string[] = [
  // Decided change 2 of the third round.
  'section-heading-2026a',
  'arziDraftsStorage2026',
  'matter-2026-01',
  'arzi-device-id',
  '/drafts/list',
  'drafts/list/open',
  'user.profile.name',
  'theme-color-primary-500',
  // The second round's must-pass values.
  'arzi-drafts-store-v1',
  'matter-local-0001',
  'matters/list/byCourt2026x',
  'mattersListByCourt2026',
  'space-inset-large-2026',
  'colorPrimaryShade500',
  'fonts/noto-sans/Regular2',
  // New in this round: known short parts, and a URL.
  'arzi-sync-state',
  'last-sync-at',
  'html-preview',
  'csrf-token',
  'aes-gcm-256-v1',
];

const wordRuleQuoted: ReadonlyArray<(value: string) => string> = [
  (value) => `const API_${kw.k} = '${value}';`,
  (value) => `{ "device${kwCamel.k}": "${value}" }`,
  (value) => `const c = { access${kwCamel.t}: \`${value}\` };`,
  (value) => `query${kwCamel.k}: '${value}',`,
];

test('change 1: a KEY or TOKEN value that reads as words is not a finding', () => {
  for (const value of wordRuleMustPass) {
    for (const build of wordRuleQuoted) {
      const text = build(value);
      const rules = rulesOf('apps/web/src/values.ts', text);
      expect(rules, `${value} in ${text}`).not.toContain('secret_assignment');
      expect(rules, `${value} in ${text}`).not.toContain('api_key');
    }
    // Unquoted, as environment lines, for KEY and TOKEN names.
    for (const text of [`API_${kw.k}=${value}`, `ACCESS_${kw.t}=${value}`, `export DEVICE_${kw.k}=${value}`]) {
      const rules = rulesOf('deploy/settings.txt', text);
      expect(rules, `${value} in ${text}`).not.toContain('secret_assignment');
    }
  }
});

test('change 1: a full URL under a KEY or TOKEN name is not a finding', () => {
  for (const value of ['https://oauth2.googleapis.com/token', 'http://auth.arzi.example.com/oauth/token']) {
    for (const text of [`TOKEN_URI = "${value}"`, `AUTH_TOKEN_URL = '${value}'`, `const API_URL = "${value}";`]) {
      expect(rulesOf('src/env.ts', text), text).not.toContain('secret_assignment');
    }
    expect(rulesOf('src/env.ts', `TOKEN_URI = ${value}`), value).not.toContain('secret_assignment');
  }
});

test('change 1: a name that points elsewhere is not a finding', () => {
  for (const [name, value] of [
    [`DB_${kw.p}`, `process.env.DB_${kw.p}`],
    [`SESSION_${kw.s}`, `env.SESSION_${kw.s}`],
  ] as const) {
    for (const text of [`${name}=${value}`, `${name} = ${value},`, `${name}: ${value}`]) {
      expect(rulesOf('src/config.ts', text), text).not.toContain('secret_assignment');
    }
  }
});

test('change 1: an unquoted mixed-case value without digits is found', () => {
  const value = 'QzWvTnRp' + 'LkMjHgFd' + 'SaPoIuYt' + 'ReWqAzXc';
  for (const text of [`API_${kw.k}=${value}`, `ACCESS_${kw.t}=${value}`]) {
    expect(rulesOf('deploy/settings.txt', text), text).toContain('secret_assignment');
  }
});

/** The letters-only value the second round let through; the word test now finds it. */
test('change 1: thirty letters with no vowel beyond the first are found', () => {
  const value = 'abcdefghij'.repeat(3);
  expect(rulesOf('deploy/settings.txt', `API_${kw.k}=${value}`)).toContain('secret_assignment');
});

/** A seeded generator, so the sweep below runs on the same values every time. */
function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

const wordRuleAlphabets: Record<string, string> = {
  base62: 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789',
  base64: 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/',
  base64url: 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_',
  hex: '0123456789abcdef',
  lower: 'abcdefghijklmnopqrstuvwxyz',
};

const wordRuleSweep: ReadonlyArray<{ name: string; alphabet: string; length: number; budget: number }> = [
  { name: 'base62 of 32', alphabet: 'base62', length: 32, budget: 10 },
  { name: 'base62 of 40', alphabet: 'base62', length: 40, budget: 10 },
  { name: 'base64 of 40', alphabet: 'base64', length: 40, budget: 10 },
  { name: 'base64url of 43', alphabet: 'base64url', length: 43, budget: 10 },
  { name: 'hexadecimal of 32', alphabet: 'hex', length: 32, budget: 10 },
  { name: 'hexadecimal of 64', alphabet: 'hex', length: 64, budget: 10 },
  { name: 'lower-case letters of 24', alphabet: 'lower', length: 24, budget: 10 },
  // A twenty-character base62 value is the shortest shape worth trusting.
  { name: 'base62 of 20', alphabet: 'base62', length: 20, budget: 30 },
];

test('change 1: random values are found, quoted and unquoted: at most 1 in 100 missed', () => {
  const results: string[] = [];
  for (const { name, alphabet, length, budget } of wordRuleSweep) {
    for (const quoted of [true, false]) {
      const random = mulberry32(length * 7919 + budget + (quoted ? 1 : 0));
      const letters = wordRuleAlphabets[alphabet]!;
      let missed = 0;
      for (let index = 0; index < 1000; index += 1) {
        let value = '';
        for (let char = 0; char < length; char += 1) {
          value += letters[Math.floor(random() * letters.length)];
        }
        const text = quoted
          ? `const API_${kw.k} = '${value}';`
          : `API_${kw.k}=${value}`;
        const rules = rulesOf(quoted ? 'src/config.ts' : 'deploy/settings.txt', text);
        if (!rules.includes('secret_assignment') && !rules.includes('api_key')) missed += 1;
      }
      const caseName = `${name} ${quoted ? 'quoted' : 'unquoted'}`;
      results.push(`${caseName}: ${missed}/1000`);
      expect([caseName, missed <= budget], results.join('; ')).toEqual([caseName, true]);
    }
  }
});

test('change 2: an escaped quote does not end a quoted value', () => {
  const escapedDouble = 'q7A!' + '\\"' + 'xW4rP9z';
  const json = '{"' + kwLower.p + '":"' + escapedDouble + '"}';
  expect(rulesOf('config/settings.json', json)).toContain('secret_assignment');
  const escapedSingle = 'q7A!' + "\\'" + 'xW4rP9z';
  expect(rulesOf('src/config.ts', `const ${kwLower.p} = '${escapedSingle}';`)).toContain(
    'secret_assignment',
  );
  // A short value with an escape is still not a credential.
  expect(rulesOf('src/config.ts', `const heading = 'a\\'b';`)).not.toContain('secret_assignment');
});

test('change 3: a phone and an address in one path are both masked', () => {
  const dir = initRepo();
  try {
    writeRepoFile(dir, 'README.md', '# Repo\n');
    writeRepoFile(dir, `clients/${mobile}/name` + at + 'example.org' + '.txt', 'clean text\n');
    writeRepoFile(dir, `docs/client_${mobile}.pdf`, 'clean text\n');
    runGit(dir, ['add', '-A']);

    const result = runCli(dir);
    expect(result.status).toBe(1);
    const out = result.stdout;
    for (const secret of [mobile, 'example.org', 'example']) expect(out).not.toContain(secret);
    // The address pattern may take the extension with it: docs/*** or docs/***.txt.
    expect(out).toMatch(/^clients\/\*\*\*\/\*\*\*(\.txt)?:0 phone$/m);
    expect(out).toMatch(/^clients\/\*\*\*\/\*\*\*(\.txt)?:0 email$/m);
    // An underscore separates the halves of a phone in a file name.
    expect(out).toMatch(/^docs\/client_\*\*\*\.pdf:0 phone$/m);
    expect(out).toMatch(/^docs\/client_\*\*\*\.pdf:0 binary_document$/m);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}, 60_000);

test('change 4: a symlinked parent folder is not followed; the index copy is scanned', () => {
  const dir = initRepo();
  const outside = mkdtempSync(join(tmpdir(), 'arzi-linked-'));
  try {
    writeRepoFile(dir, 'README.md', '# Repo\n');
    writeRepoFile(dir, 'config/settings.txt', `DB_${kw.p}=${passwordValue}\n`);
    runGit(dir, ['add', '-A']);
    // The working copy now shows a clean file from elsewhere.
    writeFileSync(join(outside, 'settings.txt'), 'clean text\n');
    rmSync(join(dir, 'config'), { recursive: true, force: true });
    symlinkSync(outside, join(dir, 'config'));

    const result = runCli(dir);
    expect(result.status).toBe(1);
    expect(result.stdout).toMatch(/^config\/settings\.txt:1 secret_assignment$/m);
  } finally {
    rmSync(dir, { recursive: true, force: true });
    rmSync(outside, { recursive: true, force: true });
  }
}, 60_000);

test('change 4: a non-regular allow-list is read from the index, else fails with a message', () => {
  const dir = initRepo();
  try {
    writeRepoFile(dir, 'README.md', '# Repo\n');
    writeRepoFile(dir, 'scripts/privacy-allow.json', '[]\n');
    writeRepoFile(dir, 'notes.txt', `DB_${kw.p}=${passwordValue}\n`);
    runGit(dir, ['add', '-A']);
    rmSync(join(dir, 'scripts', 'privacy-allow.json'));
    expect(spawnSync('mkfifo', [join(dir, 'scripts', 'privacy-allow.json')]).status).toBe(0);

    const indexed = runCli(dir);
    expect(indexed.status).toBe(1);
    expect(indexed.stdout).toContain('notes.txt:1 secret_assignment');

    // With no copy in the index either, the check fails instead of stalling.
    runGit(dir, ['rm', '-q', '-f', '--cached', 'scripts/privacy-allow.json']);
    const missing = runCli(dir);
    expect(missing.status).toBe(1);
    expect(missing.stdout + missing.stderr).toMatch(/allow-list/);
    expect(missing.stdout + missing.stderr).toMatch(/regular file|index/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}, 120_000);

test('change 5: rtf, odt, ods and odp are documents, and rtf is one anywhere', () => {
  const body = '{\\rtf1 plain text}';
  for (const path of [
    'docs/notes.rtf',
    'notes.rtf',
    'apps/web/public/notes.rtf',
    'apps/web/public/brief.odt',
    'docs/table.ods',
    'apps/web/public/slides.odp',
  ]) {
    expect([path, rulesOf(path, body)], path).toEqual([path, expect.arrayContaining(['binary_document'])]);
  }
  // Photographs meant to be read as documents are reported under public/ too.
  for (const path of ['apps/web/public/photo.heic', 'apps/web/public/scan.tif', 'apps/web/public/scan.tiff']) {
    expect([path, rulesOf(path, '')], path).toEqual([path, expect.arrayContaining(['binary_document'])]);
  }
});

test('change 6: allow-list masking works with any legal JSON spacing', () => {
  const dir = initRepo();
  try {
    writeRepoFile(dir, 'README.md', '# Repo\n');
    writeRepoFile(dir, 'docs/notes.md', `Write to ${clerkEmail}\n`);
    // `"match"`, the colon and the value on separate lines, with tabs.
    const spaced = [
      '[',
      '  {',
      '    "path" : "docs/notes.md" ,',
      '    "rule":\t"email",',
      '    "source" : "recorded" ,',
      '    "match"',
      '\t:',
      `    "${clerkEmail}"`,
      '  }',
      ']',
      '',
    ].join('\n');
    writeRepoFile(dir, 'scripts/privacy-allow.json', spaced);
    runGit(dir, ['add', '-A']);

    const result = runCli(dir);
    expect(result.status).toBe(0);
    expect(result.stdout).toContain('privacy: 0 findings');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}, 60_000);

test('change 7: a file that is not added yet is scanned; an ignored one is not', () => {
  const dir = initRepo();
  try {
    writeRepoFile(dir, '.gitignore', '.env\n');
    writeRepoFile(dir, 'README.md', '# Repo\n');
    runGit(dir, ['add', '-A']);
    writeRepoFile(dir, 'config/new.ts', `DB_${kw.p}=${passwordValue}\n`);
    writeRepoFile(dir, '.env', `DB_${kw.p}=${passwordValue}\n`);

    const result = runCli(dir);
    expect(result.status).toBe(1);
    expect(result.stdout).toContain('config/new.ts:1 secret_assignment');
    expect(result.stdout).not.toContain('.env:');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}, 60_000);

test('change 8: a password inside a connection string is a secret_assignment', () => {
  const path = 'deploy/settings.txt';
  for (const text of [
    `DATABASE_URL=postgres://arzi:${passwordValue}@db.internal:5432/arzi`,
    `MYSQL_URL="mysql://root:${passwordValue}@localhost:3306/db"`,
    `REDIS_URL=redis://cache:${passwordValue}@cache.internal:6379/0`,
  ]) {
    expect(rulesOf(path, text), text).toContain('secret_assignment');
  }
  const placeholder = '<' + 'your-db-pass' + '>';
  for (const text of [
    `DATABASE_URL=postgres://arzi:${placeholder}@db.internal:5432/arzi`,
    `DATABASE_URL=postgres://${'user'}:${'password'}@db.internal:5432/arzi`,
    `DATABASE_URL=postgres://${'postgres'}:${'postgres'}@db.internal:5432/arzi`,
    `DATABASE_URL=postgres://${'root'}:${'root'}@localhost:3306/db`,
    `DATABASE_URL=postgres://arzi:${'drafts-store-db'}@localhost:5432/arzi`,
  ]) {
    expect(rulesOf(path, text), text).not.toContain('secret_assignment');
  }
});

// Fourth round (briefs/priv7.md): ordinary labels, merged spans, linked parents,
// a failed untracked listing and the ordinary connection-string forms.

/** Ordinary kebab, snake and dotted labels made of words, in any label casing. */
const ordinaryLabels: readonly string[] = [
  'arzi-export-pdf',
  'pdf-export-settings',
  'three-column-layout',
  'x-api-key',
  'X-Request-Id',
  'X-Api-Key',
  'en-IN',
  'my-api-key',
  'sb-access-token',
  'idb-keyval',
  'e2e-fixture',
  'gpt-4o-mini',
  'arzi-ui-v2',
  '/api/v1/drafts/:id',
  'RSA-OAEP-256',
];

test('labels: kebab, snake and dotted ordinary names are not keys, quoted and unquoted', () => {
  for (const value of ordinaryLabels) {
    for (const build of [
      (label: string) => `const API_${kw.k} = '${label}';`,
      (label: string) => `{ "device${kwCamel.k}": "${label}" }`,
      (label: string) => `const c = { access${kwCamel.t}: \`${label}\` };`,
    ]) {
      const text = build(value);
      const rules = rulesOf('apps/web/src/labels.ts', text);
      expect(rules, `${value} in ${text}`).not.toContain('secret_assignment');
      expect(rules, `${value} in ${text}`).not.toContain('api_key');
    }
    for (const text of [
      `API_${kw.k}=${value}`,
      `ACCESS_${kw.t}=${value}`,
      `export DEVICE_${kw.k}=${value}`,
    ]) {
      expect(rulesOf('deploy/settings.txt', text), text).not.toContain('secret_assignment');
    }
  }
});

test('labels: a value cut into four lower-case groups of five is still found', () => {
  const results: string[] = [];
  for (const quoted of [true, false]) {
    const random = mulberry32(20261213 + (quoted ? 1 : 0));
    const letters = 'abcdefghijklmnopqrstuvwxyz';
    let missed = 0;
    for (let index = 0; index < 1000; index += 1) {
      const groups: string[] = [];
      for (let group = 0; group < 4; group += 1) {
        let body = '';
        for (let char = 0; char < 5; char += 1) {
          body += letters[Math.floor(random() * letters.length)];
        }
        groups.push(body);
      }
      const value = groups.join('-');
      const text = quoted ? `const API_${kw.k} = '${value}';` : `API_${kw.k}=${value}`;
      const rules = rulesOf(quoted ? 'src/config.ts' : 'deploy/settings.txt', text);
      if (!rules.includes('secret_assignment') && !rules.includes('api_key')) missed += 1;
    }
    const caseName = `${quoted ? 'quoted' : 'unquoted'}`;
    results.push(`${caseName}: ${missed}/1000`);
    expect([caseName, missed <= 50], results.join('; ')).toEqual([caseName, true]);
  }
});

test('a path with overlapping hits is masked as one span: nothing of either is printed', () => {
  const dir = initRepo();
  try {
    writeRepoFile(dir, 'README.md', '# Repo\n');
    // The phone and the address overlap, and the address runs past the phone.
    writeRepoFile(dir, `docs/x/${mobileHead} ${mobileTail}-abc` + at + 'example.org.txt', 'clean\n');
    runGit(dir, ['add', '-A']);

    const result = runCli(dir);
    expect(result.status).toBe(1);
    const out = result.stdout;
    for (const secret of ['example', 'abc', mobileHead, mobileTail]) {
      expect(out, out).not.toContain(secret);
    }
    expect(out).toMatch(/^docs\/x\/\*\*\*(\.[a-z]+)?:0 phone$/m);
    expect(out).toMatch(/^docs\/x\/\*\*\*(\.[a-z]+)?:0 email$/m);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}, 60_000);

test('a child link behind a linked parent is read from the index too', () => {
  const dir = initRepo();
  const outside = mkdtempSync(join(tmpdir(), 'arzi-linked-child-'));
  try {
    writeRepoFile(dir, 'README.md', '# Repo\n');
    mkdirSync(join(dir, 'config'), { recursive: true });
    // The staged link's target text names an address; the file it points at is clean.
    symlinkSync('../docs/' + otherEmail + '.txt', join(dir, 'config', 'settings.txt'));
    runGit(dir, ['add', '-A']);
    writeRepoFile(dir, 'clean.txt', 'clean text\n');
    symlinkSync('clean.txt', join(outside, 'settings.txt'));
    rmSync(join(dir, 'config'), { recursive: true, force: true });
    symlinkSync(outside, join(dir, 'config'));

    const result = runCli(dir);
    expect(result.stdout).toMatch(/^config\/settings\.txt:1 email$/m);
    expect(result.status).toBe(1);
  } finally {
    rmSync(dir, { recursive: true, force: true });
    rmSync(outside, { recursive: true, force: true });
  }
}, 60_000);

test('an allow-list behind a linked parent is read from the index, not from outside', () => {
  const dir = initRepo();
  const outside = mkdtempSync(join(tmpdir(), 'arzi-linked-allow-'));
  try {
    writeRepoFile(dir, 'README.md', '# Repo\n');
    writeRepoFile(dir, 'notes.txt', `Write to ${clerkEmail}\n`);
    writeRepoFile(dir, 'scripts/privacy-allow.json', '[]\n');
    runGit(dir, ['add', '-A']);
    // Outside the repository, a list that would clear the finding.
    writeFileSync(
      join(outside, 'privacy-allow.json'),
      JSON.stringify([
        { path: 'notes.txt', rule: 'email', source: 'recorded', match: clerkEmail },
      ]),
    );
    rmSync(join(dir, 'scripts'), { recursive: true, force: true });
    symlinkSync(outside, join(dir, 'scripts'));

    const result = runCli(dir);
    expect(result.status).toBe(1);
    expect(result.stdout).toContain('notes.txt:1 email');
  } finally {
    rmSync(dir, { recursive: true, force: true });
    rmSync(outside, { recursive: true, force: true });
  }
}, 60_000);

test('a failed untracked listing fails the scan instead of reporting it green', () => {
  const dir = initRepo();
  const fakebin = mkdtempSync(join(tmpdir(), 'arzi-fake-git-'));
  try {
    writeRepoFile(dir, 'README.md', '# Repo\n');
    writeRepoFile(dir, 'config/new.ts', `DB_${kw.p}=${passwordValue}\n`);
    runGit(dir, ['add', '-A']);
    const realGit = spawnSync('sh', ['-c', 'command -v git'], { encoding: 'utf8' }).stdout.trim();
    writeFileSync(
      join(fakebin, 'git'),
      `#!/bin/sh\nfor arg in "$@"; do\n  if [ "$arg" = "--others" ]; then\n` +
        `    echo "forced failure" >&2\n    exit 128\n  fi\ndone\nexec ${realGit} "$@"\n`,
    );
    chmodSync(join(fakebin, 'git'), 0o755);

    const result = runCli(dir, [], { PATH: `${fakebin}:${process.env.PATH ?? ''}` });
    const out = result.stdout + result.stderr;
    expect(result.status).toBe(1);
    expect(out).toMatch(/ls-files/);
    expect(out).toMatch(/--others|others/);
    expect(out).not.toContain('privacy: 0 findings');
  } finally {
    rmSync(dir, { recursive: true, force: true });
    rmSync(fakebin, { recursive: true, force: true });
  }
}, 60_000);

test('an untracked nested repository is a note, never a failure', () => {
  const dir = initRepo();
  try {
    writeRepoFile(dir, 'README.md', '# Repo\n');
    runGit(dir, ['add', '-A']);
    mkdirSync(join(dir, 'tool'), { recursive: true });
    runGit(join(dir, 'tool'), ['init', '-q']);
    writeRepoFile(dir, 'tool/readme.txt', 'clean\n');
    runGit(join(dir, 'tool'), ['add', '-A']);

    const result = runCli(dir);
    expect(result.status).toBe(0);
    expect(result.stdout).toMatch(/note: tool\//);
    expect(result.stdout).toContain('privacy: 0 findings');
    expect(result.stdout).not.toMatch(/unscannable/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}, 60_000);

test('connection strings: a bracketed host, an empty user, a literal $ or [ and an exact localhost', () => {
  const path = 'deploy/.env.example';
  const template = '${' + 'DB_' + kw.p + '}';
  for (const text of [
    `DATABASE_URL=postgres://user:${'q7Wz9'}@[::1]:5432/db`,
    `REDIS_URL=redis://:${'q7Wz'}@redis:6379`,
    `DATABASE_URL=postgres://user:${'$' + 'ecret9x'}@db.internal/db`,
    `DATABASE_URL=postgres://user:${'[' + 'ab]c9x22'}@db.internal/db`,
  ]) {
    expect(rulesOf(path, text), text).toContain('secret_assignment');
  }
  for (const text of [
    `DATABASE_URL=postgres://user:${template}@db.internal/db`,
    `DATABASE_URL=postgres://user:${'hunter22'}@localhost:5432/db`,
  ]) {
    expect(rulesOf(path, text), text).not.toContain('secret_assignment');
  }
  // localhost is compared exactly: a host that only starts with it is remote.
  expect(
    rulesOf(path, `DATABASE_URL=postgres://user:${'hunter22'}@localhost.corp.example/db`),
  ).toContain('secret_assignment');
});

// Fifth round (briefs/priv8.md): the label verdict for KEY and TOKEN names only,
// a phrase made of equal-length groups, the allowed example address inside a
// label, and git errors that name the operation alone.

/** A word and a year, a hyphen list, an underscore list and a dotted list. */
const wordAndYear = 'Winter' + '-2024';
const hyphenWords = 'purple' + '-monkey' + '-dish';
const underscoreWords = 'quiet' + '_river' + '_stone' + '_lamp';
const dottedWords = 'blue' + '.tiger' + '.lamp';

test('labels: under PASSWORD and SECRET every value the old rule found is found again', () => {
  // Quoted, a hyphen-only list of words was excused before this round too.
  for (const value of [wordAndYear, underscoreWords, dottedWords]) {
    for (const name of [kw.p, kw.s]) {
      const text = `const ${name} = '${value}';`;
      expect(rulesOf('src/config.ts', text), text).toContain('secret_assignment');
    }
  }
  // Unquoted, no list of words was ever excused.
  for (const value of [wordAndYear, hyphenWords, underscoreWords, dottedWords]) {
    for (const name of [kw.p, kw.s]) {
      const text = `${name}=${value}`;
      expect(rulesOf('deploy/.env.example', text), text).toContain('secret_assignment');
    }
  }
  // The quoted hyphen-only list keeps the answer it always had.
  for (const value of [hyphenWords, 'dialog' + '-close' + '-button' + '-label']) {
    for (const name of [kw.p, kw.s]) {
      const text = `const ${name} = '${value}';`;
      expect(rulesOf('src/config.ts', text), text).not.toContain('secret_assignment');
    }
  }
});

test('labels: an ordinary four-word name under KEY or TOKEN is clean, with every separator', () => {
  const words = [
    ['dialog', 'close', 'button', 'label'],
    ['surface', 'raised', 'border', 'color'],
    ['draft', 'export', 'settings', 'panel'],
  ];
  for (const parts of words) {
    for (const separator of ['-', '_', '.']) {
      const value = parts.join(separator);
      for (const name of [kw.k, kw.t]) {
        for (const text of [
          `const ${name} = '${value}';`,
          `{ "${name.toLowerCase()}": "${value}" }`,
          `${name}=${value}`,
        ]) {
          expect(rulesOf('apps/web/src/labels.ts', text), text).not.toContain('secret_assignment');
        }
      }
    }
  }
});

test('labels: four equal groups of letters are a phrase and are found under KEY or TOKEN', () => {
  // Equal length from four letters up, joined by a separator, in either case.
  const phrases = [
    ['order', 'plate', 'timer', 'stone'],
    ['gold', 'iron', 'blue', 'sand'],
    ['plkv', 'zmqd', 'xwrt', 'hngs'],
  ];
  for (const groups of phrases) {
    for (const separator of ['-', '_']) {
      const value = groups.join(separator);
      for (const name of [kw.k, kw.t]) {
        for (const [path, text] of [
          ['src/config.ts', `const ${name} = '${value}';`],
          ['deploy/.env.example', `${name}=${value}`],
        ] as const) {
          expect(rulesOf(path, text), text).toContain('secret_assignment');
        }
      }
    }
  }
});

test('labels: the allowed example address inside a label is not a credential', () => {
  const allowed = 'advocate' + at + 'example.com';
  for (const name of [kw.k, kw.t]) {
    for (const [path, text] of [
      ['src/config.ts', `const ${name} = 'allow:${allowed}';`],
      ['deploy/.env.example', `${name}=allow:${allowed}`],
    ] as const) {
      expect(rulesOf(path, text), text).toEqual([]);
    }
  }
  // The email rule itself is unchanged: any other address is still a person,
  // and a dotted prefix is still read as part of the local part.
  for (const value of [`allow:${clerkEmail}`, `allow.${allowed}`]) {
    expect(rulesOf('src/config.ts', `const ${kw.k} = '${value}';`), value).toContain('email');
  }
});

test('git errors name the failed operation, never a raw path or git stderr', () => {
  const dir = initRepo();
  const fakebin = mkdtempSync(join(tmpdir(), 'arzi-fake-git-'));
  try {
    writeRepoFile(dir, 'README.md', '# Repo\n');
    runGit(dir, ['add', '-A']);
    const realGit = spawnSync('sh', ['-c', 'command -v git'], { encoding: 'utf8' }).stdout.trim();
    // A git that fails on one argument, and that reports a path and an address
    // of its own, the way a real git failure in an odd folder can.
    const stubborn = (matched: string): string =>
      `#!/bin/sh\nfor arg in "$@"; do\n  if [ "$arg" = "${matched}" ]; then\n` +
      `    echo "fatal: not a repository: /srv/${otherEmail}/.git" >&2\n    exit 128\n` +
      `  fi\ndone\nexec ${realGit} "$@"\n`;
    const cases: [string, string[], RegExp][] = [
      ['-s', [], /git ls-files failed/],
      ['--others', [], /git ls-files --others failed/],
      ['rev-list', ['--history', 'all'], /git rev-list failed/],
    ];
    for (const [matched, args, expected] of cases) {
      const bin = mkdtempSync(join(fakebin, 'git-'));
      writeFileSync(join(bin, 'git'), stubborn(matched));
      chmodSync(join(bin, 'git'), 0o755);
      const result = runCli(dir, args, { PATH: `${bin}:${process.env.PATH ?? ''}` });
      const out = result.stdout + result.stderr;
      expect([matched, result.status], out).toEqual([matched, 1]);
      expect(out, out).toMatch(expected);
      // Neither the repository path nor git's own message reaches the reader.
      expect(out, out).not.toContain(dir);
      expect(out, out).not.toContain(otherEmail);
      expect(out, out).not.toMatch(/fatal|not a repository/);
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
    rmSync(fakebin, { recursive: true, force: true });
  }
}, 120_000);

test('labels: code and routes with parts of one length are not a phrase of groups', () => {
  const clean = [
    'const CACHE_KEY = theme.color.panel.value();',
    "const ROUTE_KEY = '/area/page/item/view';",
    "const ROUTE_KEY = '/drafts/export/folder/recent';",
  ];
  for (const line of clean) expect(rulesOf('src/view.ts', line)).toEqual([]);
  const groups = ['qkxwr', 'mnbvc', 'plmko', 'hjdgf'].join('-');
  expect(rulesOf('src/view.ts', `const API_TOKEN = '${groups}';`)).toEqual(['secret_assignment']);
  expect(rulesOf('deploy/settings.env.txt', `API_TOKEN=${groups}`)).toEqual(['secret_assignment']);
});
