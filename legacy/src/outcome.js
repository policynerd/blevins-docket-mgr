'use strict';

// Carries a decided vote from the meeting onto the legislative file.
//
// A roll closed in the live console wrote a history row and nothing else, so a
// file the Board had just adopted went on reading "On Agenda", and — because
// codification runs on reaching an enacting status — its amendments never
// reached the Board Code. The file now follows the result once the result is
// final: certified for a roll, recorded for a voice vote.

const repo = require('./repo');
const amendEngine = require('./amend');
const { todayISO } = require('./util');

// Motions that decide something other than the measure itself. Passing an
// amendment does not pass the bill.
const SUBSIDIARY = /amend|reconsider|recess|adjourn|postpone|continu|suspend|previous question|call the question|limit debate|extend|substitut/i;

function passFail(result) {
  const r = String(result || '').toLowerCase();
  if (r === 'pass' || r === 'unanimous yea' || r === 'carried' || r === 'adopted') return 'pass';
  if (r === 'fail' || r === 'unanimous nay' || r === 'failed' || r === 'lost') return 'fail';
  return null;
}

function statusFor(item) {
  const pf = passFail(item.result);
  if (!pf) return null;
  const action = String(item.action || '').trim();
  if (SUBSIDIARY.test(action)) return null;
  const derived = repo.matters.statusFromAction(action || 'Motion', pf === 'pass' ? 'Pass' : 'Fail');
  if (derived) return derived;
  return pf === 'pass' ? 'Passed' : 'Failed';
}

function applyTo(matterId, status) {
  const m = repo.matters.get(matterId);
  if (!m || m.status === status) return null;
  // Enacted is further along than Passed; a later pass does not undo assent.
  if (m.status === 'Enacted' && status === 'Passed') return null;
  repo.matters.setStatus(matterId, status);
  const res = amendEngine.onStatusChange(matterId, status, todayISO());
  if (res && res.errors && res.errors.length) console.error('codify:', res.errors.join('; '));
  return status;
}

// The item's file, and every file adopted with it on a consent calendar.
function matterIds(item) {
  const ids = [];
  if (item.matter_id) ids.push(item.matter_id);
  if (item.is_consent_group && repo.meetings.consentMembers) {
    for (const mem of repo.meetings.consentMembers(item.id)) if (mem.matter_id) ids.push(mem.matter_id);
  }
  return ids;
}

function carry(itemId) {
  const item = repo.meetings.getItem(itemId);
  if (!item) return [];
  const status = statusFor(item);
  if (!status) return [];
  return matterIds(item).map((id) => applyTo(id, status)).filter(Boolean);
}

// A reopened or voided vote no longer decides the file: it goes back on the
// agenda. Amendments already written into the Code stay, and are corrected the
// usual way, by a measure that amends them.
function retract(item) {
  for (const id of matterIds(item)) {
    const m = repo.matters.get(id);
    if (m && ['Passed', 'Failed'].includes(m.status)) repo.matters.setStatus(id, 'On Agenda');
  }
}

module.exports = { carry, retract, statusFor };
