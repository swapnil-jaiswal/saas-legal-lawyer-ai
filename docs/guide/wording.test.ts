// The guide goes into a public repository, so the wording rules of the worker
// rules apply to it as much as to code: plain English in short sentences, made-up
// names only, no real citation, no real number, no company or model name beyond
// the four the brief allows.
//
// The privacy rules are not copied here. `scanText` from scripts/privacy-check.mjs
// is the same function `npm run privacy` runs, so a page that passes here passes
// there. Two tests below prove the rules still bite: a citation and a mobile
// number put together from parts are both refused, so a clean guide is a real
// result and not a silent exemption.
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { scanText } from '../../scripts/privacy-check.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));

/** The README and every page: the whole guide, and nothing else in this folder. */
const GUIDE_FILES: readonly string[] = readdirSync(HERE)
  .filter((name) => name.endsWith('.md'))
  .sort();

const read = (file: string): string => readFileSync(join(HERE, file), 'utf8');

/** Companies, products and models the guide may not name. */
const FORBIDDEN = [
  'anthropic',
  'openai',
  'claude',
  'chatgpt',
  'gemini',
  'deepseek',
  'llama',
  'mistral',
  'cloudflare',
  'react',
  'vitest',
  'github',
  'whatsapp',
  'outlook',
  'chrome',
  'firefox',
  'safari',
  'zoom',
  'android',
  'iphone',
];

/** Surnames that belong to real people, so a page may not use them. */
const REAL_SURNAMES = /\b(Sharma|Verma|Singh|Gupta|Kumar|Yadav|Mishra|Pandey|Tiwari|Agarwal|Joshi|Chauhan)\b/;

/** The words of the forbidden list that the text names. */
const namedWords = (text: string): string[] => {
  const lower = text.toLowerCase();
  return FORBIDDEN.filter((word) => lower.includes(word));
};

/** The longest sentence of a page, in words, with the markdown marks taken out. */
const longestSentence = (text: string): { words: number; sentence: string } => {
  const plain = text.replace(/[#*`>|\\]/g, ' ').replace(/\s+/g, ' ');
  // The danda closes a Hindi sentence just as the full stop closes an English one.
  return plain.split(/(?<=[.!?।])\s+/).reduce(
    (longest, sentence) => {
      const words = sentence.trim().split(' ').length;
      return words > longest.words ? { words, sentence: sentence.trim() } : longest;
    },
    { words: 0, sentence: '' },
  );
};

describe('the wording of the guide', () => {
  it('covers the README and all thirty-three pages', () => {
    expect(GUIDE_FILES).toContain('README.md');
    expect(GUIDE_FILES[0]).toBe('01-first-petition.md');
    expect(GUIDE_FILES.length).toBe(34);
  });

  for (const file of GUIDE_FILES) {
    describe(file, () => {
      const text = read(file);

      it('passes the repository privacy rules as they stand', () => {
        // A citation, an address, a number or a key shape would come back as a finding.
        expect(scanText(file, text)).toEqual([]);
      });

      it('names a company or a model only where the brief allows it', () => {
        expect(namedWords(text)).toEqual([]);
      });

      it('uses made-up people and no real surname', () => {
        expect(REAL_SURNAMES.test(text)).toBe(false);
      });

      it('links to nothing outside the guide, and names one address only', () => {
        expect(text.includes('http')).toBe(false);
        expect(text.includes('www.')).toBe(false);
        const addresses = [...text.matchAll(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+/g)].map((match) => match[0]);
        expect(addresses.filter((address) => address !== 'advocate@example.com')).toEqual([]);
      });

      it('keeps sentences short, as the worker rules ask', () => {
        const longest = longestSentence(text);
        expect(longest.words, longest.sentence).toBeLessThan(45);
      });
    });
  }
});

describe('the privacy rules still bite', () => {
  it('refuses a citation put together from parts', () => {
    const citation = ['(2031)', '4', 'SCC', '912'].join(' ');
    expect(scanText('sample.md', `See ${citation} at page four.`).map((finding) => finding.rule)).toContain('citation');
  });

  it('refuses a mobile number put together from parts', () => {
    const number = ['98765', '43210'].join(' ');
    expect(scanText('sample.md', `Call ${number} in the morning.`).map((finding) => finding.rule)).toContain('phone');
  });

  it('refuses an address that is not the allowed one, and takes the allowed one', () => {
    const other = ['mail', 'to'].join('') + '@' + ['example', 'org'].join('.');
    expect(scanText('sample.md', `Write to ${other} today.`).map((finding) => finding.rule)).toContain('email');
    expect(scanText('sample.md', 'Write to advocate@example.com.')).toEqual([]);
  });

  it('refuses a key shape put together from parts', () => {
    const key = ['sk-', 'live', 'abcdefghijklmnopqrstuvwxyz0123'].join('');
    expect(scanText('sample.md', `token ${key}`).map((finding) => finding.rule)).toContain('api_key');
  });
});

// Each rule below is the one the pages are held to, so each is attacked here with
// words that must fail it. A rule that cannot fail is a rule that checks nothing.
describe('the wording rules, attacked', () => {
  it('catches a model or company name wherever it sits in a sentence', () => {
    expect(namedWords('Powered by Vitest')).toEqual(['vitest']);
    expect(namedWords('open it in Chrome and print')).toEqual(['chrome']);
    expect(namedWords('MICROSOFT WORD')).toEqual([]);
    expect(namedWords('Google Drive and Google keep the copy')).toEqual([]);
    expect(namedWords('search Indian Kanoon')).toEqual([]);
  });

  it('catches a real surname but not a made-up one', () => {
    expect(REAL_SURNAMES.test('Rakesh Singh filed it')).toBe(true);
    expect(REAL_SURNAMES.test('Zorvan Quillfeather, Mirel Tandakar and Rovan Selk')).toBe(false);
  });

  it('measures the longest sentence, not the whole page', () => {
    expect(longestSentence('One two three. Four five six seven.').words).toBe(4);
    // A heading carries no full stop, so it is read with the words that follow it.
    expect(longestSentence('## A heading\n\nOne two. Three.').words).toBe(4);
    expect(longestSentence('x '.repeat(60)).words).toBe(60);
  });

  it('counts a Hindi sentence closed by the danda on its own, not with the next one', () => {
    expect(longestSentence('एक दो तीन। चार पाँच छह सात।').words).toBe(4);
  });

  it('counts a quoted sentence as words, so a long quote is not free', () => {
    const long = `Press "${'word '.repeat(50)}" now.`;
    expect(longestSentence(long).words).toBeGreaterThan(45);
  });
});
