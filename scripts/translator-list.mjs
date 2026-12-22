/**
 * Translator check list for the Arzi interface words.
 *
 * Writes docs/TRANSLATOR_CHECK.md: every interface word whose Hindi waits for a
 * check by a certified translator, a native speaker or a practising advocate.
 * The values are read with the TypeScript compiler, so split strings, escapes
 * and + joins come out as the app sees them.
 *
 * Two kinds of mark are read from the source comments:
 *  - a key marked on its own: `// translator: check` or a comment saying the
 *    Hindi waits for a check, directly above the key. A key directly below a
 *    marked key, with no blank line or comment between, is marked too.
 *  - a file marked as a whole: a comment at the top of the file saying the
 *    Hindi waits for a check. Every key in the file is listed.
 *
 * `buildTranslatorCheck` is pure and takes the repository root; the CLI at the
 * bottom writes the document. Run it with: node scripts/translator-list.mjs
 */
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const SRC = join('packages', 'core', 'src');
const AREAS = join(SRC, 'i18n-areas');
const OUT = join('docs', 'TRANSLATOR_CHECK.md');
const MARK = /\btranslator: check\b|waits for a check by (?:a|an) (?:native speaker|certified translator|translator|practising advocate|practicing advocate)\b/i;
// messagesHi.ts pairs with messages.ts: its values are Hindi, the other file's are English.
const PAIR = { 'messagesHi.ts': 'messages.ts', 'messages.ts': 'messagesHi.ts' };

const byName = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const plain = (text) => text.replace(/\s+/g, ' ').trim();

function unwrap(node) {
  let out = node;
  while (ts.isParenthesizedExpression(out) || ts.isAsExpression(out) || ts.isSatisfiesExpression(out)) {
    out = out.expression;
  }
  return out;
}

function sourceOf(root, rel) {
  const text = readFileSync(join(root, rel), 'utf8');
  return { root, rel, sf: ts.createSourceFile(rel, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS) };
}

// The initializer of the top-level constant a name refers to, in this file or
// in a file it imports by a relative path (followed through the import).
function constantNamed(ctx, name, depth = 0) {
  if (depth > 5) throw new Error(`${ctx.rel}: imports nest too deeply`);
  for (const stmt of ctx.sf.statements) {
    if (!ts.isVariableStatement(stmt)) continue;
    for (const decl of stmt.declarationList.declarations) {
      if (ts.isIdentifier(decl.name) && decl.name.text === name && decl.initializer) {
        return { ctx, init: unwrap(decl.initializer) };
      }
    }
  }
  for (const stmt of ctx.sf.statements) {
    const named = ts.isImportDeclaration(stmt) && stmt.importClause?.namedBindings;
    if (!named || !ts.isNamedImports(named)) continue;
    const el = named.elements.find((e) => e.name.text === name);
    if (!el) continue;
    const spec = stmt.moduleSpecifier.text;
    const base = join(dirname(ctx.rel), spec);
    const rel = [`${base}.ts`, join(base, 'index.ts')].find((c) => existsSync(join(ctx.root, c)));
    if (!spec.startsWith('.') || !rel) throw new Error(`${ctx.rel}: cannot follow the import of ${name}`);
    return constantNamed(sourceOf(ctx.root, rel), (el.propertyName ?? el.name).text, depth + 1);
  }
  return null;
}

// A value is a string literal, a template with no substitutions, + joins of
// those, or a field of a constant the file imports (DOCUMENT_USED_UP_WORDS.en).
function textOf(node, where, ctx) {
  const n = unwrap(node);
  if (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n)) return n.text;
  if (ts.isBinaryExpression(n) && n.operatorToken.kind === ts.SyntaxKind.PlusToken) {
    return textOf(n.left, where, ctx) + textOf(n.right, where, ctx);
  }
  if (ts.isIdentifier(n)) {
    const target = constantNamed(ctx, n.text);
    if (target) return textOf(target.init, where, target.ctx);
  }
  if (ts.isPropertyAccessExpression(n) && ts.isIdentifier(n.expression)) {
    const target = constantNamed(ctx, n.expression.text);
    if (target && ts.isObjectLiteralExpression(target.init)) {
      const field = target.init.properties.find((p) => ts.isPropertyAssignment(p) && nameOf(p, where) === n.name.text);
      if (field) return textOf(field.initializer, where, target.ctx);
    }
  }
  throw new Error(`${where}: a value must be a string, strings joined with +, or a field of an imported constant`);
}

