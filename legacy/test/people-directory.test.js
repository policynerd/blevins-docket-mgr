'use strict';

// Roster cards link to the person, not to the membership row.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');

process.env.DOCKET_DB = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'people-dir-test-')), 'test.db');

const { init, db } = require('../src/db');
init();
const { peopleList } = require('../src/views/people-directory');

const ins = (sql, ...a) => Number(db.prepare(sql).run(...a).lastInsertRowid);
// Burn some person ids so membership ids and person ids diverge.
for (let i = 0; i < 5; i++) ins("INSERT INTO people (full_name) VALUES ('Filler')");
const pat = ins("INSERT INTO people (full_name, district) VALUES ('Patricia Kay Coleman', 'Seat Seven')");
const mason = ins("INSERT INTO people (full_name, district) VALUES ('Mason Nakamura', 'Ex-Officio')");
const board = ins("INSERT INTO bodies (name, type) VALUES ('Board of Governors', 'Governing Body')");
const audit = ins("INSERT INTO bodies (name, type) VALUES ('Committee on Audit and Risk', 'Standing Committee')");
ins("INSERT INTO body_members (body_id, person_id, role) VALUES (?, ?, 'Member')", board, pat);
ins("INSERT INTO body_members (body_id, person_id, role) VALUES (?, ?, 'Ex-Officio')", board, mason);
ins("INSERT INTO body_members (body_id, person_id, role) VALUES (?, ?, 'Chair')", audit, pat);

test('every card links to the person, on the Board and on committees alike', () => {
  const out = peopleList();
  const links = [...out.matchAll(/class="person-card" href="\/people\/(\d+)"[\s\S]*?<strong>([^<]+)<\/strong>/g)]
    .map((m) => [Number(m[1]), m[2]])
    .filter(([, name]) => name !== 'Filler');
  assert.ok(links.length >= 3);
  for (const [id, name] of links) {
    assert.equal(id, name === 'Mason Nakamura' ? mason : pat, `${name} links to /people/${id}`);
  }
});

test('a role and a seat that say the same thing are not repeated', () => {
  assert.doesNotMatch(peopleList(), /Ex-Officio · Ex-Officio/);
});
