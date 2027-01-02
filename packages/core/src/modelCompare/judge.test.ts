// K5 blind judge (1.62.0): input/output table, one named test per row of the approved table.
// Every draft, case reference and sentence here is invented; citations are marked '(invented)'.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { K5Answer, K5Question } from './keyTypes';
import { K2_CASES } from './cases';
import { K5_QUESTIONS, buildRequest, combine, readAnswer } from './judge';

const CASE_EN = K2_CASES.find((item) => item.language === 'en')!;
const CASE_HI = K2_CASES.find((item) => item.language === 'hi')!;
const QUESTION: K5Question = K5_QUESTIONS[0]!;

const OLD_DRAFT = [
  'The petitioner filed a representation on 2 April 2024.',
  'The Board received it on 3 April 2024.',
].join('\n');
const NEW_DRAFT = [
  'The petitioner submitted a representation on 2 April 2024.',
  'The Board received it on 4 April 2024.',
].join('\n');
const OLD_LINE = 'The petitioner filed a representation on 2 April 2024.';
const NEW_LINE = 'The petitioner submitted a representation on 2 April 2024.';
const CHANGED_LINE = 'The petitioner filed a representetion on 2 April 2024.';

const answerText = (choice: string, quote: string): string => `CHOICE: ${choice}\nQUOTE: ${quote}`;
const anyAnswer = (choice: K5Answer['choice'], quote = ''): K5Answer => ({ questionId: QUESTION.id, choice, quote });

const filesUnder = (dir: string): string[] => readdirSync(dir).flatMap((name) => {
  if (name === 'node_modules' || name === 'dist') return [];
  const path = join(dir, name);
  return statSync(path).isDirectory() ? filesUnder(path) : /\.ts$/.test(name) && !/\.test\.ts$/.test(name) ? [path] : [];
});