function nameOf(prop, where) {
  if (ts.isIdentifier(prop.name) || ts.isStringLiteral(prop.name)) return prop.name.text;
  throw new Error(`${where}: a key must be a plain name or a string`);
}

// Comment lines directly above a line (0-based), without a blank line between.
function blockAbove(lines, index) {
  const block = [];
  for (let i = index - 1; i >= 0 && lines[i].trim().startsWith('//'); i--) {
    block.unshift(lines[i].trim().replace(/^\/\/ ?/, ''));
  }
  return block;
}

// The comment lines at the top of the file, up to the first line of code.
function headerOf(lines) {
  const header = [];
  for (const line of lines) {
    const t = line.trim();
    if (t === '') continue;
    if (!t.startsWith('//')) break;
    header.push(t.replace(/^\/\/ ?/, ''));
  }
  return plain(header.join(' '));
}

// Reads one catalogue file. Returns null for a file with no catalogue object
// (a barrel of shorthand names, for example) and throws on a value it cannot read.
function readCatalogue(root, file) {
  const ctx = sourceOf(root, file);
  const { sf } = ctx;
  const text = sf.text;
  const objects = [];
  for (const stmt of sf.statements) {
    if (!ts.isVariableStatement(stmt)) continue;
    for (const decl of stmt.declarationList.declarations) {
      const init = decl.initializer && unwrap(decl.initializer);
      if (init && ts.isObjectLiteralExpression(init)) objects.push(init);
    }
  }
  // A spread, a shorthand name or a name that points at another catalogue is
  // left to that file, which lists its own keys.
  if (objects.length === 0) return null;
  const props = objects
    .flatMap((o) => o.properties)
    .filter((p) => ts.isPropertyAssignment(p) && !ts.isIdentifier(unwrap(p.initializer)));

  const lines = text.split('\n');
  const header = headerOf(lines);
  const entries = [];
  let previousEnd = -2;
  let previousMarked = false;
  for (const prop of props) {
    const where = `${file}:${sf.getLineAndCharacterOfPosition(prop.getStart(sf)).line + 1}`;
    const key = nameOf(prop, where);
    const start = sf.getLineAndCharacterOfPosition(prop.getStart(sf)).line;
    const end = sf.getLineAndCharacterOfPosition(prop.getEnd()).line;
    const block = blockAbove(lines, start);
    let marked;
    if (block.length > 0) marked = MARK.test(plain(block.join(' ')));
    else marked = start === previousEnd + 1 && previousMarked;
    previousEnd = end;
    previousMarked = marked;

    const init = unwrap(prop.initializer);
    const entry = { key, marked, en: '', hi: '', line: start + 1 };
    if (ts.isObjectLiteralExpression(init)) {
      let seenEn = false;
      let seenHi = false;
      for (const field of init.properties) {
        if (!ts.isPropertyAssignment(field)) throw new Error(`${where}: an entry holds en and hi only`);
        const name = nameOf(field, where);
        if (name === 'en') {
          entry.en = textOf(field.initializer, where, ctx);
          seenEn = true;
        } else if (name === 'hi') {
          entry.hi = textOf(field.initializer, where, ctx);
          seenHi = true;
        }
      }
      if (!seenEn || !seenHi) throw new Error(`${where}: an entry needs both en and hi`);
    } else {
      // A file holding one language per key: Hindi when its name ends in Hi.ts.
      const value = textOf(init, where, ctx);
      if (/Hi\.ts$/.test(file)) entry.hi = value;
      else entry.en = value;
    }
    entries.push(entry);
  }
  const seen = new Set();
  for (const e of entries) {
    if (seen.has(e.key)) throw new Error(`${file}: key ${e.key} is written twice`);
    seen.add(e.key);
  }
  return { header: MARK.test(header), entries };
}

