'use strict';

// The roll call pages: one list of every recorded vote, a page per vote, and
// the same records as CSV and JSON.
//
// The rule these hold in place is the meeting page's own: a signed-out reader
// sees a roll once its agenda is published and the roll is closed. A list that
// showed more than the meeting page would leak exactly what the meeting page
// was written to withhold.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');

process.env.DOCKET_DB = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'rollcall-test-')), 'test.db');

const { init, db } = require('../src/db');
init();
const repo = require('../src/repo');
const votesView = require('../src/views/votes');
const pages = require('../src/views/pages');

const bodyId = repo.bodies.insert({ name: 'Board of Governors', type: 'Governing Body', seats: 5 });
const otherBody = repo.bodies.insert({ name: 'Finance Committee', type: 'Committee', seats: 3 });
const people = ['Ada Governor', 'Ben Governor', 'Cy Governor', 'Di Governor', 'Ed Governor']
  .map((n, i) => repo.people.insert({ full_name: n, email: `${i}@test.gov`, district: `Seat ${i + 1}` }));

function rollCall({ date, body = bodyId, published = true, status = 'closed', title, result = 'Passed', ballots }) {
  const meetingId = repo.meetings.insert({ body_id: body, meeting_date: date });
  if (published) db.prepare("UPDATE meetings SET agenda_published_at = datetime('now') WHERE id = ?").run(meetingId);
  const matter = repo.matters.insertNumbered({ type: 'Ordinance', title, status: 'Introduced' });
  const itemId = repo.meetings.addItem({ meeting_id: meetingId, matter_id: matter.id, title });
  db.prepare('UPDATE agenda_items SET vote_status = ?, result = ?, motion_text = ?, requires_vote = 1 WHERE id = ?')
    .run(status, result, `Move to adopt ${title}`, itemId);
  ballots.forEach((v, i) => { if (v) repo.votes.record(itemId, people[i], v); });
  return { itemId, meetingId, matter: repo.matters.get(matter.id) };
}

const dock = rollCall({ date: '2026-03-02', title: 'Dock lease renewal', ballots: ['Yea', 'Yea', 'Nay', 'Yea', 'Abstain'] });
const budget = rollCall({ date: '2026-04-06', body: otherBody, title: 'Spring budget amendment', result: 'Failed', ballots: ['Nay', 'Nay', 'Yea'] });
const draft = rollCall({ date: '2026-05-04', published: false, title: 'Unpublished land deal', ballots: ['Yea', 'Yea', 'Yea', 'Yea', 'Yea'] });
const open = rollCall({ date: '2026-05-11', status: 'open', title: 'Vote still in progress', result: null, ballots: ['Yea', 'Nay'] });

test('the list holds one row per roll call, with its tally counted', () => {
  const rows = repo.votes.rollCalls({});
  assert.equal(rows.length, 4);
  const d = rows.find((r) => r.id === dock.itemId);
  assert.deepEqual([d.yea, d.nay, d.abstain, d.present], [3, 1, 1, 0]);
  assert.equal(d.file_number, dock.matter.file_number);
  // Newest first by default.
  assert.deepEqual(rows.map((r) => r.meeting_date), ['2026-05-11', '2026-05-04', '2026-04-06', '2026-03-02']);
});

test('the public sees only closed rolls on published agendas', () => {
  const ids = repo.votes.rollCalls({ publicOnly: true }).map((r) => r.id);
  assert.deepEqual(ids.sort(), [dock.itemId, budget.itemId].sort());
  assert.equal(repo.votes.rollCallCount({ publicOnly: true }), 2);
  assert.equal(repo.votes.rollCall(draft.itemId, { publicOnly: true }), null, 'an unpublished agenda leaked a vote');
  assert.equal(repo.votes.rollCall(open.itemId, { publicOnly: true }), null, 'an open roll was published as a record');
  assert.ok(repo.votes.rollCall(draft.itemId), 'an insider lost sight of the draft');
});

