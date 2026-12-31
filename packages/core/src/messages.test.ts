import { describe, expect, it } from 'vitest'
import { messageFor, messageIn } from './messages'
import type { MessageKey } from './signatures45'

// Typed list: adding a MessageKey to the contract without adding it here fails to compile, and so does a stray key.
const KEYS: Record<MessageKey, true> = {
  bad_request: true, unauthenticated: true, not_allowed: true, origin_not_allowed: true, not_found: true,
  method_not_allowed: true, quota_exceeded: true, spend_ceiling_reached: true, ik_cap_reached: true,
  document_used_up: true, dictation_paused: true, dictation_service_busy: true, dictation_piece_failed: true,
  service_paused: true, rate_limited: true, bonus_cap_reached: true, limit_reached: true,
  upstream_unavailable: true, upstream_busy: true, internal: true, payload_too_large: true, not_configured: true, upstream_error: true,
  upstream_timeout: true, network: true, unmasked_name: true, invalid_output: true,
  template_unconfirmed: true, template_fallback: true, index_pages_by_field: true, annexure_gap: true, ref_missing: true,
  placeholder_missing: true, section_missing: true, section_not_printed: true, annexures_not_listed: true, revision_missing: true,
  earlier_petition_unset: true, earlier_petition_conflict: true, earlier_petition: true, verification_empty: true, verification_missing: true, verification_numbers: true, dates_not_confirmed: true,
  citations: true, sworn_basis: true, annexures: true, impugned_order_missing: true, impugned_order_suggested: true, impugned_decree_missing: true, appeal_particulars: true, details_missing: true, filed_under_missing: true, required_answer_missing: true, required_date_missing: true, party_role_missing: true, party_side_missing: true, format_unconfirmed: true,
  import_pending: true, cheque_demand_missing: true, cheque_demand_unclear: true, cheque_demand_amount: true,
  notice_side_words: true, notice_court_words: true, registry_defects: true, doctype_unknown: true, template_invalid: true, sections_missing: true,
  dates_unconfirmed: true, dates_not_printed: true,
  refs_missing: true, token_unknown: true, placeholder_left: true,
  register_undecided: true, register_redraft: true, register_unread: true,
  counter_paragraphs_unanswered: true,
  imported: true, imported_old_font: true, pdf_attached_not_read: true, imported_footnotes_left: true, unreadable: true, unsupported: true, empty: true,
  attached: true, not_attached: true, scanned_not_read: true, referenced_not_listed: true, listed_not_referenced: true,
  gate_blocked: true, write_failed: true, save_failed: true,
}
const ALL = Object.keys(KEYS) as MessageKey[]
const GATE: MessageKey[] = ['citations', 'sworn_basis', 'revision_missing', 'annexures', 'impugned_order_missing', 'appeal_particulars', 'details_missing',
  'filed_under_missing', 'required_answer_missing', 'required_date_missing', 'earlier_petition', 'party_role_missing',
  'sections_missing', 'dates_unconfirmed', 'dates_not_printed', 'format_unconfirmed', 'import_pending', 'cheque_demand_missing', 'cheque_demand_unclear', 'cheque_demand_amount', 'notice_side_words', 'notice_court_words',
  'registry_defects', 'doctype_unknown', 'template_invalid', 'refs_missing', 'token_unknown', 'placeholder_left', 'verification_numbers',
  // C6b: the two case register items, added at the end of the gate list.
  'register_undecided', 'register_redraft', 'register_unread', 'counter_paragraphs_unanswered']
const LOOKUP_FAILED: MessageKey[] = ['upstream_unavailable', 'upstream_error', 'upstream_timeout', 'network', 'internal']

