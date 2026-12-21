'use strict';

// The front page in the clerk layout: the session band, the tab row, and the
// floor panel's "last floor action".

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');

process.env.DOCKET_DB = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'home-test-')), 'test.db');
process.env.ORG_TIMEZONE = 'America/Los_Angeles';

const { init, db } = require('../src/db');
init();
const repo = require('../src/repo');
const home = require('../src/views/home');
const { ORG } = require('../src/org');
const { todayISO } = require('../src/util');

const boardId = repo.bodies.insert({ name: ORG.primaryBody, type: 'Governing Body', seats: 3 });
const today = todayISO();

function meeting({ date = today, status = 'Scheduled', published = true } = {}) {
  const id = repo.meetings.insert({ body_id: boardId, meeting_date: date });
  db.prepare('UPDATE meetings SET status = ?, agenda_published_at = ? WHERE id = ?')
    .run(status, published ? '2026-01-01 00:00:00' : null, id);
  return id;
}
function item(meetingId, title, { result = null, reachedAt = null } = {}) {
  const id = repo.meetings.addItem({ meeting_id: meetingId, title });
  db.prepare('UPDATE agenda_items SET result = ?, reached_at = ? WHERE id = ?').run(result, reachedAt, id);
  return id;
}

test('helpers: the band states the day the way a clerk does', () => {
  assert.equal(home.ordinal(1), '1st');
  assert.equal(home.ordinal(2), '2nd');
  assert.equal(home.ordinal(3), '3rd');
  assert.equal(home.ordinal(11), '11th');
  assert.equal(home.ordinal(21), '21st');
  assert.equal(home.longDate('2026-12-21'), 'December 21st, 2026');
  // Stored instants are UTC; the clock on the page is the Board's own.
  assert.equal(home.clockTime('2026-12-21 18:05:00'), '10:05 AM');
});

test('with nobody sitting, the band says so and the tabs are links to every panel', () => {
  const page = home.dashboard(null);
  assert.match(page, /class="hh-title" id="home-h">The Board is not in session</);
  for (const id of ['floor', 'legislation', 'votes', 'meetings']) {
    assert.match(page, new RegExp(`role="tab" id="hp-tab-${id}" href="#hp-${id}" aria-controls="hp-${id}"`));
    assert.match(page, new RegExp(`id="hp-${id}" role="tabpanel" aria-labelledby="hp-tab-${id}"`));
  }
  assert.match(page, /src="\/assets\/home-tabs\.js"/);
});

test('a meeting in progress puts the band in session with the live room linked', () => {
  const mid = meeting({ status: 'In Progress' });
  item(mid, 'Call to Order', { reachedAt: `${today} 18:05:00` });
  item(mid, 'Adopt the consent calendar', { result: 'Pass', reachedAt: `${today} 18:20:00` });
  const page = home.dashboard(null);
  assert.match(page, /The Board is in session/);
  assert.match(page, new RegExp(`class="hh-live" href="/live/${mid}"`));
  assert.match(page, /Board floor activity: Today/);
  // The latest action leads, set large; the earlier one is listed under it.
  const last = page.slice(page.indexOf('class="hp-last"'));
  assert.match(last, /hp-last-time">10:20 AM</);
  assert.match(last, /Adopt the consent calendar<\/span> — Pass/);
  assert.match(page, /Earlier at this meeting[\s\S]*Call to Order/);
  db.prepare("UPDATE meetings SET status = 'Final' WHERE id = ?").run(mid);
});

test('the public front page does not report a meeting whose agenda is unpublished', () => {
  const hidden = meeting({ date: today, status: 'In Progress', published: false });
  item(hidden, 'Secret land deal', { result: 'Pass', reachedAt: `${today} 19:00:00` });
  const publicPage = home.dashboard(null);
  assert.doesNotMatch(publicPage, /Secret land deal/);
  assert.match(publicPage, /The Board is not in session/);
  const insiderPage = home.dashboard({ id: 1, role: 'clerk' });
  assert.match(insiderPage, /Secret land deal/);
});
