// Piece PG3-WEB-FORM: the form for one set of page values. Props and the contract: ../../contractPages.ts.
// Decisions: packages/core/src/pageFormat.ts. Every word comes through `t` (catalogue area pages_form). A field whose
// text cannot be used shows the reason from checkPageValues beside it and is not sent; an emptied field means "the
// standard value" and its key is left out.
import { createContext, useContext, useId, useState } from 'react';
import type { CSSProperties } from 'react';
import { PAPER_OPTIONS } from '@arzi/core/template';
import type { PageNumberPlace } from '@arzi/core/courtFormat';
import { PAGE_LIMITS, SAFE_FONTS } from '@arzi/core/pageFormat';
import type { BodyAlignment, PageProblem, PageValueKey, PageValues } from '@arzi/core/pageFormat';
import { marginRangeProblem, mmToInches, parseMarginText } from '@arzi/core/margins';
import { checkPageValues, standardPageValues } from '@arzi/core/pageSettings';
import type { PageValuesFormProps } from '../../contractPages';

type NumberFieldName = 'topMm' | 'bottomMm' | 'leftMm' | 'rightMm' | 'headerMm' | 'footerMm' | 'fontSizePt'
  | 'lineSpacingMultiple' | 'spaceAfterPt' | 'firstLineIndentMm';

const MARGIN_FIELDS: readonly { field: NumberFieldName; label: string }[] = [
  { field: 'topMm', label: 'pages_form.top' },
  { field: 'bottomMm', label: 'pages_form.bottom' },
  { field: 'leftMm', label: 'pages_form.left' },
  { field: 'rightMm', label: 'pages_form.right' },
  { field: 'headerMm', label: 'pages_form.header' },
  { field: 'footerMm', label: 'pages_form.footer' },
];

const TEXT_FIELDS: readonly { field: NumberFieldName; label: string }[] = [
  { field: 'fontSizePt', label: 'pages_form.font_size' },
  { field: 'lineSpacingMultiple', label: 'pages_form.line_spacing' },
  { field: 'spaceAfterPt', label: 'pages_form.space_after' },
  { field: 'firstLineIndentMm', label: 'pages_form.first_line_indent' },
];

const PLACES: readonly PageNumberPlace[] = ['header_left', 'header_center', 'header_right',
  'footer_left', 'footer_center', 'footer_right'];

const PLACE_LABELS: Readonly<Record<PageNumberPlace, string>> = {
  header_left: 'pages_form.place_header_left',
  header_center: 'pages_form.place_header_center',
  header_right: 'pages_form.place_header_right',
  footer_left: 'pages_form.place_footer_left',
  footer_center: 'pages_form.place_footer_center',
  footer_right: 'pages_form.place_footer_right',
};

const ALIGNMENTS: readonly { value: BodyAlignment; label: string }[] = [
  { value: 'justify', label: 'pages_form.align_justify' },
  { value: 'left', label: 'pages_form.align_left' },
];

// A plain decimal, with a point or a comma as in the margin fields; anything else is "not a number" and is said so
// beside the field.
const numberOf = parseMarginText;

const withValue = (base: PageValues, key: PageValueKey, value: PageValues[PageValueKey] | undefined): PageValues => {
  const next: Record<string, unknown> = { ...base };
  if (value === undefined) delete next[key];
  else next[key] = value;
  return next as PageValues;
};

const notANumber = (key: PageValueKey): PageProblem =>
  ({ key, code: 'not_a_number', messageKey: 'pages_check.not_a_number', params: {} });

const outOfLimit = (limit: { min: number; max: number; unit: 'mm' | 'pt' | 'times' }, code: 'too_small' | 'too_large'): PageProblem =>
  ({ key: 'paper', code, messageKey: `pages_check.${code}`, params: { min: limit.min, max: limit.max, unit: limit.unit } });

