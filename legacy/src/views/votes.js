'use strict';

// Roll call votes, as a record of their own.
//
// A vote used to be readable only from inside the meeting it was taken at: a
// tally folded into a <details> in the agenda grid, and a list of names under
// it. To answer "how did the Board vote on the dock lease" a reader had to
// know which meeting heard it first. These pages put every roll call in one
// searchable list, give each one a page with a stable address, and offer the
// same records as CSV and JSON for anyone who wants to count them themselves.
//
// Who sees what follows the meeting page exactly (repo.votes.rollCall):
// a signed-out reader sees a roll once its agenda is published and the roll is
// closed. The routes pass `publicOnly` from visibility.isInsider().

const { html, raw, formatDate } = require('../util');
const { layout, card, statusBadge, emptyState, escapeText } = require('./layout');
const repo = require('../repo');

const PAGE_SIZE = 25;

// The positions in the order a roll call is read out. Absent is still listed:
// it can no longer be cast, but older rolls recorded it and the record has to
// show the votes as they were taken.
const POSITIONS = ['Yea', 'Nay', 'Present', 'Abstain', 'Recused', 'Absent'];
const KEY = { Yea: 'yea', Nay: 'nay', Present: 'present', Abstain: 'abstain', Recused: 'recused', Absent: 'absent' };

const THRESHOLDS = {
  majority: 'Majority of those voting',
  two_thirds: 'Two-thirds of those voting',
  majority_full: 'Majority of the full membership',
};

function total(rc) {
  return POSITIONS.reduce((n, p) => n + (Number(rc[KEY[p]]) || 0), 0);
}

/** What was being voted on, in a line: the file if there is one, else the item. */
function subjectOf(rc) {
  if (rc.file_number) return `${rc.file_number} — ${rc.matter_title || ''}`;
  return rc.item_title || rc.action || 'Agenda item';
}

/** The question put, as recorded: the motion if one was moved, else the action. */
function questionOf(rc) {
  return rc.motion_text || rc.action || '';
}

function resultBadge(result) {
  return result ? statusBadge(result) : '<span class="badge st-draft">No result recorded</span>';
}

/**
 * The tally as one horizontal bar, with the numbers in text beside it. The bar
 * is decoration for sighted readers; the figures and the table below carry
 * the record, so the bar itself is hidden from assistive technology.
 */
function tallyBar(rc) {
  const n = total(rc);
  if (!n) return '';
  const segs = POSITIONS.filter((p) => rc[KEY[p]])
    .map((p) => `<span class="rc-seg rc-${KEY[p]}" style="flex-grow:${Number(rc[KEY[p]])}"></span>`)
    .join('');
  return `<div class="rc-bar" aria-hidden="true">${segs}</div>`;
}

function tallyShort(rc) {
  const extra = ['Present', 'Abstain', 'Recused', 'Absent']
    .filter((p) => rc[KEY[p]])
    .map((p) => `${rc[KEY[p]]} ${p.toLowerCase()}`);
  return `${rc.yea}–${rc.nay}${extra.length ? ' · ' + extra.join(' · ') : ''}`;
}

// --- The list ---------------------------------------------------------------

function filtersFrom(query) {
  const q = query || {};
  return {
    q: String(q.q || '').trim().slice(0, 200),
    body_id: /^\d+$/.test(q.body_id || '') ? q.body_id : '',
    person_id: /^\d+$/.test(q.person_id || '') ? q.person_id : '',
    vote: POSITIONS.includes(q.vote) ? q.vote : '',
    result: String(q.result || '').slice(0, 60),
    from: /^\d{4}-\d{2}-\d{2}$/.test(q.from || '') ? q.from : '',
    to: /^\d{4}-\d{2}-\d{2}$/.test(q.to || '') ? q.to : '',
    dir: q.dir === 'asc' ? 'asc' : 'desc',
  };
}

function repoArgs(f, publicOnly) {
  return {
    q: f.q || undefined,
    bodyId: f.body_id ? Number(f.body_id) : undefined,
    personId: f.person_id ? Number(f.person_id) : undefined,
    vote: f.vote || undefined,
    result: f.result || undefined,
    from: f.from || undefined,
    to: f.to || undefined,
    dir: f.dir,
    publicOnly,
  };
}

function queryString(f, extra = {}) {
  const p = new URLSearchParams();
  const all = { ...f, ...extra };
  for (const [k, v] of Object.entries(all)) {
    if (v === '' || v == null) continue;
    if (k === 'dir' && v === 'desc') continue;
    if (k === 'page' && Number(v) <= 1) continue;
    p.set(k, v);
  }
  const s = p.toString();
  return s ? '?' + s : '';
}

