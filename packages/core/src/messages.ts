// Plain-English text for every MessageKey: what happened and what to do about it. No key echoes matter text, a name,
// a file name or any input, because no parameter carries one. The record is keyed by the contract union, so a key
// added to the contract fails to compile until its message is written here. messageIn is the same text in the
// interface language the advocate chose: Hindi comes from messagesHi.ts, key for key.
import type { MessageKey, MessageFor } from './signatures45';
import type { UiLang } from './signaturesNext';
import { DOCUMENT_USED_UP_WORDS } from './reading/docUsedUp';
import { hindiMessageFor, HINDI_EARLIER_PETITION_STOP_TEXTS } from './messagesHi';

const TEXTS: Readonly<Record<MessageKey, string>> = {
  // Requests the relay turned down.
  bad_request: 'The request could not be understood. Reload the page and try again.',
  unauthenticated: 'You are signed out. Sign in again to carry on.',
  not_allowed: 'Your account may not do this. Ask the person who owns the account for access.',
  origin_not_allowed: 'This page may not talk to the service. Open the app from its usual address and try again.',
  not_found: 'That item was not found. It may have been deleted, so go back and choose another.',
  method_not_allowed: 'This address does not accept that action. Use the buttons in the app instead.',
  quota_exceeded: 'You have used your allowance for this month. Wait for the month to start again, or ask for more.',
  spend_ceiling_reached: 'The spending limit for this month is reached. Raise the limit or wait for the next month.',
  // A finished reading is not a spent month: the words come from the reading piece's own file, in both languages.
  document_used_up: DOCUMENT_USED_UP_WORDS.en,
  dictation_paused: "Today's dictation time is used up. It starts again tomorrow.",
  dictation_service_busy: 'The speech service is busy. Try again in a little while.',
  dictation_piece_failed: 'The speech service failed on this piece and no text was made. Try again to send it as a new piece.',
  // The relay's only Indian Kanoon cap is the month's (ledger claimIk): the same words as relay_fault.ik.cap.*.
  ik_cap_reached: 'You have used all the research searches your account allows this month.',
  service_paused: 'This service is paused for now by the person who runs the app. Try again later.',
  rate_limited: 'Too many changes in a short time. Wait a while, then try again.',
  bonus_cap_reached: 'That is more extra allowance than can be given. Choose a smaller amount.',
  limit_reached: 'You have reached one of your drafting limits. Your finished work is saved. Ask your administrator if you need more.',
  upstream_unavailable: 'A service the app needs cannot be reached right now. Try again in a few minutes.',
  upstream_busy: 'The service was busy and did not finish this call. Try again in a minute.',
  internal: 'Something went wrong on our side. Try again, and tell the person who runs the app if it repeats.',
  payload_too_large: 'The text you sent is too long. Shorten it and try again.',
  not_configured: 'This feature is not set up yet. Ask the person who runs the app to finish the setup.',
  upstream_error: 'A service the app needs sent a bad answer. Try again in a few minutes.',
  upstream_timeout: 'A service the app needs took too long to answer. Try again in a few minutes.',

  // The browser's own checks.
  network: 'Your device is offline or the connection dropped. Check the connection and try again.',
  unmasked_name: 'A real name is still in the text. Mask every name before you send this.',
  invalid_output: 'The draft that came back could not be used. Try again, or make the section shorter.',

  // Warnings about the document being built.
  template_unconfirmed: 'Part of the court format is not confirmed. Check the printed file against your court\'s format before you export.',
  template_fallback: 'The template you picked was not available, so the default one was used. Check the format before you export.',
  index_pages_by_field: 'The page column is empty when the file opens. Press Ctrl+A and then F9 in Word to fill it in. Annexure rows have no page number here, so write them in by hand.',
  annexure_gap: 'An annexure in the text has no file behind it. Attach the file, or remove the mention, before you export.',
  ref_missing: 'A reference in the text points to nothing. Fix it or remove it before you export.',
  placeholder_missing: 'A placeholder has no value yet. Fill in the missing detail before you export.',
  section_missing: 'A section of the draft is empty. Write it, or remove it, before you export.',
  earlier_petition_unset: 'Choose whether an earlier petition on this cause was filed. Until you do, the file prints the cases you recorded and declares nothing else.',
  earlier_petition_conflict: 'Your answer on an earlier petition does not match the earlier cases recorded, so the file states nothing about it.',
  earlier_petition: 'Choose whether an earlier petition on this cause was filed, and match it to the earlier cases recorded.',
  verification_empty: 'Nothing sworn is held for the verification of this file, so no verification prints. Add one before you file if the court needs it.',
  annexures_not_listed: 'This file has no index, so it does not list the annexures you entered. Name them in the text, or attach a list yourself.',
  section_not_printed: 'Part of the draft has no place in this file. Move it into a section this file prints, or remove it.',
  dates_not_confirmed: 'A date on the list is not confirmed, so the file leaves it out. Confirm the date, then export again.',

  // Export gate items, each naming the step that clears it.
  citations: 'Citations need work: add the missing authorities to the list and correct or remove any quotation that does not match, then export again.',
  sworn_basis: 'A paragraph that is sworn to has no basis. Open the Draft stage and choose one for every paragraph that still shows "Choose…" in the sections named here.',
  revision_missing: 'The version chosen for a section is not saved. Open the section and choose a version, then export again.',
  annexures: 'The annexures and the text do not agree. Fix the annexure list, then export again.',
  impugned_order_missing: 'In the annexure list, tick which annexure is the impugned order or decree and tick Attached for it, then export again.',
  impugned_order_suggested: 'Add an annexure first if the list is empty: the suggested one is "Impugned order". Tick it as the impugned order or decree with Attached, then export again.',
  impugned_decree_missing: 'Add an annexure first if the list is empty: the suggested one is "Impugned decree". Tick it as the impugned order or decree with Attached, then export again.',
  appeal_particulars: 'The court fee on the memo of appeal is not stated. Enter it before the export.',
  format_unconfirmed: "This court's layout has not been confirmed by its registry. Check the printed file, margins and headings against a filed paper.",
  import_pending: 'An import is still being read. Wait for it to finish, then export again.',
  cheque_demand_missing: 'The notice does not ask the drawer to pay within 15 days of receiving it. Without that demand a notice under the Act fails. Add the demand paragraph.',
  cheque_demand_unclear: 'Check that the notice demands the cheque amount within 15 days of its receipt.',
  cheque_demand_amount: 'The amount demanded in the notice is not the cheque amount. Demand exactly the cheque amount, with interest or costs apart, then export again.',
  notice_side_words: 'The notice body calls the sides the petitioner and the respondent. Replace them with my client or I and you after seeing the changes.',
  notice_court_words: 'The notice, its subject or its body, speaks to a court. A notice is addressed to a person, not to a court: remove or rewrite the court words named here.',
  registry_defects: 'The defect list has checks that are not done. Do them, then export again.',
  // The gate names the blank places per file; the shared message says where the fields live and never names a
  // document whose fields a different file does not print.
  details_missing: 'Some details are missing. Fill them under Brief: court and counsel in Case details; age, parentage and address in Parties.',
  filed_under_missing: 'The provision this document is filed under is not filled in. Enter it in Filed under, then export again.',
  required_answer_missing: 'A required answer for this document type is empty. Fill in the answers named here, then export again.',
  required_date_missing: 'A required date for this document type is empty. Fill in the dates named here. A date of the paper itself prints as a line to fill in by hand.',
  party_role_missing: 'A party has no role chosen yet. Open Brief, choose a role for each party named here, then export again.',
  party_side_missing: 'A paper with a first and a second party needs both named. Name the missing side on Brief, then export again.',
  sections_missing: 'Some required sections have no text yet. Write them, or file without them if the court allows it.',
  verification_missing: 'An affidavit has text but its verification is empty, so the file would be sworn without one. Write the verification in its section, then export again.',
  verification_numbers: 'The verification names paragraph numbers that no longer match this file. Check the numbers in the verification before you file.',
  counter_paragraphs_unanswered: 'A counter affidavit paragraph that your confirmed facts answer is not answered in the rejoinder draft. Draft the para-wise reply again, then export again.',
  dates_unconfirmed: 'Some dates on the list are not confirmed, so the file leaves them out. Confirm them, then export again.',
  dates_not_printed: 'A date you entered for this document is not in the text, so the file does not show it. Write the date in the text, then export again.',
  doctype_unknown: 'This app version does not know this document type. Update the app, then open the draft again.',
  template_invalid: 'The template has a fault. Fix the template or choose another one, then export again.',
  refs_missing: 'A reference in the draft will print as a blank line. Write out which paragraph is meant, or remove the reference, before you export.',
  token_unknown: 'A masked name was never put back, so its token would print. Write the name out in that place, then export again.',
  placeholder_left: 'A placeholder is still in the text. Write the words out, or add the judgment, then export again.',
  register_undecided: 'A changed entry of the case register still needs a choice for this paper. Choose in the flags list, then export again.',
  register_redraft: 'A section still rests on words you chose to replace. Redraft the sections named here, then export again.',
  register_unread: 'The case register is not read yet, so this paper cannot be checked against it. Wait for the register to load, then export again.',
  gate_blocked: 'Export is blocked. Clear the items marked in the list, then try again.',

  // What an import produced.
  imported: 'The text was imported. Read it through before you draft from it.',
  imported_old_font: 'Part of this text looks like Hindi in an old font such as Kruti Dev, which the app cannot read. Type those parts again in Unicode Hindi before you draft.',
  imported_footnotes_left: 'The footnotes of this file were not brought in. Add what you need by hand.',
  pdf_attached_not_read: 'The PDF was not read and its file is not kept. It is added to the list of annexures; type or paste the text you need.',
  unreadable: 'That file could not be read. Try another file, or paste the text instead.',
  unsupported: 'That kind of file is not supported. Use a text file or a Word file, or paste the text.',
  empty: 'That file holds no text. Choose another file, or paste the text.',

  // Where one annexure stands.
  attached: 'The annexure is attached to the draft.',
  not_attached: 'The annexure is noted in the text but no file is attached. Add the file to the annexure list.',
  scanned_not_read: 'This annexure is a scanned image, so its text was not read. Check it yourself.',
  referenced_not_listed: 'The text mentions this annexure but the list does not have it. Add it to the list.',
  listed_not_referenced: 'The list has this annexure but the text never mentions it. Add a mention or remove it.',

  // Writing files out.
  write_failed: 'The file could not be written. Try again, and pick a different folder if it happens once more.',
  save_failed: 'Your changes were not saved. Keep this page open and try again.',
};

