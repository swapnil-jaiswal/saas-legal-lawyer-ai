// M4c: the screen for trying, switching and taking back an AI version, shown inside one row of the models card.
// English only, as the rest of the admin page is today. No model name is typed by hand: the target comes from the
// offered version or the sibling family given in props. Every call is guarded so a double press sends one request,
// and an answer that arrives after the card closed changes nothing and shows no error.
import { useCallback, useEffect, useRef, useState, type FC } from 'react';
import type { AdminCall } from '../contractAdmin';
import type {
  ModelSwitchActAnswer, ModelSwitchBackRequest, ModelSwitchGroup, ModelSwitchLevel, ModelSwitchPrices,
  ModelSwitchRefusal, ModelSwitchSwitchRequest, ModelSwitchTestAnswer, ModelSwitchTestRequest,
} from '../contractAdminLater';
import './ModelsSwitch.css';

/** The build setting: the whole part shows only when VITE_MODELS_SWITCH is "on". Off or absent: exactly as before. */
export const modelsSwitchOn = (
  env: Record<string, string | undefined> = import.meta.env as Record<string, string | undefined>,
): boolean => (env['VITE_MODELS_SWITCH'] ?? '').trim() === 'on';

/** The group a switch acts on, by the function name of a models row. */
export const switchGroupOf = (fn: string): ModelSwitchGroup => {
  if (fn === 'extract') return 'facts';
  if ((fn.startsWith('section.') && fn.length > 'section.'.length)
    || (fn.startsWith('doc.') && fn.length > 'doc.'.length)) return 'draft';
  if (fn.startsWith('reading.') && fn.length > 'reading.'.length) return 'read';
  if (fn === 'revise' || fn === 'revise.changes') return 'change';
  if (fn === 'support_check') return 'support';
  return 'read';
};

/** The level as the wire type writes it: Standard is null, any other word reads as Standard. */
export const switchLevelOf = (level: string | null): ModelSwitchLevel => {
  if (level === 'low' || level === 'medium' || level === 'high') return level;
  return null;
};

/** The four price boxes' words and the link line (assumption: the public Anthropic price page). */
export const PRICE_PAGE_URL = 'https://docs.anthropic.com/en/docs/about-claude/pricing';
export const PRICE_PAGE_LINK = "Check these on Anthropic's price page";

/** The smaller paid calls one test makes, and the tokens assumed per call for the expected cost. */
export const TEST_CALLS = 3;
const INPUT_TOKENS_PER_CALL = 2000;
const OUTPUT_TOKENS_PER_CALL = 500;
export const TEST_MAX_USD = 0.5;
/** A price this many times above or below today's is asked about once with a tick. */
export const FAR_OFF_FACTOR = 3;

export const LEVEL_CHOICES: readonly { value: ModelSwitchLevel; label: string }[] = [
  { value: null, label: 'Standard' },
  { value: 'low', label: 'Low' },
  { value: 'medium', label: 'Medium' },
  { value: 'high', label: 'High' },
];

/** The families of the sibling-version buttons, smallest to largest. Fable is never offered here. */
export const FAMILY_ORDER = ['haiku', 'sonnet', 'opus', 'fable'] as const;
export const NEVER_OFFERED_FAMILY = 'fable';

/** The other family beside a row: only a middle family, the next family up or down named by the news. */
export const otherFamilyOf = (
  group: ModelSwitchGroup, family: string, offered: readonly { id: string; line: string }[],
): { family: string; model: string; raised: boolean } | null => {
  if (group === 'draft') return null;
  const fam = family.toLowerCase();
  const idx = (FAMILY_ORDER as readonly string[]).indexOf(fam);
  if (idx <= 0 || idx >= FAMILY_ORDER.length - 1) return null;
  const cap = (f: string): string => f.charAt(0).toUpperCase() + f.slice(1);
  const find = (f: string): { id: string; line: string } | null =>
    offered.find((o) => o.line.toLowerCase() === f) ?? null;
  const upFam = FAMILY_ORDER[idx + 1] as string;
  const downFam = FAMILY_ORDER[idx - 1] as string;
  if (upFam !== NEVER_OFFERED_FAMILY) {
    const up = find(upFam);
    if (up !== null) return { family: cap(upFam), model: up.id, raised: true };
  }
  const down = find(downFam);
  if (down !== null) return { family: cap(downFam), model: down.id, raised: false };
  return null;
};