describe('K5 blind judge input/output table', () => {
  // Row 1: request text | never says which side; tells the judge not to reward length; asks X, Y or same plus one quoted line
  it('row 1 request text never says which side, tells the judge not to reward length, and asks X, Y or same plus one quoted line', () => {
    for (const item of K2_CASES) {
      for (const order of ['old-new', 'new-old'] as const) {
        const req = buildRequest(item, QUESTION, OLD_DRAFT, NEW_DRAFT, order);
        expect(req.prompt, `${item.id} ${order}`).not.toMatch(/\bold\b|\bnew\b|old side|new side|old-new|new-old/i);
        expect(req.prompt, `${item.id} ${order}`).toMatch(/do not reward .{0,30}length/i);
        expect(req.prompt, `${item.id} ${order}`).toMatch(/X, Y or same/);
        expect(req.prompt, `${item.id} ${order}`).toMatch(/one line/i);
        expect(req.prompt, `${item.id} ${order}`).toMatch(/quote/i);
        expect(req.prompt, `${item.id} ${order}`).toContain(QUESTION.text);
        expect(req.caseId).toBe(item.id);
        expect(req.questionId).toBe(QUESTION.id);
        expect(req.order).toBe(order);
        expect(req.x).toBe(order === 'old-new' ? OLD_DRAFT : NEW_DRAFT);
        expect(req.y).toBe(order === 'old-new' ? NEW_DRAFT : OLD_DRAFT);
      }
    }
  });

  // Row 2: both orders built | 'old-new' and 'new-old', x/y swapped
  it('row 2 both orders are built as old-new and new-old with x and y swapped', () => {
    const first = buildRequest(CASE_EN, QUESTION, OLD_DRAFT, NEW_DRAFT, 'old-new');
    const second = buildRequest(CASE_EN, QUESTION, OLD_DRAFT, NEW_DRAFT, 'new-old');
    expect(first.order).toBe('old-new');
    expect(second.order).toBe('new-old');
    expect([first.x, first.y]).toEqual([OLD_DRAFT, NEW_DRAFT]);
    expect([second.x, second.y]).toEqual([NEW_DRAFT, OLD_DRAFT]);
    expect([second.y, second.x]).toEqual([first.x, first.y]);
    expect(second.prompt).toContain(NEW_DRAFT);
    expect(second.prompt).toContain(OLD_DRAFT);
  });

  it('row 2 the order pairs X and Y with the sides so they cannot contradict it', () => {
    const req = buildRequest(CASE_EN, QUESTION, OLD_DRAFT, NEW_DRAFT, 'new-old');
    expect(req.order).toBe('new-old');
    expect(req.x).toBe(NEW_DRAFT);
    expect(req.y).toBe(OLD_DRAFT);
    expect(req.prompt.indexOf(NEW_DRAFT)).toBeLessThan(req.prompt.indexOf(OLD_DRAFT));
  });

  // Row 3: answer X with a quote that stands word for word in X | choice X
  it('row 3 answer X with a quote that stands word for word in X reads as choice X', () => {
    const req = buildRequest(CASE_EN, QUESTION, OLD_DRAFT, NEW_DRAFT, 'old-new');
    const answer = readAnswer(answerText('X', OLD_LINE), req);
    expect(answer).toEqual({ caseId: CASE_EN.id, questionId: QUESTION.id, choice: 'X', quote: OLD_LINE });
  });

  // Row 4: quote not in the chosen draft (one letter differs) | 'same'
  it('row 4 a quote not in the chosen draft with one letter different reads as same', () => {
    const req = buildRequest(CASE_EN, QUESTION, OLD_DRAFT, NEW_DRAFT, 'old-new');
    expect(OLD_DRAFT).not.toContain(CHANGED_LINE);
    expect(NEW_DRAFT).not.toContain(CHANGED_LINE);
    const answer = readAnswer(answerText('X', CHANGED_LINE), req);
    expect(answer.choice).toBe('same');
  });

  // Row 5: unreadable answer / no quote | 'same'
  it('row 5 an unreadable answer or an answer without a quote reads as same', () => {
    const req = buildRequest(CASE_EN, QUESTION, OLD_DRAFT, NEW_DRAFT, 'old-new');
    expect(readAnswer('The first draft seems nicer to me.', req).choice).toBe('same');
    expect(readAnswer('', req).choice).toBe('same');
    expect(readAnswer('CHOICE: X', req).choice).toBe('same');
    expect(readAnswer('CHOICE: X\nQUOTE: ', req).choice).toBe('same');
    expect(readAnswer('CHOICE: maybe\nQUOTE: ' + OLD_LINE, req).choice).toBe('same');
  });

  it('row 5 choice same and unreadable answers carry no quote', () => {
    const req = buildRequest(CASE_EN, QUESTION, OLD_DRAFT, NEW_DRAFT, 'old-new');
    expect(readAnswer(answerText('same', OLD_LINE), req)).toEqual({
      caseId: CASE_EN.id,
      questionId: QUESTION.id,
      choice: 'same',
      quote: '',
    });
    expect(readAnswer('CHOICE: maybe\nQUOTE: ' + OLD_LINE, req).quote).toBe('');
    expect(readAnswer(answerText('X', CHANGED_LINE), req).quote).toBe('');
  });

  it('row 3 a lowercase choice letter is read as X or Y', () => {
    const req = buildRequest(CASE_EN, QUESTION, OLD_DRAFT, NEW_DRAFT, 'old-new');
    expect(readAnswer('CHOICE: x\nQUOTE: ' + OLD_LINE, req)).toEqual({
      caseId: CASE_EN.id,
      questionId: QUESTION.id,
      choice: 'X',
      quote: OLD_LINE,
    });
    expect(readAnswer('CHOICE: y\nQUOTE: ' + NEW_LINE, req).choice).toBe('Y');
  });

  it('row 3 a quote must be a whole line of the chosen draft', () => {
    const req = buildRequest(CASE_EN, QUESTION, OLD_DRAFT, NEW_DRAFT, 'old-new');
    expect(readAnswer(answerText('X', 'The petitioner'), req).choice).toBe('same');
    expect(readAnswer(answerText('X', 'The'), req).choice).toBe('same');
    expect(readAnswer(answerText('X', 'representation'), req).choice).toBe('same');
  });

  // Row 6: order 1 says old side, order 2 says old side | winner old side
  it('row 6 when both orders name the old side the winner is the old side', () => {
    const reqOldNew = buildRequest(CASE_EN, QUESTION, OLD_DRAFT, NEW_DRAFT, 'old-new');
    const reqNewOld = buildRequest(CASE_EN, QUESTION, OLD_DRAFT, NEW_DRAFT, 'new-old');
    const fromOrder1 = readAnswer(answerText('X', OLD_LINE), reqOldNew);
    const fromOrder2 = readAnswer(answerText('Y', OLD_LINE), reqNewOld);
    const verdict = combine(fromOrder1, fromOrder2);
    expect(verdict.winner).toBe('old side');
    expect(verdict.questionId).toBe(QUESTION.id);

    const newFromOrder1 = readAnswer(answerText('Y', NEW_LINE), reqOldNew);
    const newFromOrder2 = readAnswer(answerText('X', NEW_LINE), reqNewOld);
    expect(combine(newFromOrder1, newFromOrder2).winner).toBe('new side');
  });

  // Row 7: the two orders disagree | 'same'
  it('row 7 when the two orders disagree the winner is same', () => {
    const reqOldNew = buildRequest(CASE_EN, QUESTION, OLD_DRAFT, NEW_DRAFT, 'old-new');
    const reqNewOld = buildRequest(CASE_EN, QUESTION, OLD_DRAFT, NEW_DRAFT, 'new-old');
    const first = readAnswer(answerText('X', OLD_LINE), reqOldNew);
    const second = readAnswer(answerText('X', NEW_LINE), reqNewOld);
    expect(combine(first, second).winner).toBe('same');
    const third = readAnswer(answerText('Y', NEW_LINE), reqOldNew);
    const fourth = readAnswer(answerText('Y', OLD_LINE), reqNewOld);
    expect(combine(third, fourth).winner).toBe('same');
    expect(combine(first, anyAnswer('same')).winner).toBe('same');
  });

  it('combining answers to different questions gives same', () => {
    const first = { questionId: 'q1-facts', choice: 'X' as const, quote: OLD_LINE };
    const second = { questionId: 'q2-dates', choice: 'Y' as const, quote: NEW_LINE };
    expect(combine(first, second).winner).toBe('same');
  });

  // Row 8: fixed question list, English and Hindi cases get the same questions
  it('row 8 the fixed question list gives English and Hindi cases the same questions', () => {
    expect(K5_QUESTIONS.length).toBeGreaterThan(0);
    expect(new Set(K5_QUESTIONS.map((q) => q.id)).size).toBe(K5_QUESTIONS.length);
    for (const q of K5_QUESTIONS) {
      expect(q.id.trim().length).toBeGreaterThan(0);
      expect(q.text.trim().length).toBeGreaterThan(10);
    }
    const enReq = buildRequest(CASE_EN, QUESTION, OLD_DRAFT, NEW_DRAFT, 'old-new');
    const hiReq = buildRequest(CASE_HI, QUESTION, OLD_DRAFT, NEW_DRAFT, 'old-new');
    expect(hiReq.questionId).toBe(enReq.questionId);
    expect(hiReq.prompt).toContain(QUESTION.text);
    expect(enReq.prompt).toContain(QUESTION.text);
    const enQuestions = K5_QUESTIONS.map((q) => buildRequest(CASE_EN, q, OLD_DRAFT, NEW_DRAFT, 'old-new').questionId);
    const hiQuestions = K5_QUESTIONS.map((q) => buildRequest(CASE_HI, q, OLD_DRAFT, NEW_DRAFT, 'old-new').questionId);
    expect(hiQuestions).toEqual(enQuestions);
    expect(enQuestions).toEqual(K5_QUESTIONS.map((q) => q.id));
  });

  it('row 9 the prompt carries the case source and the allowed provisions for the law question', () => {
    const caseWithLaw = {
      ...CASE_EN,
      allowedLaw: ['The Invented Municipal Act, 2021 (invented)', 'Rule 7 of the Invented Rules (invented)'],
    };
    const lawQuestion = K5_QUESTIONS.find((q) => q.id === 'q4-law')!;
    const lawReq = buildRequest(caseWithLaw, lawQuestion, OLD_DRAFT, NEW_DRAFT, 'old-new');
    expect(lawReq.prompt).toContain(CASE_EN.source);
    for (const law of caseWithLaw.allowedLaw) expect(lawReq.prompt).toContain(law);
    const factsReq = buildRequest(caseWithLaw, QUESTION, OLD_DRAFT, NEW_DRAFT, 'old-new');
    expect(factsReq.prompt).toContain(CASE_EN.source);
  });

  it('row 8 the fixed question list cannot change at run time', () => {
    expect(Object.isFrozen(K5_QUESTIONS)).toBe(true);
    const before = K5_QUESTIONS.length;
    const list = K5_QUESTIONS as unknown as K5Question[];
    try {
      list.push({ id: 'zz', text: 'added at run time' });
    } catch {
      // frozen array rejects changes
    }
    expect(K5_QUESTIONS.length).toBe(before);
  });

  // Row 10: no model name, price, key or send function in the folder (test greps the folder)
  it('row 10 price strings with a currency sign are matched by the scan regex', () => {
    const priceLike = /(?:₹|\$|USD|INR)\s*\d|\bprice\s*[:=]|\bcost\s*[:=]|\bper\s+(?:1k|1000|million)\b/i;
    for (const sample of ["const cost = '₹40,000';", "const price = '₹5';", "const rate = '$0.50 per call';"]) {
      expect(priceLike.test(sample), sample).toBe(true);
    }
  });

  it('row 10 the model comparison folder has no model name, price, key or send function', () => {
    const folder = __dirname;
    const files = filesUnder(folder);
    expect(files.length).toBeGreaterThanOrEqual(4);
    const modelName = /\b(gpt|chatgpt|claude|gemini|llama|mistral|openai|deepseek|anthropic|qwen|grok|sonnet|opus|haiku)\b/i;
    const sendCall = /\bfetch\s*\(|XMLHttpRequest|WebSocket|sendBeacon|https?:\/\/|\baxios\b|\bnode:http/;
    const keyLike = /\b(api[_-]?key|secret[_-]?key|access[_-]?token|bearer\s+[A-Za-z0-9]|password)\b/i;
    const priceLike = /(?:₹|\$|USD|INR)\s*\d|\bprice\s*[:=]|\bcost\s*[:=]|\bper\s+(?:1k|1000|million)\b/i;
    for (const file of files) {
      const text = readFileSync(file, 'utf8');
      expect(text, `${file} model name`).not.toMatch(modelName);
      expect(text, `${file} send function`).not.toMatch(sendCall);
      expect(text, `${file} key`).not.toMatch(keyLike);
      if (!file.endsWith('keyTypes.ts')) {
        expect(text, `${file} price`).not.toMatch(priceLike);
      }
    }
  });
});