// Two chosen values are the same when every field of the one is the field of the other. A paper choice is an object.
const sameValue = (a: unknown, b: unknown): boolean => {
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return a === b;
  const left = a as Record<string, unknown>;
  const right = b as Record<string, unknown>;
  const keys = Object.keys(left);
  return keys.length === Object.keys(right).length && keys.every((key) => sameValue(left[key], right[key]));
};

// The text on the way in: kept here so a half-typed number never leaves the form, and dropped whenever the values
// themselves arrive from outside (a reset, or the screen applying what this form sent), save for the box being typed in.
interface LocalText {
  snapshot: string;
  numbers: Partial<Record<NumberFieldName, string>>;
  otherFont: string | null;
  paper: { width: string; height: string } | null;
  /** The box the advocate is typing in. Its text is never replaced until the box is left. */
  editing: NumberFieldName | 'font' | 'paper' | null;
  /** The margin box whose last text was refused for lying outside 0.25 to 3 inches: its reason stays beside it. */
  rangeNote: NumberFieldName | null;
  /** What the number box being typed in held before the typing began. */
  before?: number | undefined;
  /** The paper that stood before the typing in the custom size boxes began. */
  beforePaper?: PageValues['paper'] | undefined;
}

// True only where the typed margins are kept in DraftMeta's inch margin store (0.25 to 3 inches). Elsewhere, page sets
// and a draft's body page settings, the page values checker's 0 to 80 mm applies and no margin-store range is named.
export const MarginRangeContext = createContext(false);

const groupStyle: CSSProperties = { border: 'none', padding: 0, margin: '0 0 16px', minWidth: 0 };
const legendStyle: CSSProperties = { padding: 0, fontSize: '0.875rem', fontWeight: 600, lineHeight: '20px', marginBottom: 8 };
const fieldStyle: CSSProperties = { marginBottom: 12, minWidth: 0 };
const labelStyle: CSSProperties = { display: 'block', fontSize: 'var(--small-text, 13px)', lineHeight: '20px', marginBottom: 4 };
const controlStyle: CSSProperties = {
  boxSizing: 'border-box', display: 'block', width: '100%', minWidth: 0, padding: '6px 8px', fontSize: '1rem',
};
const problemStyle: CSSProperties = { margin: '4px 0 0', fontSize: 'var(--small-text, 13px)', color: 'var(--danger)' };
const checkRowStyle: CSSProperties = { display: 'flex', alignItems: 'center', gap: 8, minHeight: 44 };
const pairStyle: CSSProperties = { display: 'flex', flexWrap: 'wrap', gap: 12, minWidth: 0 };
const pairFieldStyle: CSSProperties = { ...fieldStyle, flex: '1 1 120px' };

