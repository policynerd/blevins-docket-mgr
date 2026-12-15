'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
process.env.DOCKET_DB = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'roster-past-')), 'test.db');
const { init, db } = require('../src/db');
init();
const repo = require('../src/repo');
const govern = require('../src/views/govern-core');

test('ended service leaves the roster and the expiring-terms list', () => {
  const body = db.prepare("INSERT INTO bodies (name, seats) VALUES ('Test Board', 5)").run().lastInsertRowid;
  const add = (name, end, reason) => {
    const p = db.prepare('INSERT INTO people (full_name) VALUES (?)').run(name).lastInsertRowid;
    db.prepare("INSERT INTO body_members (body_id, person_id, role, start_date, end_date, end_reason) VALUES (?, ?, 'Member', '2024-01-01', ?, ?)")
      .run(body, p, end, reason);
  };
  add('Sitting Sam', null, null);
  add('Future Fran', '2099-06-13', null);
  add('Gone Gail', '2026-01-01', 'Retired');
  const page = govern.membersPage({ id: 1, role: 'admin' });
  const roster = page.slice(page.indexOf('Current rosters'));
  const [current, past] = roster.split('Past members');
  assert.match(current, /Sitting Sam/);
  assert.match(current, /Future Fran/);
  assert.doesNotMatch(current, /Gone Gail/);
  assert.match(past, /Gone Gail/);
  assert.ok(!repo.bodies.expiringTerms(100000).some((t) => t.full_name === 'Gone Gail'));
});

test('a body page lists only current members, with former ones folded away', () => {
  const pages = require('../src/views/pages');
  const body = db.prepare("INSERT INTO bodies (name, seats) VALUES ('Second Board', 5)").run().lastInsertRowid;
  const add = (name, end, reason) => {
    const p = db.prepare('INSERT INTO people (full_name) VALUES (?)').run(name).lastInsertRowid;
    db.prepare("INSERT INTO body_members (body_id, person_id, role, start_date, end_date, end_reason) VALUES (?, ?, 'Member', '2024-01-01', ?, ?)")
      .run(body, p, end, reason);
  };
  add('Current Cora', null, null);
  add('Former Fred', '2026-01-01', 'Retired');
  assert.deepEqual(repo.bodies.current(body).map((m) => m.full_name), ['Current Cora']);
  const page = pages.bodyDetail(repo.bodies.get(body));
  const [current, past] = page.split('Past members');
  assert.match(current, /Current Cora/);
  assert.match(current, /1 of 5 authorized seats/);
  assert.doesNotMatch(current, /Former Fred/);
  assert.match(past, /Former Fred/);
});