test('filters narrow the list: words, body, result, dates, member and position', () => {
  assert.deepEqual(repo.votes.rollCalls({ q: 'dock' }).map((r) => r.id), [dock.itemId]);
  assert.deepEqual(repo.votes.rollCalls({ q: dock.matter.file_number }).map((r) => r.id), [dock.itemId]);
  assert.deepEqual(repo.votes.rollCalls({ bodyId: otherBody }).map((r) => r.id), [budget.itemId]);
  assert.deepEqual(repo.votes.rollCalls({ result: 'Failed' }).map((r) => r.id), [budget.itemId]);
  assert.deepEqual(repo.votes.rollCalls({ from: '2026-04-01', to: '2026-04-30' }).map((r) => r.id), [budget.itemId]);
  // Cy voted Nay on the dock lease and Yea on the budget.
  assert.deepEqual(repo.votes.rollCalls({ personId: people[2], vote: 'Nay', publicOnly: true }).map((r) => r.id), [dock.itemId]);
  assert.deepEqual(repo.votes.rollCalls({ personId: people[4], publicOnly: true }).map((r) => r.id), [dock.itemId]);
});

test('the index page lists the public rolls and offers the data', () => {
  const page = votesView.votesIndex({}, { publicOnly: true });
  assert.match(page, /Roll Call Votes/);
  assert.match(page, /Dock lease renewal/);
  assert.match(page, /Spring budget amendment/);
  assert.doesNotMatch(page, /Unpublished land deal/);
  assert.doesNotMatch(page, /Vote still in progress/);
  assert.match(page, /href="\/votes\.csv"/);
  assert.match(page, /href="\/votes\.json"/);
  assert.match(page, /role="search"/);
  // A search with no hits says so rather than showing an empty table.
  assert.match(votesView.votesIndex({ q: 'nothing like this' }, { publicOnly: true }), /No roll call votes match/);
});

test('a vote page reads back the roll: totals, the question and each member', () => {
  const rc = repo.votes.rollCall(dock.itemId, { publicOnly: true });
  const page = votesView.voteDetail(rc, repo.votes.forItem(rc.id), { publicOnly: true });
  assert.match(page, /Move to adopt Dock lease renewal/);
  assert.match(page, /Totals by position<\/caption>/);
  assert.match(page, /Total recorded<\/td><td class="num">5</);
  assert.match(page, /id="rc-g-yea">Yea <span class="muted">\(3\)/);
  assert.match(page, /id="rc-g-nay">Nay <span class="muted">\(1\)/);
  assert.match(page, new RegExp(`href="/people/${people[2]}">Cy Governor`));
  assert.match(page, new RegExp(`href="/meetings/${dock.meetingId}"`));
  // The bar is a picture of the numbers, not the record.
  assert.match(page, /class="rc-bar" aria-hidden="true"/);
});

test('the data downloads carry the same records', () => {
  const csv = votesView.votesCsv({}, true);
  const lines = csv.trim().split('\r\n');
  assert.equal(lines.length, 3, 'header plus the two public rolls');
  assert.match(lines[0], /^Vote ID,Meeting Date,Body/);
  assert.doesNotMatch(csv, /Unpublished land deal/);

  const json = votesView.votesJson({ q: 'dock' }, true, 'https://example.test');
  assert.equal(json.count, 1);
  assert.deepEqual(json.results[0].totals, { yea: 3, nay: 1, present: 0, abstain: 1, recused: 0, absent: 0, total: 5 });
  assert.equal(json.results[0].url, `https://example.test/votes/${dock.itemId}`);

  const rc = repo.votes.rollCall(dock.itemId);
  const members = repo.votes.forItem(rc.id);
  const one = votesView.voteJson(rc, members, '');
  assert.equal(one.members.length, 5);
  assert.deepEqual(one.members.find((m) => m.name === 'Cy Governor'), { person_id: people[2], name: 'Cy Governor', seat: 'Seat 3', vote: 'Nay' });
  assert.match(votesView.voteCsv(rc, members), /^Member,Seat,Vote\r\nAda Governor,Seat 1,Yea/);
});

test('a member page shows the public only the votes the roll-call pages do', () => {
  const ada = repo.people.get(people[0]);
  const publicPage = pages.personDetail(ada, null);
  assert.match(publicPage, /Dock lease renewal/);
  assert.doesNotMatch(publicPage, /Unpublished land deal/, 'the member page leaked a vote from an unpublished agenda');
  assert.doesNotMatch(publicPage, /Vote still in progress/);
  // And each recorded vote links to its roll call.
  assert.match(publicPage, new RegExp(`href="/votes/${dock.itemId}"`));

  const insiderPage = pages.personDetail(ada, { id: 9, role: 'member' });
  assert.match(insiderPage, /Unpublished land deal/);
});