function listFiles(dir, keep) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).filter(keep);
}

function listCatalogueFiles(root) {
  const areas = listFiles(join(root, AREAS), (f) => f.endsWith('.ts') && !f.endsWith('.test.ts'))
    .map((f) => join(AREAS, f));
  const src = listFiles(join(root, SRC), (f) => /^messages.*\.ts$/.test(f) && !f.endsWith('.test.ts'))
    .map((f) => join(SRC, f));
  return [...areas, ...src].sort(byName);
}

const cell = (value) => plain(value).replace(/\|/g, '\\|');

function table(rows) {
  const out = ['| Key | English | Hindi | Corrected Hindi |', '| --- | --- | --- | --- |'];
  for (const r of rows) out.push(`| ${cell(r.key)} | ${cell(r.en)} | ${cell(r.hi)} |  |`);
  return out;
}

/**
 * Builds the document text from the catalogue sources under `root`.
 * Same sources give the same text: no date, no absolute path, a fixed order.
 */
export function buildTranslatorCheck(root) {
  const files = listCatalogueFiles(root);
  const parsed = new Map();
  for (const rel of files) {
    const name = rel.split(/[\\/]/).pop();
    const result = readCatalogue(root, rel);
    if (result) parsed.set(name, { rel, ...result });
  }

  // A key read from a one-language file takes its other language from its pair.
  for (const [name, file] of parsed) {
    const pair = PAIR[name] && parsed.get(PAIR[name]);
    if (!pair) continue;
    for (const entry of file.entries) {
      const other = pair.entries.find((e) => e.key === entry.key);
      if (!other) continue;
      if (/Hi\.ts$/.test(name)) entry.en = other.en;
      else entry.hi = other.hi;
    }
  }

  const rows = [];
  for (const [name, file] of [...parsed].sort(([a], [b]) => byName(a, b))) {
    for (const entry of file.entries) rows.push({ ...entry, file: name, rel: file.rel });
  }

  const single = rows.filter((r) => r.marked);
  const singleIds = new Set(single.map((r) => `${r.file}\u0000${r.key}`));
  const marked = [...parsed]
    .filter(([, file]) => file.header)
    .sort(([a], [b]) => byName(a, b));

  const total = single.length + marked.reduce((n, [name, file]) => n + file.entries.filter((e) => !singleIds.has(`${name}\u0000${e.key}`)).length, 0);

  const out = [
    '# Translator check list',
    '',
    'This list shows every interface word whose Hindi waits for a check by a certified translator, a native speaker or a practising advocate. Each row gives the key, the English and the Hindi the app uses now. Write the confirmed Hindi in the last column. Words are grouped by the marked source file. A key with its own mark is listed first, even when its file is marked as a whole, and is not listed twice.',
    '',
    'The separate list in docs/hindi-translator-questions.md covers the words printed in court papers. Those words are not in the interface catalogues and are not listed here.',
    '',
    `Total rows: ${total}.`,
    '',
    '## Keys marked on their own',
    '',
    `Count: ${single.length}.`,
  ];
  if (single.length > 0) out.push('', ...table(single));
  for (const [name, file] of marked) {
    const rows = file.entries
      .filter((e) => !singleIds.has(`${name}\u0000${e.key}`))
      .map((e) => ({ ...e, file: name }));
    out.push('', `## ${file.rel.split(/[\\/]/).join('/')}`, '', `Count: ${rows.length}.`);
    if (rows.length > 0) out.push('', ...table(rows));
  }
  return `${out.join('\n')}\n`;
}

const isMain = process.argv[1] !== undefined && fileURLToPath(import.meta.url) === process.argv[1];
if (isMain) {
  const root = join(dirname(fileURLToPath(import.meta.url)), '..');
  writeFileSync(join(root, OUT), buildTranslatorCheck(root));
  process.stdout.write(`wrote ${OUT}\n`);
}
