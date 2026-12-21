'use strict';

// The front page, laid out the way a legislature's clerk lays out theirs.
//
// The question a visitor arrives with is "is the Board meeting, and what has
// it done", so the page opens on exactly that: a navy band that says whether
// the Board is in session today, with the live room one click away, and a row
// of tabs along the band's foot. The first tab is the floor: what was taken up
// at the most recent meeting, the last action set large, and the day's votes
// as a download. The others are the legislation, the votes and the meetings.
//
// Without JavaScript every panel renders one after another under its own
// heading and the tabs are plain links to them; assets/home-tabs.js turns the
// row into a real tab list (arrow keys, aria-selected) and shows one panel.

const { html, raw, formatDate, formatDateTime, todayISO } = require('../util');
const { layout, statusBadge, emptyState, escapeText, brandMark } = require('./layout');
const { ORG } = require('../org');
const repo = require('../repo');
const visibility = require('../visibility');

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July',
  'August', 'September', 'October', 'November', 'December'];
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

function ordinal(n) {
  const s = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}

function parseDay(iso) {
  const d = new Date(String(iso || '').slice(0, 10) + 'T00:00:00');
  return isNaN(d.getTime()) ? null : d;
}

/** "December 21st, 2026" — the way the band states the day. */
function longDate(iso) {
  const d = parseDay(iso);
  return d ? `${MONTHS[d.getMonth()]} ${ordinal(d.getDate())}, ${d.getFullYear()}` : '';
}

/** "Monday, December 21" — for naming a meeting day. */
function dayName(iso) {
  const d = parseDay(iso);
  return d ? `${DAYS[d.getDay()]}, ${MONTHS[d.getMonth()]} ${d.getDate()}` : '';
}

/**
 * A stored instant (SQLite datetime('now'), which is UTC) as a clock time in
 * the Board's own zone. ORG_TIMEZONE names it; the default is the Pacific
 * zone the Board sits in.
 */
function clockTime(ts) {
  if (!ts) return '';
  const s = String(ts);
  const d = new Date(/[zZ]|[+-]\d\d:?\d\d$/.test(s) ? s : s.replace(' ', 'T') + 'Z');
  if (isNaN(d.getTime())) return '';
  try {
    return d.toLocaleTimeString('en-US', {
      hour: 'numeric', minute: '2-digit', timeZone: process.env.ORG_TIMEZONE || 'America/Los_Angeles',
    });
  } catch (_) {
    return d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  }
}

/** One floor action as a sentence: what was before the body and what it did. */
function actionText(a) {
  const subject = a.file_number
    ? `${a.matter_type ? a.matter_type + ' ' : ''}${a.file_number}, ${a.matter_title || ''}`
    : (a.item_title || 'Agenda item');
  const did = [a.motion_text || a.action, a.result].filter(Boolean).join(': ');
  const tally = a.vote_count ? ` (${a.yea}–${a.nay})` : '';
  return { subject, did: did + tally };
}