/** In words, which functions change together with one switch part. */
export const togetherText = (fns: readonly string[]): string | null => {
  const list = [...new Set(fns)];
  if (list.length === 0) return null;
  if (list.length === 1) return `This change applies to: ${list[0]}.`;
  return `These ${list.length} functions change together: ${list.join(', ')}.`;
};

export const LEVEL_LABEL = 'Thinking level';
export const PRICE_FAR_OFF = "This price is very different from today's. Is it right?";
export const PRICE_UNKNOWN = 'No earlier price is known for this version. Is this one right?';
export const NO_ANSWER_MAYBE = 'No answer came back, so the change may have been made. The list below is read again.';
export const RELOAD_TO_SEE = 'Reload the page to see what is in use.';
export const RUN_TEST = 'Run the test';
export const CANCEL = 'Cancel';
export const TRY_IT = 'Try it';
export const SWITCH_BUTTON = 'Switch';
export const GO_BACK = 'Go back';
export const REASON_LABEL = 'Why do you switch without a comparison?';
export const NOTHING_CHANGED = 'Nothing was changed.';

/** One sentence for each refusal of M4a. */
export const refusalText = (refusal: ModelSwitchRefusal): string => {
  switch (refusal) {
    case 'needs_test': return 'Run the test first.';
    case 'needs_reason': return 'Type a reason of at least 10 letters.';
    case 'needs_verdict':
    case 'drafting_locked': return "Drafted sections can't be changed without a comparison.";
    case 'bad_price': return 'Type all prices as numbers above zero.';
    case 'check_price': return PRICE_FAR_OFF;
    case 'not_usable': return 'These settings would stop drafting. Nothing was changed.';
    case 'nothing_before': return 'There is nothing to go back to.';
    case 'stopped': return 'That version has stopped. Nothing was changed.';
    case 'not_offered': return "This version isn't offered. Press Check now.";
    case 'test_limit': return 'The test limit for today is reached. Nothing was changed.';
    case 'changed': return 'Somebody changed these settings meanwhile. Reload and try again.';
  }
};

/** The failed test words for each reason. */
export const failReasonText = (reason: string): string => {
  switch (reason) {
    case 'format': return 'the answer did not have the right form';
    case 'cut_off': return 'the answer was cut off';
    case 'refused': return 'the provider refused the call';
    case 'request': return 'the request could not be sent';
    default: return 'no answer came back';
  }
};

export const dollars = (usd: number): string => {
  if (!Number.isFinite(usd) || usd < 0) return '$0.00';
  if (usd > 0 && usd < 0.01) return `$${usd.toFixed(4)}`;
  return `$${usd.toFixed(2)}`;
};

/** Expected cost of one test from the typed prices, in dollars. */
export const expectedTestCost = (prices: ModelSwitchPrices): number =>
  TEST_CALLS * (prices.inputPerMillionUsd * INPUT_TOKENS_PER_CALL
    + prices.outputPerMillionUsd * OUTPUT_TOKENS_PER_CALL) / 1_000_000;

/** True when any typed price is FAR_OFF_FACTOR times above or below today's price. */
export const priceFarOff = (prices: ModelSwitchPrices, today: ModelSwitchPrices | null): boolean => {
  if (today === null) return false;
  const pairs: [number | null, number | null][] = [
    [prices.inputPerMillionUsd, today.inputPerMillionUsd],
    [prices.outputPerMillionUsd, today.outputPerMillionUsd],
    [prices.cacheReadPerMillionUsd, today.cacheReadPerMillionUsd],
    [prices.cacheWritePerMillionUsd, today.cacheWritePerMillionUsd],
  ];
  for (const [now, was] of pairs) {
    if (now === null || was === null || was <= 0) continue;
    if (now > was * FAR_OFF_FACTOR || now * FAR_OFF_FACTOR < was) return true;
  }
  return false;
};