function votesIndex(query, { publicOnly }) {
  const f = filtersFrom(query);
  const args = repoArgs(f, publicOnly);
  const totalRows = repo.votes.rollCallCount(args);
  const pages = Math.max(1, Math.ceil(totalRows / PAGE_SIZE));
  const page = Math.min(Math.max(parseInt(query && query.page, 10) || 1, 1), pages);
  const rows = repo.votes.rollCalls({ ...args, limit: PAGE_SIZE, offset: (page - 1) * PAGE_SIZE });

  const opt = (value, current, label) =>
    `<option value="${escapeText(value)}"${String(value) === String(current) ? ' selected' : ''}>${escapeText(label)}</option>`;
  const bodies = repo.bodies.all();
  const people = repo.people.all();
  const results = repo.votes.rollCallResults();

  const filters = html`
    <form class="search-panel" method="get" action="/votes" role="search" aria-label="Search roll call votes">
      <div class="sp-head">Search Roll Call Votes</div>
      <div class="sp-grid">
        <label class="sp-field">Words or file number
          <input type="search" name="q" value="${f.q}" placeholder="e.g. lease, 260603">
        </label>
        <label class="sp-field">Body
          <select name="body_id">${raw('<option value="">— All bodies —</option>' + bodies.map((b) => opt(b.id, f.body_id, b.name)).join(''))}</select>
        </label>
        <label class="sp-field">Result
          <select name="result">${raw('<option value="">— Any result —</option>' + results.map((r) => opt(r, f.result, r)).join(''))}</select>
        </label>
        <label class="sp-field">Member
          <select name="person_id">${raw('<option value="">— Any member —</option>' + people.map((p) => opt(p.id, f.person_id, p.full_name)).join(''))}</select>
        </label>
        <label class="sp-field">Who voted
          <select name="vote">${raw('<option value="">— Any position —</option>' + POSITIONS.map((p) => opt(p, f.vote, p)).join(''))}</select>
        </label>
        <label class="sp-field">Order
          <select name="dir">${raw(opt('desc', f.dir, 'Newest first') + opt('asc', f.dir, 'Oldest first'))}</select>
        </label>
        <label class="sp-field">Meeting from
          <input type="date" name="from" value="${f.from}">
        </label>
        <label class="sp-field">Meeting to
          <input type="date" name="to" value="${f.to}">
        </label>
        <div class="sp-actions">
          <button type="submit">Search</button>
          <a class="btn-link" href="/votes">Clear</a>
        </div>
      </div>
    </form>`;

  const tableRows = rows.map((rc) => `
    <tr>
      <td><a href="/votes/${rc.id}">${formatDate(rc.meeting_date)}</a>
        <div class="sub">Item ${escapeText(rc.agenda_number || '—')}</div></td>
      <td>${escapeText(rc.body_name)}</td>
      <td class="title-cell">${rc.file_number
    ? `<a href="/legislation/${encodeURIComponent(rc.file_number)}">${escapeText(rc.file_number)}</a> — ${escapeText(rc.matter_title || '')}`
    : escapeText(rc.item_title || '(procedural item)')}
        ${questionOf(rc) ? `<div class="sub">${escapeText(questionOf(rc))}</div>` : ''}</td>
      <td>${rc.vote_status === 'open' ? '<span class="badge st-live">Roll open</span>' : resultBadge(rc.result)}</td>
      <td class="rc-tally-cell"><a href="/votes/${rc.id}" aria-label="Roll call on ${escapeText(subjectOf(rc))}: ${rc.yea} yea, ${rc.nay} nay">${escapeText(tallyShort(rc))}</a></td>
    </tr>`).join('');

  const filtered = Object.entries(f).some(([k, v]) => k !== 'dir' && v);
  const table = rows.length
    ? `<div class="table-scroll"><table class="data rc-list">
        <caption class="visually-hidden">Roll call votes${filtered ? ' matching your search' : ''}, ${f.dir === 'asc' ? 'oldest' : 'newest'} first</caption>
        <thead><tr><th scope="col">Meeting</th><th scope="col">Body</th><th scope="col">Measure and question</th><th scope="col">Result</th><th scope="col">Yea–Nay</th></tr></thead>
        <tbody>${tableRows}</tbody></table></div>`
    : emptyState(filtered ? 'No roll call votes match that search.' : 'No roll call votes have been published yet.');

  const first = totalRows ? (page - 1) * PAGE_SIZE + 1 : 0;
  const last = (page - 1) * PAGE_SIZE + rows.length;
  const pager = pages > 1 ? `<nav class="pager" aria-label="Pages of results">
      ${page > 1 ? `<a class="btn-link" href="/votes${queryString(f, { page: page - 1 })}">‹ Prev</a>` : '<span class="pager-disabled">‹ Prev</span>'}
      <span class="pager-info">Page ${page} of ${pages}</span>
      ${page < pages ? `<a class="btn-link" href="/votes${queryString(f, { page: page + 1 })}">Next ›</a>` : '<span class="pager-disabled">Next ›</span>'}
    </nav>` : '';

  const downloads = `<p class="rc-downloads">Download ${totalRows > 1000 ? 'the first 1,000 of ' : ''}these results:
      <a href="/votes.csv${queryString(f)}">CSV</a> ·
      <a href="/votes.json${queryString(f)}">JSON</a></p>`;

  const body = html`
    <p class="muted rc-intro">Every recorded roll call, with how each member voted.
      Search by measure, body, member or date, then open a vote for the full roll.</p>
    ${raw(filters)}
    ${raw(card(`${totalRows} roll call${totalRows === 1 ? '' : 's'}${totalRows > PAGE_SIZE ? ` · showing ${first}–${last}` : ''}`,
    table + pager + (totalRows ? downloads : '')))}`;

  return layout({ title: 'Roll Call Votes', active: '/votes', body });
}

