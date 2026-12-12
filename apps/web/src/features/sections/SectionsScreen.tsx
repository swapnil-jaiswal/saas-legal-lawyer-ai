import type { CSSProperties } from 'react';
import type { DocumentId, ModelSectionId, SectionSpec } from '@arzi/core/matter';
import type { SectionsScreenProps } from '../../contract';
import { SectionCard } from './SectionCard';

const documents: readonly { id: DocumentId; label: string }[] = [
  { id: 'petition', label: 'Petition' },
  { id: 'stay', label: 'Stay application' },
];

// Only a model-built section can be drafted or revised; the others are put together by code.
const isModelSection = (spec: SectionSpec): spec is SectionSpec & { id: ModelSectionId } => spec.source === 'model';

const screenStyle: CSSProperties = { boxSizing: 'border-box', maxWidth: '100%', minWidth: 0 };

const tabListStyle: CSSProperties = { display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 12 };

const toolbarStyle: CSSProperties = { display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 12 };

const errorStyle: CSSProperties = { margin: '0 0 12px', color: '#a33', overflowWrap: 'anywhere' };

const emptyStyle: CSSProperties = { margin: 0, fontSize: 13, color: '#666' };

// The sections of one document. State and persistence belong to the workspace: this screen only
// shows what it is given and reports every action through a prop.
// baseParagraphs (the paragraphs a citation sits in) is served by the workspace, which holds the
// CiteOccurrence for each citation; this screen passes the text it is given straight through.
export const SectionsScreen = ({
  catalogue,
  document,
  onDocument,
  sections,
  labels,
  render,
  busy,
  error,
  onGenerate,
  onRevise,
  onSelectRevision,
  onApprove,
  onAnalyzeContradictions,
  onSetBasis,
}: SectionsScreenProps) => {
  // Catalogue order is the order on the page: filter, never sort.
  const shown = catalogue.filter((spec) => spec.document === document);

  return (
    <div style={screenStyle}>
      <div role="tablist" aria-label="Document" style={tabListStyle}>
        {documents.map((entry) => (
          <button
            key={entry.id}
            type="button"
            role="tab"
            aria-selected={document === entry.id}
            onClick={() => onDocument(entry.id)}
          >
            {entry.label}
          </button>
        ))}
      </div>

      <div style={toolbarStyle}>
        <button type="button" onClick={onAnalyzeContradictions} disabled={busy !== null}>
          Check for contradictions
        </button>
      </div>

      {error !== null ? (
        <p role="alert" style={errorStyle}>
          {error}
        </p>
      ) : null}

      {shown.length === 0 ? <p style={emptyStyle}>No sections in this document</p> : null}

      {shown.map((spec) => (
        <SectionCard
          key={spec.id}
          spec={spec}
          draft={sections[spec.id]}
          labels={labels}
          render={render}
          busy={busy === spec.id}
          onGenerate={() => {
            if (isModelSection(spec)) onGenerate(spec.id);
          }}
          onRevise={(instruction) => {
            if (isModelSection(spec)) onRevise(spec.id, instruction);
          }}
          onSelectRevision={(rev) => onSelectRevision(spec.id, rev)}
          onApprove={() => onApprove(spec.id)}
          onSetBasis={(paragraphId, basis) => onSetBasis(spec.id, paragraphId, basis)}
        />
      ))}
    </div>
  );
};
