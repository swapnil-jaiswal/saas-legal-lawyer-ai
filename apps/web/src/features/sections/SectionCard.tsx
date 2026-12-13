import { useId } from 'react';
import type { CSSProperties } from 'react';
import type { Basis, SectionDraft, SectionId, SectionRevision, SectionSpec } from '@arzi/core/matter';
import { revisionInForce } from '@arzi/core/sections';

// A paragraph on oath needs a basis (personal knowledge, records or legal advice); no other
// section does. A stay application carries its own affidavit, so that section is sworn too.
const SWORN: readonly SectionId[] = ['affidavit', 'verification', 'stay_affidavit'];

// The verification is sworn on the facts, paragraph by paragraph, and buildSectionRequest refuses it while one of them
// has no basis. So the facts ask for one too, though nothing but the verification needs it.
const ASKS_BASIS: readonly SectionId[] = [...SWORN, 'facts'];
const FACTS_BASIS_HINT = 'The verification is sworn on these paragraphs. Choose a basis for each before you generate it.';

const basisOptions: readonly { value: Basis; label: string }[] = [
  { value: 'personal_knowledge', label: 'Personal knowledge' },
  { value: 'records', label: 'Records' },
  { value: 'legal_advice', label: 'Legal advice' },
];

const cardStyle: CSSProperties = {
  boxSizing: 'border-box',
  maxWidth: '100%',
  marginBottom: 16,
  padding: 12,
  border: '1px solid #d0d0d0',
  borderRadius: 8,
};

const headerStyle: CSSProperties = { display: 'flex', flexWrap: 'wrap', alignItems: 'baseline', gap: 8, marginBottom: 8 };

const titleStyle: CSSProperties = { margin: 0, fontSize: 17, wordBreak: 'break-word' };

const staleStyle: CSSProperties = { margin: 0, fontSize: 13, color: '#8a5a00', minWidth: 0 };

const staleBadgeStyle: CSSProperties = {
  display: 'inline-block',
  padding: '1px 6px',
  border: '1px solid #d9a300',
  borderRadius: 4,
  fontWeight: 600,
};

const paragraphListStyle: CSSProperties = { listStyle: 'none', margin: 0, padding: 0, maxWidth: '100%' };

const paragraphStyle: CSSProperties = { marginBottom: 12, minWidth: 0, maxWidth: '100%' };

const paragraphTextStyle: CSSProperties = { display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'baseline', minWidth: 0 };

const paragraphLabelStyle: CSSProperties = { flex: 'none', fontWeight: 600, fontSize: 13, color: '#555' };

const paragraphBodyStyle: CSSProperties = {
  flex: '1 1 12rem',
  minWidth: 0,
  whiteSpace: 'pre-wrap',
  overflowWrap: 'anywhere',
};

const fieldStyle: CSSProperties = { marginBottom: 8, minWidth: 0, maxWidth: '100%' };

const labelStyle: CSSProperties = { display: 'block', fontSize: 13, marginBottom: 4 };

const controlStyle: CSSProperties = {
  boxSizing: 'border-box',
  display: 'block',
  width: '100%',
  minWidth: 0,
  padding: '6px 8px',
  fontSize: 16,
};

