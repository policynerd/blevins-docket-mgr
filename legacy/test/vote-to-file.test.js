'use strict';

// A decided vote moves the file, and an enacting one reaches the Board Code.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');

process.env.DOCKET_DB = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'vote-file-')), 'test.db');
const { init, db } = require('../src/db');
init();
const repo = require('../src/repo');
const outcome = require('../src/outcome');

const bodyId = repo.bodies.insert({ name: 'Board of Governors', type: 'Governing Body', seats: 3 });
let seq = 0;
function item(action, result, withAmendment = false) {
  const meetingId = repo.meetings.insert({ body_id: bodyId, meeting_date: `2026-11-${String(++seq).padStart(2, '0')}` });
  const { id: matterId } = repo.matters.insertNumbered({ type: 'Ordinance', body_id: bodyId, status: 'On Agenda', title: 'A measure ' + seq });
  if (withAmendment) repo.code.addAmendment(matterId, { op: 'add', citation: `9-${seq}`, heading: 'New section', new_text: 'SECTION 1. Program.\n(a) Established.' });
  const itemId = repo.meetings.addItem({ meeting_id: meetingId, matter_id: matterId, section: 'New Business', requires_vote: 1 });
  db.prepare('UPDATE agenda_items SET action = ?, result = ? WHERE id = ?').run(action, result, itemId);
  return { itemId, matterId, citation: `9-${seq}` };
}

test('an adopted measure reads Passed and its section is codified', () => {
  const { itemId, matterId, citation } = item('Motion to adopt', 'Pass', true);
  outcome.carry(itemId);
  assert.equal(repo.matters.get(matterId).status, 'Passed');
  assert.ok(repo.code.byCitation(citation), 'the section did not reach the Board Code');
});

test('a failed vote reads Failed', () => {
  const { itemId, matterId } = item('Motion to adopt', 'Fail');
  outcome.carry(itemId);
  assert.equal(repo.matters.get(matterId).status, 'Failed');
});

test('passing an amendment does not pass the measure', () => {
  const { itemId, matterId } = item('Motion to amend', 'Pass');
  outcome.carry(itemId);
  assert.equal(repo.matters.get(matterId).status, 'On Agenda');
});

test('a unanimous voice vote counts as a pass, and retracting puts the file back', () => {
  const { itemId, matterId } = item('Motion to approve', 'Unanimous Yea');
  outcome.carry(itemId);
  assert.equal(repo.matters.get(matterId).status, 'Passed');
  outcome.retract(repo.meetings.getItem(itemId));
  assert.equal(repo.matters.get(matterId).status, 'On Agenda');
});