export interface SwitchTarget {
  model: string;
  name: string;
}

export interface ModelsSwitchProps {
  group: ModelSwitchGroup;
  /** The model set on this row now. */
  model: string;
  family: string;
  level: ModelSwitchLevel;
  /** The settings revision the row was read at; every answer carries the new one. */
  rev: number;
  /** A newer version offered for this row; null: none offered. */
  offered: SwitchTarget | null;
  /** The other family beside this one: raised true moves up ("Upgrade to <family>"), false down ("Back to <family>"). */
  other: { family: string; model: string; raised: boolean } | null;
  /** Today's prices of the version set here, to fill the boxes; null: the boxes start empty. */
  prices: ModelSwitchPrices | null;
  /** True when a version stood here before, so "Go back" can show. */
  canGoBack: boolean;
  /** In words, the functions that change together with this one switch part (once per group). */
  together?: string | null;
  test(req: ModelSwitchTestRequest): Promise<AdminCall<ModelSwitchTestAnswer>>;
  switchTo(req: ModelSwitchSwitchRequest): Promise<AdminCall<ModelSwitchActAnswer>>;
  back(req: ModelSwitchBackRequest): Promise<AdminCall<ModelSwitchActAnswer>>;
  /** An applied switch or go back: the caller reads the models answer again. */
  onChanged?(rev: number): void;
  /** A refusal "changed": the caller reads the models answer again; the sentence stays on screen. */
  onStale?(): void;
}

type Step = 'idle' | 'form' | 'passed' | 'switched';

const numText = (v: number | null): string => (v === null ? '' : String(v));
const priceNumber = (t: string): number | null => {
  if (!/^(\d+(\.\d+)?|\.\d+)$/.test(t)) return null;
  const n = Number(t);
  if (!Number.isFinite(n) || n <= 0) return null;
  return n;
};
const parsePrice = (text: string): number | 'bad' => {
  const t = text.trim();
  if (t === '') return 'bad';
  const n = priceNumber(t);
  return n === null ? 'bad' : n;
};
const parseOptionalPrice = (text: string): number | null | 'bad' => {
  const t = text.trim();
  if (t === '') return null;
  const n = priceNumber(t);
  return n === null ? 'bad' : n;
};