export const PageValuesForm = ({ t, legend, values, standard, paperSize, keepStandardValues, onChange, onReset }:
PageValuesFormProps) => {
  const id = useId();
  const marginRange = useContext(MarginRangeContext);
  const standardValues = standardPageValues(standard, paperSize);
  const snapshot = JSON.stringify(values);
  const [local, setLocal] = useState<LocalText>(() => ({ snapshot, numbers: {}, otherFont: null, paper: null, editing: null,
    rangeNote: null }));
  if (local.snapshot !== snapshot) {
    const { editing } = local;
    setLocal({
      snapshot,
      numbers: editing === null || editing === 'font' || editing === 'paper' ? {} : { [editing]: local.numbers[editing] },
      otherFont: editing === 'font' ? local.otherFont : null,
      paper: editing === 'paper' ? local.paper : null,
      editing,
      rangeNote: null,
      before: local.before,
      beforePaper: local.beforePaper,
    });
  }
  // Leaving a box: a text that was sent, or an empty number, gives way to the stored value; a text with a problem stays.
  const leave = (settled: boolean): void => setLocal((prev) => {
    if (prev.editing === null) return prev;
    if (!settled) return { ...prev, editing: null };
    if (prev.editing === 'font') return { ...prev, otherFont: null, editing: null };
    if (prev.editing === 'paper') return { ...prev, paper: null, editing: null };
    return { ...prev, numbers: { ...prev.numbers, [prev.editing]: undefined }, editing: null };
  });

  const send = (patch: Partial<Record<PageValueKey, PageValues[PageValueKey] | undefined>>): void => {
    const next: Record<string, unknown> = { ...values };
    for (const [key, value] of Object.entries(patch)) {
      if (value === undefined) delete next[key];
      else next[key] = value;
    }
    onChange(next as PageValues);
  };

  // The value the advocate chose, on its way out. On a screen that asks for explicit choices (the draft panel, where a
  // value equal to the standard may still differ from the draft's set) it leaves as it is; elsewhere a value equal to
  // the standard leaves as "the standard value", the key left out, which is what a set means by it.
  const picked = (key: PageValueKey, value: PageValues[PageValueKey] | undefined):
  Partial<Record<PageValueKey, PageValues[PageValueKey] | undefined>> =>
    ({ [key]: keepStandardValues === true || !sameValue(value, standardValues[key]) ? value : undefined });

  // The problem that keeps this field from being sent: its own, or the text room the value would leave. The room is
  // the page's problem and checkPageValues may name any key for it, so it is shown beside the field that changed.
  const problemOf = (key: PageValueKey, candidate: PageValues): PageProblem | null => {
    const problems = checkPageValues(candidate, standard, paperSize);
    return problems.find((problem) => problem.key === key)
      ?? problems.find((problem) => problem.code === 'text_too_narrow' || problem.code === 'text_too_short')
      ?? null;
  };

  // A margin is kept in inches by the margin store and only 0.25 to 3 inches is usable there, though the page values
  // checker allows 0 to 80 mm: a typed side the store would refuse is named beside the field here too.
  const marginOutOfRange = (field: NumberFieldName, mm: number): boolean =>
    marginRange
    && (field === 'topMm' || field === 'bottomMm' || field === 'leftMm' || field === 'rightMm')
    && marginRangeProblem(mmToInches(mm)) !== null;

  const numberField = (field: { field: NumberFieldName; label: string }, style = fieldStyle) => {
    const raw = local.numbers[field.field] ?? (values[field.field] === undefined ? '' : String(values[field.field]));
    const typed = raw.trim() === '';
    const number = typed ? null : numberOf(raw);
    const problem = typed ? null : number === null ? notANumber(field.field) : problemOf(field.field, withValue(values, field.field, number));
    const rangeBad = problem === null && !typed && number !== null && marginOutOfRange(field.field, number);
    const showRange = rangeBad || local.rangeNote === field.field;
    const bad = problem !== null || showRange;
    const fieldId = `${id}-${field.field}`;
    const problemId = `${fieldId}-problem`;
    return (
      <div key={field.field} style={style}>
        <label style={labelStyle} htmlFor={fieldId}>{t(field.label)}</label>
        <input
          id={fieldId}
          style={controlStyle}
          type="text"
          inputMode="decimal"
          value={raw}
          placeholder={String(standardValues[field.field])}
          aria-invalid={bad}
          aria-describedby={bad ? problemId : undefined}
          onChange={(event) => {
            const nextText = event.target.value;
            const before = local.editing === field.field ? local.before : values[field.field];
            // An emptied field stores the standard value: a later refused entry goes back to that, not the old value.
            const nextBefore = nextText.trim() === '' ? standardValues[field.field] : before;
            setLocal((prev) => ({ ...prev, numbers: { ...prev.numbers, [field.field]: nextText }, editing: field.field,
              before: nextBefore, rangeNote: prev.rangeNote === field.field ? null : prev.rangeNote }));
            if (nextText.trim() === '') { send({ [field.field]: undefined }); return; }
            const next = numberOf(nextText);
            // Nor must a text that turns out to be no number ("13" of "13cm"); "13." may still become one.
            if (next === null) {
              if (!/^\d*[.,]?$/.test(nextText.trim()) && values[field.field] !== before) send({ [field.field]: before });
              return;
            }
            // A refused number must not leave its first digits in force ("13" of "130"): the earlier value goes back.
            if (problemOf(field.field, withValue(values, field.field, next)) !== null) {
              if (values[field.field] !== before) send({ [field.field]: before });
              return;
            }
            // Outside 0.25 to 3 inches: not sent, and the reason is shown beside the field. Its first valid digits
            // must not stay in force ("8" of "80"): the earlier value goes back, as with a page-limit problem.
            if (marginOutOfRange(field.field, next)) {
              if (values[field.field] !== before) send({ [field.field]: before });
              return;
            }
            send({ [field.field]: next });
          }}
          onBlur={() => {
            if (rangeBad) {
              setLocal((prev) => ({ ...prev, rangeNote: field.field }));
              leave(true);
            } else {
              leave(problem === null);
            }
          }}
        />
        {bad ? (
          <p id={problemId} role="alert" style={problemStyle}>
            {problem === null ? t('export_panel.margin_range') : t(problem.messageKey, problem.params)}
          </p>
        ) : null}
      </div>
    );
  };

  // Paper: a named size the template offers, or a width and height in mm.
  const standardPaper = standard.paper.options.find((option) => option.size === paperSize);
  const customOpen = local.paper !== null || values.paper?.size === 'custom';
  const fromValues = values.paper?.size === 'custom'
    ? { width: String(values.paper.widthMm), height: String(values.paper.heightMm) }
    : { width: '', height: '' };
  const custom = local.paper ?? fromValues;
  const widthNumber = numberOf(custom.width);
  const heightNumber = numberOf(custom.height);
  const customPaper = widthNumber !== null && heightNumber !== null
    ? { size: 'custom' as const, widthMm: widthNumber, heightMm: heightNumber }
    : null;
  // Each side is checked as it is typed, so a bad width is named before the height is filled in.
  const partProblem = (raw: string, limit: { min: number; max: number; unit: 'mm' | 'pt' | 'times' }): PageProblem | null => {
    if (raw.trim() === '') return null;
    const value = numberOf(raw);
    if (value === null) return notANumber('paper');
    if (value < limit.min) return outOfLimit(limit, 'too_small');
    if (value > limit.max) return outOfLimit(limit, 'too_large');
    return null;
  };
  const paperProblem = partProblem(custom.width, PAGE_LIMITS.paperWidthMm)
    ?? partProblem(custom.height, PAGE_LIMITS.paperHeightMm)
    ?? (customPaper === null ? null : problemOf('paper', withValue(values, 'paper', customPaper)));
  const namedPaper = values.paper === undefined || values.paper.size === 'custom' ? paperSize : values.paper.size;
  const paperWidthId = `${id}-paperWidth`;
  const paperHeightId = `${id}-paperHeight`;
  const paperProblemId = `${id}-paper-problem`;

  const changeCustomNumber = (which: 'width' | 'height', raw: string): void => {
    const next = { ...custom, [which]: raw };
    const beforePaper = local.editing === 'paper' ? local.beforePaper : values.paper;
    setLocal((prev) => ({ ...prev, paper: next, editing: 'paper', beforePaper }));
    const width = numberOf(next.width);
    const height = numberOf(next.height);
    if (width === null || height === null) return;
    const paper = { size: 'custom' as const, widthMm: width, heightMm: height };
    if (problemOf('paper', withValue(values, 'paper', paper)) !== null) {
      // As with the other numbers: a refused size must not leave its first digits in force.
      if (values.paper !== beforePaper) send({ paper: beforePaper });
      return;
    }
    send({ paper });
  };

  // Font: the short safe list, or any other name typed by hand.
  const safe = values.fontFamily !== undefined && SAFE_FONTS.includes(values.fontFamily) ? values.fontFamily : '';
  const otherFont = local.otherFont
    ?? (values.fontFamily !== undefined && !SAFE_FONTS.includes(values.fontFamily) ? values.fontFamily : '');
  const otherOpen = local.otherFont !== null || safe === '';
  const fontOtherId = `${id}-fontOther`;
  const fontOtherProblem = otherFont.trim() === '' ? null
    : problemOf('fontFamily', withValue(values, 'fontFamily', otherFont.trim()));

  const showNumbers = values.pageNumbers ?? standardValues.pageNumbers;
  const place = values.pageNumberPlace ?? standardValues.pageNumberPlace;
  const alignment = values.alignment ?? standardValues.alignment;

  return (
    <div role="group" aria-label={legend} style={{ boxSizing: 'border-box', maxWidth: '100%', minWidth: 0 }}>
      <fieldset style={groupStyle}>
        <legend style={legendStyle}>{t('pages_form.paper')}</legend>
        <div style={fieldStyle}>
          <label style={labelStyle} htmlFor={`${id}-paper`}>{t('pages_form.paper_size')}</label>
          <select
            id={`${id}-paper`}
            style={controlStyle}
            value={namedPaper}
            disabled={customOpen}
            onChange={(event) => {
              const size = event.target.value;
              send(picked('paper', { size: size as typeof paperSize }));
            }}
          >
            {PAPER_OPTIONS.filter((option) => standard.paper.options.some((spec) => spec.size === option.value))
              .map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
          </select>
        </div>
        <div style={checkRowStyle}>
          <input
            id={`${id}-paperCustom`}
            type="checkbox"
            checked={customOpen}
            onChange={(event) => {
              if (!event.target.checked) {
                // A custom size typed here and not yet applied by the parent is sent as unticked too.
                const typedCustom = local.paper !== null
                  && (local.paper.width.trim() !== '' || local.paper.height.trim() !== '');
                setLocal((prev) => ({ ...prev, paper: null }));
                if (values.paper?.size === 'custom' || typedCustom) send({ paper: undefined });
                return;
              }
              setLocal((prev) => ({ ...prev, paper: { width: '', height: '' } }));
            }}
          />
          <label style={{ ...labelStyle, marginBottom: 0 }} htmlFor={`${id}-paperCustom`}>
            {t('pages_form.paper_custom')}
          </label>
        </div>
        {customOpen ? (
          <div style={pairStyle}>
            <div style={pairFieldStyle}>
              <label style={labelStyle} htmlFor={paperWidthId}>{t('pages_form.paper_width')}</label>
              <input
                id={paperWidthId}
                style={controlStyle}
                type="text"
                inputMode="decimal"
                value={custom.width}
                placeholder={standardPaper === undefined ? '' : String(standardPaper.widthMm)}
                aria-invalid={paperProblem !== null}
                aria-describedby={paperProblemId}
                onChange={(event) => changeCustomNumber('width', event.target.value)}
                onBlur={() => leave(customPaper !== null && paperProblem === null)}
              />
            </div>
            <div style={pairFieldStyle}>
              <label style={labelStyle} htmlFor={paperHeightId}>{t('pages_form.paper_height')}</label>
              <input
                id={paperHeightId}
                style={controlStyle}
                type="text"
                inputMode="decimal"
                value={custom.height}
                placeholder={standardPaper === undefined ? '' : String(standardPaper.heightMm)}
                aria-invalid={paperProblem !== null}
                aria-describedby={paperProblemId}
                onChange={(event) => changeCustomNumber('height', event.target.value)}
                onBlur={() => leave(customPaper !== null && paperProblem === null)}
              />
            </div>
            {paperProblem === null ? null : (
              <p id={paperProblemId} role="alert" style={problemStyle}>{t(paperProblem.messageKey, paperProblem.params)}</p>
            )}
          </div>
        ) : null}
      </fieldset>

      <fieldset style={groupStyle}>
        <legend style={legendStyle}>{t('pages_form.margins')}</legend>
        {MARGIN_FIELDS.map((field) => numberField(field))}
      </fieldset>

      <fieldset style={groupStyle}>
        <legend style={legendStyle}>{t('pages_form.text')}</legend>
        <div style={fieldStyle}>
          <label style={labelStyle} htmlFor={`${id}-font`}>{t('pages_form.font')}</label>
          <select
            id={`${id}-font`}
            style={controlStyle}
            value={local.otherFont !== null ? '' : safe}
            onChange={(event) => {
              const name = event.target.value;
              setLocal((prev) => ({ ...prev, otherFont: name === '' ? '' : null }));
              if (name === '') { send({ fontFamily: undefined }); return; }
              send(picked('fontFamily', name));
            }}
          >
            <option value="">{t('pages_form.font_other')}</option>
            {SAFE_FONTS.map((name) => <option key={name} value={name}>{name}</option>)}
          </select>
        </div>
        {otherOpen ? (
          <div style={fieldStyle}>
            <label style={labelStyle} htmlFor={fontOtherId}>{t('pages_form.font_other')}</label>
            <input
              id={fontOtherId}
              style={controlStyle}
              type="text"
              value={otherFont}
              placeholder={String(standardValues.fontFamily)}
              aria-invalid={fontOtherProblem !== null}
              aria-describedby={fontOtherProblem === null ? undefined : `${fontOtherId}-problem`}
              onChange={(event) => {
                const next = event.target.value;
                setLocal((prev) => ({ ...prev, otherFont: next, editing: 'font' }));
                const trimmed = next.trim();
                if (trimmed === '') { send({ fontFamily: undefined }); return; }
                if (problemOf('fontFamily', withValue(values, 'fontFamily', trimmed)) !== null) return;
                send({ fontFamily: trimmed });
              }}
              onBlur={() => leave(otherFont.trim() !== '' && fontOtherProblem === null)}
            />
            {fontOtherProblem === null ? null : (
              <p id={`${fontOtherId}-problem`} role="alert" style={problemStyle}>
                {t(fontOtherProblem.messageKey, fontOtherProblem.params)}
              </p>
            )}
          </div>
        ) : null}
        {TEXT_FIELDS.map((field) => numberField(field))}
        <div style={fieldStyle}>
          <label style={labelStyle} htmlFor={`${id}-alignment`}>{t('pages_form.alignment')}</label>
          <select
            id={`${id}-alignment`}
            style={controlStyle}
            value={alignment}
            onChange={(event) => {
              const choice = event.target.value as BodyAlignment;
              send(picked('alignment', choice));
            }}
          >
            {ALIGNMENTS.map((option) => <option key={option.value} value={option.value}>{t(option.label)}</option>)}
          </select>
        </div>
      </fieldset>

      <fieldset style={groupStyle}>
        <legend style={legendStyle}>{t('pages_form.page_numbering')}</legend>
        <div style={checkRowStyle}>
          <input
            id={`${id}-pageNumbers`}
            type="checkbox"
            checked={showNumbers}
            onChange={(event) => {
              send(picked('pageNumbers', event.target.checked));
            }}
          />
          <label style={{ ...labelStyle, marginBottom: 0 }} htmlFor={`${id}-pageNumbers`}>
            {t('pages_form.page_numbers')}
          </label>
        </div>
        <div style={fieldStyle}>
          <label style={labelStyle} htmlFor={`${id}-place`}>{t('pages_form.page_number_place')}</label>
          <select
            id={`${id}-place`}
            style={controlStyle}
            value={place}
            onChange={(event) => {
              const next = event.target.value as PageNumberPlace;
              send(picked('pageNumberPlace', next));
            }}
          >
            {PLACES.map((value) => <option key={value} value={value}>{t(PLACE_LABELS[value])}</option>)}
          </select>
        </div>
      </fieldset>

      <button
        type="button"
        onClick={() => {
          setLocal({ snapshot, numbers: {}, otherFont: null, paper: null, editing: null, rangeNote: null });
          onReset();
        }}
        style={{ boxSizing: 'border-box', width: '100%', padding: '10px 12px', fontSize: '1rem', cursor: 'pointer' }}
      >
        {t('pages_form.reset')}
      </button>
    </div>
  );
};