const buttonRowStyle: CSSProperties = { display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' };

const emptyStyle: CSSProperties = { margin: 0, fontSize: 13, color: '#666' };

export interface SectionCardProps {
  spec: SectionSpec;
  draft: SectionDraft | undefined;
  // Paragraph id to the label the advocate reads (A, 1, 2 ...), never a number from the model.
  labels: ReadonlyMap<string, string>;
  // Turns stored paragraph text into text for the screen: cross-references and citation markers.
  render(text: string): string;
  busy: boolean;
  // What the advocate has typed towards a revision of this section. It is the workspace's, so it outlives a
  // card that is unmounted by a change of tab or document.
  instruction: string;
  onGenerate(): void;
  onRevise(instruction: string): void;
  onInstruction(text: string): void;
  onSelectRevision(rev: number): void;
  onApprove(): void;
  // null: every paragraph of the section that has no basis yet.
  onSetBasis(paragraphId: string | null, basis: Basis): void;
}

// One section of the document. Controlled from the workspace: every action is a prop and nothing
// here reads a store or the network. The template, the numbering and the labels arrive already
// decided, so the card holds no court-format default of its own.
export const SectionCard = ({
  spec,
  draft,
  labels,
  render,
  busy,
  instruction,
  onGenerate,
  onRevise,
  onInstruction,
  onSelectRevision,
  onApprove,
  onSetBasis,
}: SectionCardProps) => {
  const fieldId = useId();

  const approved = draft !== undefined && draft.status === 'approved';
  const stale = draft !== undefined && draft.status === 'stale';
  // A section built by code (cause title, list of dates) is never drafted by the model.
  const canGenerate = spec.source === 'model';
  const asksBasis = ASKS_BASIS.includes(spec.id);
  const instructionIsBlank = instruction.trim().length === 0;

  const revisions: SectionRevision[] = draft ? draft.revisions : [];
  // One rule for every reader of a draft: the revision in force is the one revisionInForce names, never a search
  // of this card's own. An old record with two revisions numbered 1 is read here as the checks and the export read it.
  const current: SectionRevision | null = revisionInForce(draft);
  const withoutBasis = asksBasis && current !== null ? current.paragraphs.filter((p) => p.basis === null).length : 0;

  return (
    <section aria-label={spec.title} style={cardStyle}>
      <div style={headerStyle}>
        <h2 style={titleStyle}>{spec.title}</h2>
        {stale ? (
          <p style={staleStyle}>
            <span style={staleBadgeStyle}>Stale</span>{' '}
            <span>{draft.staleBecause}</span>
          </p>
        ) : null}
      </div>

      {draft === undefined ? (
        <p style={emptyStyle}>No draft yet</p>
      ) : (
        <ul style={paragraphListStyle}>
          {current === null
            ? null
            : current.paragraphs.map((paragraph) => (
                <li key={paragraph.id} style={paragraphStyle}>
                  <div style={paragraphTextStyle}>
                    {labels.has(paragraph.id) ? (
                      <span style={paragraphLabelStyle}>{labels.get(paragraph.id)}</span>
                    ) : null}
                    <span style={paragraphBodyStyle}>{render(paragraph.text)}</span>
                  </div>
                  {asksBasis ? (
                    <div style={{ ...fieldStyle, marginTop: 6 }}>
                      <label style={labelStyle} htmlFor={`${fieldId}-basis-${paragraph.id}`}>
                        Basis
                      </label>
                      <select
                        id={`${fieldId}-basis-${paragraph.id}`}
                        style={controlStyle}
                        value={paragraph.basis ?? ''}
                        onChange={(event) => onSetBasis(paragraph.id, event.target.value as Basis)}
                      >
                        <option value="">Not set</option>
                        {basisOptions.map((option) => (
                          <option key={option.value} value={option.value}>
                            {option.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  ) : null}
                </li>
              ))}
        </ul>
      )}

      {withoutBasis > 0 ? (
        <div style={fieldStyle}>
          {spec.id === 'facts' ? <p style={emptyStyle}>{FACTS_BASIS_HINT}</p> : null}
          {withoutBasis > 1 ? (
            <>
              <label style={labelStyle} htmlFor={`${fieldId}-basis-all`}>
                Set every paragraph that has no basis to
              </label>
              <select
                id={`${fieldId}-basis-all`}
                style={controlStyle}
                value=""
                onChange={(event) => {
                  if (event.target.value !== '') onSetBasis(null, event.target.value as Basis);
                }}
              >
                <option value="">Choose a basis</option>
                {basisOptions.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </>
          ) : null}
        </div>
      ) : null}

      {canGenerate ? (
        <div style={buttonRowStyle}>
          <button type="button" onClick={onGenerate} disabled={busy}>
            Generate
          </button>
        </div>
      ) : null}

      {canGenerate && draft !== undefined && revisions.length > 0 ? (
        <div style={{ marginTop: 12 }}>
          <div style={fieldStyle}>
            <label style={labelStyle} htmlFor={`${fieldId}-revision`}>
              Revision
            </label>
            <select
              id={`${fieldId}-revision`}
              style={controlStyle}
              value={String(current === null ? draft.currentRev : current.rev)}
              onChange={(event) => onSelectRevision(Number(event.target.value))}
            >
              {revisions.map((revision, index) => (
                <option key={`${revision.rev}-${index}`} value={String(revision.rev)}>
                  Revision {revision.rev}
                </option>
              ))}
            </select>
          </div>

          <div style={fieldStyle}>
            <label style={labelStyle} htmlFor={`${fieldId}-instruction`}>
              Revision instruction
            </label>
            <textarea
              id={`${fieldId}-instruction`}
              style={{ ...controlStyle, font: 'inherit' }}
              rows={2}
              value={instruction}
              onChange={(event) => onInstruction(event.target.value)}
            />
          </div>

          <div style={buttonRowStyle}>
            <button
              type="button"
              onClick={() => onRevise(instruction.trim())}
              disabled={instructionIsBlank || busy}
            >
              Revise
            </button>
            <button type="button" onClick={onApprove} disabled={busy}>
              {approved ? 'Approved' : 'Approve'}
            </button>
          </div>
        </div>
      ) : null}
    </section>
  );
};