describe('messageFor', () => {
  it('has a non-empty message for every key', () => {
    expect(ALL.length).toBe(92) // 88 at the join base + earlier_petition, impugned_decree_missing and impugned_order_suggested (ours) + notice_court_words (1.57.1)
    for (const k of ALL) {
      const m = messageFor(k)
      expect(typeof m, k).toBe('string')
      expect(m.trim().length, k).toBeGreaterThan(10)
    }
  })

  it('every message is under 160 characters, starts with a capital and ends with a full stop', () => {
    for (const k of ALL) {
      const m = messageFor(k)
      expect(m.length, k).toBeLessThan(160)
      expect(m, k).toMatch(/^[A-Z]/)
      expect(m, k).toMatch(/[^.]\.$/)
      expect(m, k).toBe(m.trim())
    }
  })

  it('no message holds a code, an underscore or stack words', () => {
    for (const k of ALL) {
      const m = messageFor(k)
      expect(m, k).not.toContain('_')
      expect(m, k).not.toMatch(/error code|\bcode\b|stack|exception|undefined|\bnull\b|NaN|TypeError|\bat \w+\.\w+|[{}<>`]/i)
      expect(m, k).not.toMatch(/\b[1-5]\d\d\b/)
    }
  })

  it('a failed lookup is never worded as not found', () => {
    const notFound = messageFor('not_found')
    for (const k of LOOKUP_FAILED) {
      expect(messageFor(k), k).not.toMatch(/not found|no such|does not exist/i)
      expect(messageFor(k), k).not.toBe(notFound)
    }
  })

  it('each gate item says which step to take, not just that export is blocked', () => {
    const texts = GATE.map((k) => messageFor(k))
    expect(new Set(texts).size).toBe(GATE.length)
    for (const t of texts) {
      expect(t).not.toBe(messageFor('gate_blocked'))
      expect(t.replace(/\b(export|download|is|are|was|blocked|the|file)\b|[^a-z]/gi, '').length).toBeGreaterThan(8)
    }
  })

  it('asks for a check of the printed file when part of the court format is unconfirmed, in English and Hindi', () => {
    const en = messageFor('template_unconfirmed');
    expect(en).not.toMatch(/confirm it in the template/i);
    expect(en).toMatch(/check the printed file/i);
    const hi = messageIn('hi', 'template_unconfirmed');
    expect(hi).not.toContain('प्रारूप में उसकी पुष्टि करें');
    expect(hi).toContain('छपी फ़ाइल');
  });

  it('asks the advocate to check the printed file when the format is not confirmed, in English and Hindi', () => {
    const en = messageFor('format_unconfirmed');
    expect(en).not.toMatch(/confirm it in the template/i);
    expect(en).toMatch(/check the printed file/i);
    const hi = messageIn('hi', 'format_unconfirmed');
    expect(hi).not.toContain('प्रारूप में उसकी पुष्टि करें');
    expect(hi).toContain('छपी फ़ाइल');
  });

  it('asks to add the annexure first when the annexure list is empty, in English and Hindi', () => {
    expect(messageFor('impugned_order_suggested')).toMatch(/add an annexure/i);
    expect(messageIn('hi', 'impugned_order_suggested')).toContain('संलग्नक जोड़ें');
  });

  it('names the suggested impugned order annexure so the lawyer knows what to add, in English and Hindi', () => {
    expect(messageFor('impugned_order_suggested')).toMatch(/Impugned order/);
    expect(messageFor('impugned_order_suggested')).toMatch(/suggested/i);
    expect(messageIn('hi', 'impugned_order_suggested')).toContain('आक्षेपित आदेश');
  });

  it('the unconfirmed layout is a quiet note about the court registry, never a step that stops the download', () => {
    expect(messageFor('format_unconfirmed')).toBe(
      "This court's layout has not been confirmed by its registry. Check the printed file, margins and headings against a filed paper.")
    expect(messageIn('hi', 'format_unconfirmed')).not.toBe(messageFor('format_unconfirmed'))
  })

  it('the message depends only on the key: one parameter, same text every time', () => {
    expect(messageFor.length).toBeLessThanOrEqual(1)
    for (const k of ALL) expect(messageFor(k)).toBe(messageFor(k))
  })

  it('import and annexure status texts are distinct within their group', () => {
    const imports: MessageKey[] = ['imported', 'imported_old_font', 'imported_footnotes_left', 'pdf_attached_not_read', 'unreadable', 'unsupported', 'empty']
    const statuses: MessageKey[] = ['attached', 'not_attached', 'scanned_not_read', 'referenced_not_listed', 'listed_not_referenced']
    expect(new Set(imports.map((k) => messageFor(k))).size).toBe(imports.length)
    expect(new Set(statuses.map((k) => messageFor(k))).size).toBe(statuses.length)
  })
})

describe('empty details say where each one stands', () => {
  it('names the Case details step and the Parties step, in both languages', () => {
    const en = messageFor('details_missing');
    expect(en).toContain('Case details');
    expect(en).toContain('Parties');
    const hi = messageIn('hi', 'details_missing');
    expect(hi).toContain('मुकदमे का विवरण');
    expect(hi).toContain('पक्षकार');
  });
});

describe('one spelling for one paper in Hindi', () => {
  it('spells the affidavit of a missing verification as the other screens do', () => {
    expect(messageIn('hi', 'verification_missing')).toContain('शपथपत्र');
    expect(messageIn('hi', 'verification_missing')).not.toContain('शपथ-पत्र');
  });
});