function dashboard(user = null) {
  const publicOnly = !visibility.isInsider(user);
  const today = todayISO();
  const canSee = (mt) => visibility.canSeeAgenda(user, mt);

  const inSession = repo.meetings.inSession().filter(canSee)[0] || null;
  const next = repo.meetings.nextScheduled(today);
  const nextMeeting = canSee(next) ? next : null;
  const floor = repo.meetings.floorMeeting(today, { publicOnly });
  const actions = floor ? repo.meetings.floorActions(floor.id) : [];
  const upcoming = repo.meetings.upcoming(today, 6, { publicOnly });
  const recent = repo.matters.search({ limit: 6, publicOnly });
  const rolls = repo.votes.rollCalls({ publicOnly, limit: 6 });

  // --- The band ------------------------------------------------------------
  const year = (parseDay(today) || new Date()).getFullYear();
  // Said the way a clerk says it: "The House is in session". The governing
  // board is "the Board"; a committee sitting on its own is named.
  const primary = ORG.primaryBody || ORG.name;
  const shortName = (name) => (name === primary && /\bboard\b/i.test(name) ? 'The Board' : name);
  const statusLine = inSession
    ? `${shortName(inSession.body_name)} is in session`
    : `${shortName(primary)} is not in session`;

  const bandActions = inSession
    ? `<a class="hh-live" href="/live/${inSession.id}">Watch live <span class="hh-dot" aria-hidden="true"></span></a>
       <a class="hh-btn" href="/meetings/${inSession.id}">Today's agenda</a>`
    : (nextMeeting
      ? `<a class="hh-btn hh-primary" href="/meetings/${nextMeeting.id}">View the next agenda</a>
         <a class="hh-btn" href="/calendar">Calendar</a>`
      : '<a class="hh-btn" href="/meetings">Past meetings</a>');

  const nextLine = !inSession && nextMeeting
    ? `<p class="hh-next">Next meeting: <a href="/meetings/${nextMeeting.id}">${escapeText(dayName(nextMeeting.meeting_date))}${nextMeeting.meeting_time ? ' · ' + escapeText(nextMeeting.meeting_time) : ''}</a>, ${escapeText(nextMeeting.body_name)}${nextMeeting.location ? ', ' + escapeText(nextMeeting.location) : ''}</p>`
    : '';

  const videoNote = inSession && inSession.video_url
    ? `<p class="hh-note">The meeting is also streamed on <a href="${escapeText(inSession.video_url)}" rel="noopener">its video channel</a>.</p>`
    : '<p class="hh-note">Agendas, minutes and every recorded vote are <a href="/votes">public here</a>.</p>';

  const TABS = [
    ['floor', 'Board Floor'],
    ['legislation', 'Legislation'],
    ['votes', 'Votes'],
    ['meetings', 'Meetings'],
  ];
  const tabRow = `<div class="hh-tabs" role="tablist" aria-label="On the front page">${TABS.map(([id, label], i) =>
    `<a class="hh-tab" role="tab" id="hp-tab-${id}" href="#hp-${id}" aria-controls="hp-${id}" aria-selected="${i === 0}">${escapeText(label)}</a>`).join('')}</div>`;

  const band = `<section class="home-hero${inSession ? ' is-live' : ''}" aria-labelledby="home-h">
      <div class="hh-seal" aria-hidden="true">${brandMark({ variant: 'light', cls: 'hb-seal-img', size: 300 })}</div>
      <div class="hh-inner">
        <p class="hh-eyebrow">${escapeText(ORG.name)} · ${year}</p>
        <h1 class="hh-title" id="home-h">${escapeText(statusLine)}</h1>
        <p class="hh-date">${escapeText(longDate(today))}</p>
        ${nextLine}
        <p class="hh-actions">${bandActions}</p>
        ${videoNote}
      </div>
      <div class="hh-tabs-wrap">${tabRow}</div>
    </section>`;

  // --- Floor panel ---------------------------------------------------------
  const floorDay = floor
    ? (floor.meeting_date === today ? 'Today' : dayName(floor.meeting_date))
    : 'Today';
  const tools = `<ul class="hp-tools">
      <li><a href="${inSession ? `/live/${inSession.id}` : '/meetings'}"><span class="hp-ico hp-ico-live" aria-hidden="true"></span>${inSession ? 'Live chamber' : 'All meetings'}</a></li>
      <li><a href="/votes.csv${floor ? `?from=${floor.meeting_date}&to=${floor.meeting_date}` : ''}"><span class="hp-ico hp-ico-down" aria-hidden="true"></span>Download the day's votes</a></li>
      <li><a href="/legislation.rss"><span class="hp-ico hp-ico-rss" aria-hidden="true"></span>RSS feed</a></li>
    </ul>`;

  const liveCard = inSession
    ? `<a class="hp-livecard is-live" href="/live/${inSession.id}">
        <span class="hp-lc-date">${escapeText(dayName(inSession.meeting_date))}, ${escapeText(String(inSession.meeting_date).slice(0, 4))}</span>
        <span class="hp-lc-body">${escapeText(inSession.body_name)}</span>
        <span class="hp-lc-state"><span class="hh-dot" aria-hidden="true"></span> In session now · Watch live</span>
      </a>`
    : (nextMeeting
      ? `<a class="hp-livecard" href="/meetings/${nextMeeting.id}">
        <span class="hp-lc-date">${escapeText(dayName(nextMeeting.meeting_date))}, ${escapeText(String(nextMeeting.meeting_date).slice(0, 4))}</span>
        <span class="hp-lc-body">${escapeText(nextMeeting.body_name)}</span>
        <span class="hp-lc-state">Next meeting${nextMeeting.meeting_time ? ' · ' + escapeText(nextMeeting.meeting_time) : ''} · View the agenda</span>
      </a>`
      : `<div class="hp-livecard"><span class="hp-lc-body">No meeting is scheduled.</span>
        <span class="hp-lc-state">Agendas are posted here before each meeting.</span></div>`);

  const last = actions[0];
  const lastCard = last
    ? (() => {
      const t = actionText(last);
      const time = clockTime(last.at);
      return `<div class="hp-last">
          ${time ? `<p class="hp-last-time">${escapeText(time)}</p>` : `<p class="hp-last-time">${escapeText(formatDate(floor.meeting_date))}</p>`}
          <p class="hp-last-what"><span class="hp-last-subj">${escapeText(t.subject)}</span>${t.did ? ` — ${escapeText(t.did)}` : ''}</p>
          <p class="hp-last-more"><a href="/meetings/${floor.id}">${escapeText(floor.body_name)}, item ${escapeText(last.agenda_number || '—')}</a>${last.vote_count ? ` · <a href="/votes/${last.id}">Roll call</a>` : ''}</p>
        </div>`;
    })()
    : `<div class="hp-last"><p class="hp-last-what">${emptyState('Nothing has been taken up yet.')}</p></div>`;

  const earlier = actions.slice(1, 8);
  const earlierList = earlier.length
    ? `<h3 class="hp-sub">Earlier${floor ? ' at this meeting' : ''}</h3><ol class="hp-actions">${earlier.map((a) => {
      const t = actionText(a);
      const time = clockTime(a.at);
      return `<li>${time ? `<span class="hp-a-time">${escapeText(time)}</span>` : ''}
          <span class="hp-a-text"><span class="hp-a-subj">${escapeText(t.subject)}</span>${t.did ? ` — ${escapeText(t.did)}` : ''}</span></li>`;
    }).join('')}</ol>`
    : '';

  const floorPanel = `
    <h2 class="hp-h">Board floor activity: ${escapeText(floorDay)}</h2>
    ${tools}
    <div class="hp-two">
      <section aria-labelledby="hp-live-h"><h3 class="hp-sub" id="hp-live-h">${inSession ? 'Live' : 'Up next'}</h3>${liveCard}</section>
      <section aria-labelledby="hp-last-h"><h3 class="hp-sub" id="hp-last-h">Last floor action</h3>${lastCard}${earlierList}</section>
    </div>`;

  // --- Legislation panel ---------------------------------------------------
  const legPanel = `
    <h2 class="hp-h">Legislation: recently introduced</h2>
    ${recent.length ? `<ul class="file-list hp-list">${recent.map((m) => html`
      <li>
        <a class="fl-title" href="/legislation/${encodeURIComponent(m.file_number)}">${m.title}</a>
        <span class="fl-meta"><span class="fl-num">${m.file_number}</span>${m.type ? ' · ' + m.type : ''} · ${statusBadge(m.status)}</span>
      </li>`).join('')}</ul>` : emptyState('Nothing has been introduced yet.')}
    <p class="hp-more"><a href="/legislation">Search all legislation</a> · <a href="/code">Board Code</a> · <a href="/legislation.csv">Download (CSV)</a></p>`;

  // --- Votes panel ---------------------------------------------------------
  const votesPanel = `
    <h2 class="hp-h">Roll call votes: most recent</h2>
    ${rolls.length ? `<div class="table-wrap"><table class="data hp-votes">
      <caption class="visually-hidden">The most recent roll call votes</caption>
      <thead><tr><th scope="col">Date</th><th scope="col">Measure</th><th scope="col">Result</th><th scope="col">Yea–Nay</th></tr></thead>
      <tbody>${rolls.map((rc) => `<tr>
        <td><a href="/votes/${rc.id}">${escapeText(formatDate(rc.meeting_date))}</a></td>
        <td class="title-cell">${escapeText(rc.file_number ? `${rc.file_number} — ${rc.matter_title || ''}` : (rc.item_title || rc.action || 'Agenda item'))}</td>
        <td>${rc.result ? statusBadge(rc.result) : ''}</td>
        <td class="num"><a href="/votes/${rc.id}">${rc.yea}–${rc.nay}</a></td>
      </tr>`).join('')}</tbody></table></div>` : emptyState('No roll call votes have been published yet.')}
    <p class="hp-more"><a href="/votes">Search every roll call</a> · <a href="/votes.csv">Download (CSV)</a> · <a href="/votes.json">JSON</a></p>`;

  // --- Meetings panel ------------------------------------------------------
  const meetingsPanel = `
    <h2 class="hp-h">Meetings: coming up</h2>
    ${upcoming.length ? `<ul class="up-list hp-list">${upcoming.map((m) => html`
      <li>
        <a class="up-title" href="/meetings/${m.id}">${m.body_name}</a>
        <span class="up-when">${raw(formatDateTime(m.meeting_date, m.meeting_time))}${m.location ? ' · ' + m.location : ''}</span>
      </li>`).join('')}</ul>` : emptyState('No meetings are scheduled.')}
    <p class="hp-more"><a href="/calendar">Calendar</a> · <a href="/meetings">All meetings</a> · <a href="/calendar.ics">Subscribe (iCal)</a></p>`;

  const panels = [
    ['floor', floorPanel], ['legislation', legPanel], ['votes', votesPanel], ['meetings', meetingsPanel],
  ].map(([id, inner], i) => `<section class="hp-panel" id="hp-${id}" role="tabpanel" aria-labelledby="hp-tab-${id}">${inner}</section>`).join('');

  const body = `${band}<div class="hp-panels">${panels}</div>
    <script src="/assets/home-tabs.js" defer></script>`;
  return layout({ title: 'Home', active: '/', body, heading: false });
}

module.exports = { dashboard, longDate, clockTime, ordinal };