// --- One roll call ----------------------------------------------------------

function voteDetail(rc, members, { publicOnly }) {
  const n = total(rc);
  const subject = subjectOf(rc);
  const open = rc.vote_status === 'open';

  const facts = [
    ['Question', escapeText(questionOf(rc) || '—')],
    ['Result', open ? '<span class="badge st-live">Roll open</span>' : resultBadge(rc.result)],
    ['Required to pass', escapeText(THRESHOLDS[rc.threshold_rule || rc.vote_threshold] || rc.threshold_rule || rc.vote_threshold || '—')],
    ['Body', `<a href="/bodies/${rc.body_id}">${escapeText(rc.body_name)}</a>`],
    ['Meeting', `<a href="/meetings/${rc.meeting_id}">${formatDate(rc.meeting_date)}</a>, item ${escapeText(rc.agenda_number || '—')}`],
    rc.file_number ? ['Legislative file', `<a href="/legislation/${encodeURIComponent(rc.file_number)}">${escapeText(rc.file_number)}</a> (${escapeText(rc.matter_type || '')})`] : null,
    rc.mover_name ? ['Moved by', escapeText(rc.mover_name) + (rc.seconder_name ? `; seconded by ${escapeText(rc.seconder_name)}` : '')] : null,
    rc.result_certified_at ? ['Certified', formatDate(String(rc.result_certified_at).slice(0, 10))] : null,
  ].filter(Boolean);

  const factList = `<dl class="rc-facts">${facts.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>`;

  // The totals: big figures for Yea and Nay, then a real table for the record.
  const headline = `<div class="rc-headline" role="group" aria-label="Totals">
      <div class="rc-big rc-yea"><span class="rc-n">${rc.yea}</span><span class="rc-l">Yea</span></div>
      <div class="rc-big rc-nay"><span class="rc-n">${rc.nay}</span><span class="rc-l">Nay</span></div>
      ${['Present', 'Abstain', 'Recused', 'Absent'].filter((p) => rc[KEY[p]]).map((p) => `
      <div class="rc-big rc-other"><span class="rc-n">${rc[KEY[p]]}</span><span class="rc-l">${p}</span></div>`).join('')}
    </div>${tallyBar(rc)}`;

  const totalsTable = `<table class="data rc-totals">
      <caption class="visually-hidden">Totals by position</caption>
      <thead><tr><th scope="col">Position</th><th scope="col" class="num">Members</th></tr></thead>
      <tbody>${POSITIONS.filter((p) => rc[KEY[p]] || p === 'Yea' || p === 'Nay').map((p) => `
        <tr><td>${p}</td><td class="num">${rc[KEY[p]] || 0}</td></tr>`).join('')}
      </tbody>
      <tfoot><tr><td>Total recorded</td><td class="num">${n}</td></tr></tfoot>
    </table>`;

  // Members grouped by how they voted, the way the roll is read back.
  const groups = POSITIONS.map((p) => {
    const list = members.filter((m) => m.vote === p);
    if (!list.length) return '';
    return `<section class="rc-group rc-group-${KEY[p]}" aria-labelledby="rc-g-${KEY[p]}">
      <h3 id="rc-g-${KEY[p]}">${p} <span class="muted">(${list.length})</span></h3>
      <ul class="rc-names">${list.map((m) => `<li><a href="/people/${m.person_id}">${escapeText(m.full_name)}</a>${m.district ? ` <span class="muted">${escapeText(m.district)}</span>` : ''}</li>`).join('')}</ul>
    </section>`;
  }).join('');

  const memberTable = `<details class="rc-alpha"><summary>All members, alphabetically</summary>
      <table class="data">
        <caption class="visually-hidden">How each member voted, by name</caption>
        <thead><tr><th scope="col">Member</th><th scope="col">Seat</th><th scope="col">Vote</th></tr></thead>
        <tbody>${members.map((m) => `<tr><th scope="row"><a href="/people/${m.person_id}">${escapeText(m.full_name)}</a></th>
          <td>${escapeText(m.district || '—')}</td>
          <td><span class="vt vt-${KEY[m.vote] || 'present'}">${escapeText(m.vote)}</span></td></tr>`).join('')}</tbody>
      </table></details>`;

  const downloads = `<p class="rc-downloads">This roll call as <a href="/votes/${rc.id}.csv">CSV</a> · <a href="/votes/${rc.id}.json">JSON</a></p>`;

  const note = open
    ? '<p class="notice">This roll is still open. The figures will change until the Chair closes it.</p>'
    : '';

  const body = html`
    ${raw(note)}
    <div class="grid-2 rc-top">
      ${raw(card('The vote', headline + factList))}
      ${raw(card('Totals', totalsTable))}
    </div>
    ${raw(card('How each member voted', (groups || emptyState('No votes recorded.')) + (members.length ? memberTable : '') + downloads))}`;

  return layout({
    title: `Roll call: ${subject}`,
    subtitle: `${rc.body_name} · ${formatDate(rc.meeting_date)}`,
    crumbs: [{ href: '/votes', label: 'Roll Call Votes' }, { label: rc.file_number || `Item ${rc.agenda_number || rc.id}` }],
    active: '/votes',
    body,
  });
}