const UNKNOWN = 'Something went wrong. Try again, and tell the person who runs the app if it repeats.';

export type EarlierPetitionStopKey = 'earlier_petition_none_filed' | 'earlier_petition_no_statement';
const EXTRA_TEXTS: Readonly<Record<EarlierPetitionStopKey, string>> = {
  earlier_petition_none_filed: "Case details says 'none filed' and Earlier proceedings has an earlier case or answer. Undo 'none filed' or empty the other.",
  earlier_petition_no_statement: "The document states nothing about earlier petitions. Case details, earlier petition and Earlier proceedings, written answer: undo 'none filed' or empty the other.",
};
const textFor = (key: MessageKey | EarlierPetitionStopKey): string =>
  key === 'earlier_petition_none_filed' || key === 'earlier_petition_no_statement'
    ? EXTRA_TEXTS[key] : (TEXTS[key] ?? UNKNOWN);

export const messageFor: MessageFor = (key) => textFor(key);

/** The message for one key in the interface language: English as written here, Hindi from messagesHi.ts. */
export type MessageIn = (lang: UiLang, key: MessageKey | EarlierPetitionStopKey) => string;

export const messageIn: MessageIn = (lang, key) => {
  if (lang !== 'hi') return textFor(key);
  if (key === 'earlier_petition_none_filed' || key === 'earlier_petition_no_statement') {
    return HINDI_EARLIER_PETITION_STOP_TEXTS[key];
  }
  return hindiMessageFor(key);
};
