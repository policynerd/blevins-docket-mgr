/* Front-page tabs (src/views/home.js).
   Without this script the tabs are links to panels that all render in turn.
   With it, the row behaves as a WAI-ARIA tab list: one panel shows, the
   selected tab is the only one in the tab order, arrow keys / Home / End move
   between tabs, and the URL hash (#hp-votes) opens a panel directly. */
(function () {
  'use strict';
  function init() {
    var list = document.querySelector('.hh-tabs[role="tablist"]');
    if (!list) return;
    var tabs = Array.prototype.slice.call(list.querySelectorAll('[role="tab"]'));
    var panels = tabs.map(function (t) { return document.getElementById(t.getAttribute('aria-controls')); });
    if (panels.some(function (p) { return !p; })) return;
    document.documentElement.classList.add('hp-tabs-on');

    function select(i, focus) {
      tabs.forEach(function (t, j) {
        var on = i === j;
        t.setAttribute('aria-selected', on ? 'true' : 'false');
        t.setAttribute('tabindex', on ? '0' : '-1');
        panels[j].hidden = !on;
      });
      if (focus) tabs[i].focus();
    }

    tabs.forEach(function (t, i) {
      t.addEventListener('click', function (e) {
        e.preventDefault();
        select(i, false);
        if (history.replaceState) history.replaceState(null, '', '#' + panels[i].id);
      });
      t.addEventListener('keydown', function (e) {
        var n = tabs.length, k = null;
        if (e.key === 'ArrowRight') k = (i + 1) % n;
        else if (e.key === 'ArrowLeft') k = (i - 1 + n) % n;
        else if (e.key === 'Home') k = 0;
        else if (e.key === 'End') k = n - 1;
        if (k === null) return;
        e.preventDefault();
        select(k, true);
      });
    });

    var start = 0;
    var hash = (location.hash || '').slice(1);
    panels.forEach(function (p, j) { if (p.id === hash) start = j; });
    select(start, false);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
