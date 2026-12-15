'use strict';

// The org chart follows the budget: each unit shows what it holds itself and
// what it holds with everything beneath it.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');

process.env.DOCKET_DB = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'org-budget-test-')), 'test.db');

const { init, db } = require('../src/db');
init();
const repo = require('../src/repo');

const div = Number(db.prepare("INSERT INTO org_units (level, name) VALUES ('Division','Finance Division')").run().lastInsertRowid);
const dept = Number(db.prepare("INSERT INTO org_units (parent_id, level, name) VALUES (?, 'Department', 'Treasury')").run(div).lastInsertRowid);
const office = Number(db.prepare("INSERT INTO org_units (parent_id, level, name) VALUES (?, 'Office', 'Cash Management')").run(dept).lastInsertRowid);
const other = Number(db.prepare("INSERT INTO org_units (level, name) VALUES ('Division','Operations Division')").run().lastInsertRowid);

const b = repo.budget.create({ fiscal_year: 'FY2027', status: 'Adopted' });
const l1 = repo.budget.addLine({ budget_id: b, name: 'Division admin', amount: 100, org_unit_id: div });
const l2 = repo.budget.addLine({ budget_id: b, name: 'Treasury ops', amount: 200, org_unit_id: dept });
repo.budget.addLine({ budget_id: b, name: 'Cash systems', amount: 300, org_unit_id: office });
repo.budget.addLine({ budget_id: b, name: 'Fees', kind: 'Revenue', amount: 5000, org_unit_id: dept });
repo.budget.addLine({ budget_id: b, name: 'Reserve', amount: 50 });
repo.budget.addTransaction({ budget_line_id: l2, tx_date: '2026-11-01', amount: 150 });
db.prepare('INSERT INTO budget_amendments (budget_line_id, amount) VALUES (?, ?)').run(l1, 25);

// A second budget must not leak into the first.
const b2 = repo.budget.create({ fiscal_year: 'FY2028', status: 'Draft' });
repo.budget.addLine({ budget_id: b2, name: 'Next year', amount: 999999, org_unit_id: div });

test('a unit total rolls up everything beneath it, with amendments', () => {
  const r = repo.org.budgetRollup(b);
  assert.equal(r.own.get(div).current, 125);
  assert.equal(r.total.get(office).current, 300);
  assert.equal(r.total.get(dept).current, 500);
  assert.equal(r.total.get(div).current, 625);
  assert.equal(r.total.get(div).spent, 150);
  assert.equal(r.total.get(other).current, 0);
});

test('revenue is left out, and unassigned lines still count toward the company', () => {
  const r = repo.org.budgetRollup(b);
  assert.equal(r.unassigned.current, 50);
  assert.equal(r.company.current, 675);
});

test('the organization page carries the chart data and the budget picker', () => {
  const org = require('../src/views/org');
  const html = org.orgDirectory({ budget: String(b) });
  assert.match(html, /id="oc2-data"/);
  assert.match(html, /d3-org-chart\.v3\.1\.1\.min\.js/);
  assert.match(html, />FY 2027 \(Adopted\)</);
  assert.match(html, /\$675\.00/);
});