// --- Data -------------------------------------------------------------------

function csvCell(v) {
  const s = v == null ? '' : String(v);
  return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}
function csv(header, rows) {
  return [header, ...rows].map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n';
}

function rollCallDTO(rc, baseUrl = '') {
  return {
    id: rc.id,
    url: `${baseUrl}/votes/${rc.id}`,
    meeting: { id: rc.meeting_id, date: rc.meeting_date, time: rc.meeting_time || null, url: `${baseUrl}/meetings/${rc.meeting_id}` },
    body: { id: rc.body_id, name: rc.body_name },
    agenda_number: rc.agenda_number || null,
    matter: rc.file_number ? { file_number: rc.file_number, title: rc.matter_title, type: rc.matter_type } : null,
    item_title: rc.item_title || null,
    question: questionOf(rc) || null,
    status: rc.vote_status || null,
    result: rc.result || null,
    threshold: rc.threshold_rule || rc.vote_threshold || null,
    moved_by: rc.mover_name || null,
    seconded_by: rc.seconder_name || null,
    certified_at: rc.result_certified_at || null,
    totals: { yea: rc.yea, nay: rc.nay, present: rc.present, abstain: rc.abstain, recused: rc.recused, absent: rc.absent, total: total(rc) },
  };
}

function listQuery(query, publicOnly) {
  const f = filtersFrom(query);
  return repo.votes.rollCalls({ ...repoArgs(f, publicOnly), limit: 1000 });
}

function votesCsv(query, publicOnly) {
  const rows = listQuery(query, publicOnly);
  return csv(
    ['Vote ID', 'Meeting Date', 'Body', 'Agenda #', 'File Number', 'Title', 'Question', 'Result', 'Yea', 'Nay', 'Present', 'Abstain', 'Recused', 'Absent'],
    rows.map((rc) => [rc.id, rc.meeting_date, rc.body_name, rc.agenda_number, rc.file_number, rc.matter_title || rc.item_title,
      questionOf(rc), rc.result, rc.yea, rc.nay, rc.present, rc.abstain, rc.recused, rc.absent]),
  );
}

function votesJson(query, publicOnly, baseUrl) {
  const rows = listQuery(query, publicOnly);
  return { count: rows.length, results: rows.map((rc) => rollCallDTO(rc, baseUrl)) };
}

function voteCsv(rc, members) {
  return csv(['Member', 'Seat', 'Vote'], members.map((m) => [m.full_name, m.district, m.vote]));
}

function voteJson(rc, members, baseUrl) {
  return {
    ...rollCallDTO(rc, baseUrl),
    members: members.map((m) => ({ person_id: m.person_id, name: m.full_name, seat: m.district || null, vote: m.vote })),
  };
}

module.exports = { votesIndex, voteDetail, votesCsv, votesJson, voteCsv, voteJson, POSITIONS };