export const ModelsSwitch: FC<ModelsSwitchProps> = (props) => {
  const { group, model, family, level: levelNow, offered, other, prices, canGoBack } = props;
  const together = props.together ?? null;
  const draftSentence = `Drafted sections stay on ${family}. A change needs a comparison first.`;
  const [step, setStep] = useState<Step>('idle');
  const [target, setTarget] = useState<SwitchTarget | null>(null);
  const [nameNow, setNameNow] = useState(model);
  const [level, setLevel] = useState<ModelSwitchLevel>(levelNow);
  const [inText, setInText] = useState(numText(prices?.inputPerMillionUsd ?? null));
  const [outText, setOutText] = useState(numText(prices?.outputPerMillionUsd ?? null));
  const [readText, setReadText] = useState(numText(prices?.cacheReadPerMillionUsd ?? null));
  const [writeText, setWriteText] = useState(numText(prices?.cacheWritePerMillionUsd ?? null));
  const [seen, setSeen] = useState(false);
  const [priceAsked, setPriceAsked] = useState(false);
  const [awaitingRead, setAwaitingRead] = useState(false);
  const [reason, setReason] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const [passed, setPassed] = useState<{ costUsd: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [revNow, setRevNow] = useState(props.rev);
  const busyRef = useRef(false);
  const aliveRef = useRef(true);
  const backFromRef = useRef<{ rev: number; model: string } | null>(null);

  // Mounted flag first: a late answer after the card closed changes nothing and shows no error.
  useEffect(() => {
    aliveRef.current = true;
    return () => { aliveRef.current = false; };
  }, []);

  // The models answer was read again (after a switch, a go back or a refusal "changed"): take its rev.
  // After a go back that succeeded, only the card read again with the new state unlocks Go back and Switch.
  useEffect(() => {
    setRevNow(props.rev);
    const from = backFromRef.current;
    if (awaitingRead && from !== null && (props.rev !== from.rev || props.model !== from.model)) {
      backFromRef.current = null;
      setAwaitingRead(false);
      setMessage(null);
    }
  }, [props.rev, props.model, awaitingRead]);

  // Any change of the level or of a price takes a pass away on the screen.
  const clearPass = useCallback((): void => {
    setPassed(null);
    setStep((s) => (s === 'passed' ? 'form' : s));
  }, []);

  const typedPrices = (): ModelSwitchPrices | null => {
    const i = parsePrice(inText);
    const o = parsePrice(outText);
    const r = parseOptionalPrice(readText);
    const w = parseOptionalPrice(writeText);
    if (i === 'bad' || o === 'bad' || r === 'bad' || w === 'bad') return null;
    return {
      inputPerMillionUsd: i,
      outputPerMillionUsd: o,
      cacheReadPerMillionUsd: r,
      cacheWritePerMillionUsd: w,
    };
  };

  const start = (t: SwitchTarget): void => {
    setTarget(t);
    setStep('form');
    setPassed(null);
    setMessage(null);
    setSeen(false);
    setPriceAsked(false);
  };

  const cancel = (): void => {
    setStep('idle');
    setTarget(null);
    setPassed(null);
    setMessage(null);
  };

  const runTest = async (): Promise<void> => {
    if (busyRef.current || target === null) return;
    const p = typedPrices();
    if (p === null) {
      setMessage(refusalText('bad_price'));
      return;
    }
    const far = priceFarOff(p, prices);
    if (far && !seen) {
      setMessage(PRICE_FAR_OFF);
      return;
    }
    busyRef.current = true;
    setBusy(true);
    setMessage(null);
    const req: ModelSwitchTestRequest = {
      group, model: target.model, level, prices: p,
      ...(far && seen ? { priceSeen: true as const } : {}),
    };
    let result: AdminCall<ModelSwitchTestAnswer>;
    try {
      result = await props.test(req);
    } catch {
      result = { ok: false, kind: 'network' };
    }
    busyRef.current = false;
    if (!aliveRef.current) return;
    setBusy(false);
    if (!result.ok) {
      setMessage(NOTHING_CHANGED);
      return;
    }
    const v = result.value;
    if ('refused' in v) {
      setMessage(refusalText(v.refused));
      if (v.refused === 'changed') props.onStale?.();
      return;
    }
    if (v.passed) {
      setPassed({ costUsd: v.costUsd });
      setStep('passed');
      return;
    }
    setPassed(null);
    setStep('form');
    setMessage(`Failed: ${failReasonText(v.reason ?? 'no_answer')}. ${NOTHING_CHANGED}`);
  };

  const doSwitch = async (): Promise<void> => {
    if (busyRef.current || awaitingRead || target === null) return;
    const p = typedPrices();
    if (p === null) {
      setMessage(refusalText('bad_price'));
      return;
    }
    const far = priceFarOff(p, prices);
    if (priceAsked && !seen) {
      setMessage(prices === null ? PRICE_UNKNOWN : PRICE_FAR_OFF);
      return;
    }
    busyRef.current = true;
    setBusy(true);
    setMessage(null);
    const req: ModelSwitchSwitchRequest = {
      group, model: target.model, level, prices: p,
      ...((far || priceAsked) && seen ? { priceSeen: true as const } : {}),
      reason, rev: revNow,
    };
    let result: AdminCall<ModelSwitchActAnswer>;
    try {
      result = await props.switchTo(req);
    } catch {
      result = { ok: false, kind: 'network' };
    }
    busyRef.current = false;
    if (!aliveRef.current) return;
    setBusy(false);
    if (!result.ok) {
      if (result.kind === 'network' || (result.kind === 'refused' && result.status >= 500)) {
        setMessage(NO_ANSWER_MAYBE);
        props.onChanged?.(revNow);
        return;
      }
      setMessage(NOTHING_CHANGED);
      return;
    }
    const v = result.value;
    if ('refused' in v) {
      if (v.refused === 'check_price') {
        setPriceAsked(true);
        setMessage(prices === null ? PRICE_UNKNOWN : PRICE_FAR_OFF);
        return;
      }
      setMessage(refusalText(v.refused));
      if (v.refused === 'changed') props.onStale?.();
      return;
    }
    setRevNow(v.rev);
    setNameNow(target.name);
    setStep('switched');
    setPassed(null);
    setMessage(null);
    props.onChanged?.(v.rev);
  };

  const doBack = async (): Promise<void> => {
    if (busyRef.current || awaitingRead) return;
    busyRef.current = true;
    setBusy(true);
    setMessage(null);
    let result: AdminCall<ModelSwitchActAnswer>;
    try {
      result = await props.back({ group, rev: revNow });
    } catch {
      result = { ok: false, kind: 'network' };
    }
    busyRef.current = false;
    if (!aliveRef.current) return;
    setBusy(false);
    if (!result.ok) {
      if (result.kind === 'network' || (result.kind === 'refused' && result.status >= 500)) {
        setMessage(NO_ANSWER_MAYBE);
        props.onChanged?.(revNow);
        return;
      }
      setMessage(NOTHING_CHANGED);
      return;
    }
    const v = result.value;
    if ('refused' in v) {
      setMessage(refusalText(v.refused));
      if (v.refused === 'changed') props.onStale?.();
      return;
    }
    setRevNow(v.rev);
    setNameNow(model);
    backFromRef.current = { rev: props.rev, model };
    setAwaitingRead(true);
    setMessage(RELOAD_TO_SEE);
    props.onChanged?.(v.rev);
  };

  const p = typedPrices();
  const far = p !== null && priceFarOff(p, prices);

  if (step === 'idle') {
    if (offered === null && other === null && !canGoBack && together === null) return null;
    return (
      <div className="admin-switch">
        {together !== null ? <p className="admin-switch__line">{together}</p> : null}
        {offered !== null ? (
          <p className="admin-switch__line">
            <span>Newer version: {offered.name}</span>{' '}
            <button type="button" className="admin-btn" onClick={() => { start(offered); }}>{TRY_IT}</button>
          </p>
        ) : null}
        {group === 'draft' && offered !== null ? (
          <p className="admin-switch__line">{draftSentence}</p>
        ) : null}
        {other !== null ? (
          <p className="admin-switch__line">
            <button
              type="button"
              className="admin-btn"
              onClick={() => { start({ model: other.model, name: other.family }); }}
            >
              {other.raised ? `Upgrade to ${other.family}` : `Back to ${other.family}`}
            </button>
          </p>
        ) : null}
        {canGoBack ? (
          <button type="button" className="admin-btn" onClick={() => { void doBack(); }} disabled={busy || awaitingRead}>
            {GO_BACK}
          </button>
        ) : null}
        {message !== null ? <p className="admin-switch__message" role="alert">{message}</p> : null}
      </div>
    );
  }

  if (step === 'switched') {
    return (
      <div className="admin-switch">
        {together !== null ? <p className="admin-switch__line">{together}</p> : null}
        <p className="admin-switch__line" role="status">
          Now in use: {nameNow}. Calls already running finish on the old version.
        </p>
        {canGoBack ? (
          <button type="button" className="admin-btn" onClick={() => { void doBack(); }} disabled={busy || awaitingRead}>
            {GO_BACK}
          </button>
        ) : null}
        {message !== null ? <p className="admin-switch__message" role="alert">{message}</p> : null}
      </div>
    );
  }

  // 'form' or 'passed' (the level and price boxes stay so a change takes the pass away at once).
  return (
    <div className="admin-switch">
      {together !== null ? <p className="admin-switch__line">{together}</p> : null}
      {target !== null ? <p className="admin-switch__line">Target: {target.name}</p> : null}
      {(group as ModelSwitchGroup) === 'draft' ? (
        <p className="admin-switch__line">{draftSentence}</p>
      ) : null}
      <label className="admin-switch__field">
        <span>{LEVEL_LABEL}</span>
        <select
          aria-label={LEVEL_LABEL}
          value={level === null ? 'standard' : level}
          onChange={(e) => {
            const v = e.target.value;
            setLevel(v === 'low' || v === 'medium' || v === 'high' ? v : null);
            clearPass();
          }}
        >
          {LEVEL_CHOICES.map((c) => (
            <option key={c.label} value={c.value === null ? 'standard' : c.value}>{c.label}</option>
          ))}
        </select>
      </label>
      <label className="admin-switch__field">
        <span>Input price per million tokens (USD)</span>
        <input type="text" inputMode="decimal" value={inText} onChange={(e) => { setInText(e.target.value); clearPass(); setSeen(false); }} />
      </label>
      <label className="admin-switch__field">
        <span>Output price per million tokens (USD)</span>
        <input type="text" inputMode="decimal" value={outText} onChange={(e) => { setOutText(e.target.value); clearPass(); setSeen(false); }} />
      </label>
      <label className="admin-switch__field">
        <span>Cache read price per million tokens (USD)</span>
        <input type="text" inputMode="decimal" value={readText} onChange={(e) => { setReadText(e.target.value); clearPass(); setSeen(false); }} />
      </label>
      <label className="admin-switch__field">
        <span>Cache write price per million tokens (USD)</span>
        <input type="text" inputMode="decimal" value={writeText} onChange={(e) => { setWriteText(e.target.value); clearPass(); setSeen(false); }} />
      </label>
      <p className="admin-switch__line">
        <a href={PRICE_PAGE_URL} target="_blank" rel="noreferrer">{PRICE_PAGE_LINK}</a>
      </p>
      {far || priceAsked ? (
        <label className="admin-switch__field admin-switch__far">
          <input type="checkbox" checked={seen} onChange={(e) => { setSeen(e.target.checked); }} />
          <span>{priceAsked && prices === null ? PRICE_UNKNOWN : PRICE_FAR_OFF}</span>
        </label>
      ) : null}

      {step !== 'passed' ? (
        <>
          <p className="admin-switch__line">
            The test makes {TEST_CALLS} small paid calls. Expected cost: about {dollars(p === null ? 0 : expectedTestCost(p))},
            at most {dollars(TEST_MAX_USD)}.
          </p>
          <div className="admin-switch__buttons">
            <button type="button" className="admin-btn" onClick={() => { void runTest(); }} disabled={busy}>
              {RUN_TEST}
            </button>
            <button type="button" className="admin-btn" onClick={cancel} disabled={busy}>{CANCEL}</button>
          </div>
        </>
      ) : (
        <>
          <p className="admin-switch__line" role="status">Passed. Cost: {dollars(passed?.costUsd ?? 0)}.</p>
          <label className="admin-switch__field">
            <span>{REASON_LABEL}</span>
            <textarea
              aria-label={REASON_LABEL}
              value={reason}
              onChange={(e) => { setReason(e.target.value); }}
            />
          </label>
          <div className="admin-switch__buttons">
            {group !== 'draft' ? (
              <button type="button" className="admin-btn" onClick={() => { void doSwitch(); }} disabled={busy || awaitingRead}>
                {SWITCH_BUTTON}
              </button>
            ) : null}
          </div>
        </>
      )}
      {message !== null ? <p className="admin-switch__message" role="alert">{message}</p> : null}
    </div>
  );
};
