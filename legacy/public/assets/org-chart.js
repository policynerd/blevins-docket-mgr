// Organization chart for /org, drawn with d3-org-chart.
//
// Each box shows the unit, its leader, and the budget it holds with everything
// beneath it: the current figure and a bar for how much has been spent. The
// server renders an indented list first; this script replaces it with the
// chart when the libraries load and the screen is wide enough to use one.
(function () {
  'use strict';

  var dataEl = document.getElementById('oc2-data');
  var root = document.querySelector('.oc2');
  if (!dataEl || !root || !window.d3 || !window.d3.OrgChart) return;

  var data;
  try { data = JSON.parse(dataEl.textContent); } catch (e) { return; }

  var canvas = root.querySelector('.oc2-canvas');
  var toolbar = root.querySelector('.oc2-toolbar');
  var legend = root.querySelector('.oc2-legend');
  var fallback = root.querySelector('.oc2-fallback');
  var colorMode = 'none';

  var LEVEL_EDGE = { Company: '#081626', Division: '#0b1f36', Department: '#2d6db0', Office: '#b8870b', Unit: '#b9b0a0' };

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function money(n) {
    var v = Math.abs(Number(n) || 0);
    var s = v >= 1e9 ? (v / 1e9).toFixed(v >= 1e10 ? 0 : 1) + 'B'
      : v >= 1e6 ? (v / 1e6).toFixed(v >= 1e7 ? 0 : 1) + 'M'
      : v >= 1e3 ? (v / 1e3).toFixed(v >= 1e4 ? 0 : 1) + 'K'
      : v.toFixed(0);
    return (n < 0 ? '-$' : '$') + s;
  }
  function pctSpent(b) { return b && b.current > 0 ? (b.spent / b.current) * 100 : 0; }
  function tone(p) { return p > 100 ? 'over' : p >= 75 ? 'warn' : 'ok'; }
  var TONE = { ok: '#2a5c3e', warn: '#b8870b', over: '#8b2030' };
  var TINT = { ok: '#eef6f1', warn: '#fdf5e1', over: '#f8e9eb' };

  function card(d) {
    var n = d.data;
    var isRoot = n.id === 'root';
    var b = n.budget;
    var p = pctSpent(b);
    var t = tone(p);
    var bg = isRoot ? '#0b1f36' : (colorMode === 'spent' && b && b.current ? TINT[t] : '#ffffff');
    var ink = isRoot ? '#ffffff' : '#081626';
    var sub = isRoot ? 'rgba(255,255,255,.72)' : '#5d6776';
    var edge = isRoot ? '#f2b630' : (LEVEL_EDGE[n.level] || '#b9b0a0');
    var ring = (n._highlighted || n._upToTheRootHighlighted) ? '0 0 0 3px #f2b630' : '0 1px 2px rgba(8,22,38,.08)';

    var money_ = b && b.current
      ? '<div style="margin-top:8px;display:flex;justify-content:space-between;align-items:baseline;font:700 13px Calibri,Carlito,Arial,sans-serif;color:' + ink + '">'
        + '<span>' + money(b.current) + '</span>'
        + '<span style="font-weight:400;color:' + sub + '">' + Math.round(p) + '% spent</span></div>'
        + '<div style="margin-top:5px;height:5px;background:' + (isRoot ? 'rgba(255,255,255,.18)' : '#e9e4da') + '">'
        + '<div style="height:5px;width:' + Math.min(p, 100).toFixed(1) + '%;background:' + (isRoot ? '#f2b630' : TONE[t]) + '"></div></div>'
      : '<div style="margin-top:8px;font:italic 12px Calibri,Carlito,Arial,sans-serif;color:' + sub + '">No budget assigned</div>';

    return '<div style="width:' + d.width + 'px;height:' + d.height + 'px;box-sizing:border-box;padding:11px 14px 12px;'
      + 'background:' + bg + ';border:1px solid ' + (isRoot ? '#0b1f36' : '#d9d2c4') + ';border-top:4px solid ' + edge + ';'
      + 'box-shadow:' + ring + ';font-family:Calibri,Carlito,Arial,sans-serif;overflow:hidden;cursor:pointer">'
      + '<div style="font-size:10.5px;font-weight:700;letter-spacing:.14em;text-transform:uppercase;color:' + (isRoot ? '#f2b630' : sub) + '">' + esc(n.level) + '</div>'
      + '<div style="margin-top:3px;font:17px/1.15 \'Times New Roman\',Times,serif;color:' + ink + ';'
      + 'display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden">' + esc(n.name) + '</div>'
      + (n.leader ? '<div style="margin-top:4px;font-size:12.5px;color:' + sub + ';white-space:nowrap;overflow:hidden;text-overflow:ellipsis">'
        + '<strong style="color:' + ink + '">' + esc(n.leader) + '</strong>' + (n.title ? ' · ' + esc(n.title) : '') + '</div>' : '')
      + money_
      + '</div>';
  }

  // Wide screens get the chart; phones keep the list.
  if (window.matchMedia && window.matchMedia('(max-width: 760px)').matches) return;

  canvas.hidden = false;
  toolbar.hidden = false;
  fallback.hidden = true;

  var chart = new d3.OrgChart();

  // The library's "fit" will blow a small chart up to eight times its size.
  // Never enlarge past 100%: shrink to fit, but keep boxes at their real size.
  chart.zoomTreeBounds = function (o) {
    var st = this.getChartState();
    var p = o.params || { animate: true, scale: true };
    var k = Math.min(1, 0.9 / Math.max((o.x1 - o.x0) / st.svgWidth, (o.y1 - o.y0) / st.svgHeight));
    var t = d3.zoomIdentity.translate(st.svgWidth / 2, st.svgHeight / 2)
      .scale(p.scale ? k : st.lastTransform.k)
      .translate(-(o.x0 + o.x1) / 2, -(o.y0 + o.y1) / 2);
    st.svg.transition().duration(p.animate ? st.duration : 0).call(st.zoomBehavior.transform, t);
    st.centerG.transition().duration(p.animate ? st.duration : 0).attr('transform', 'translate(0,0)')
      .on('end', function () { if (p.onCompleted) p.onCompleted(); });
  };

  chart
    .container(canvas)
    .svgHeight(canvas.clientHeight)
    .data(data)
    .nodeId(function (d) { return d.id; })
    .parentNodeId(function (d) { return d.parentId; })
    .nodeWidth(function () { return 250; })
    .nodeHeight(function (d) {
      // Room for a second line when the name wraps, so the spending bar keeps
      // its margin instead of being pushed against the bottom edge.
      var n = d.data || d;
      var lines = String(n.name || '').length > 24 ? 2 : 1;
      return 116 + (lines - 1) * 20 + (n.leader ? 0 : -18);
    })
    .childrenMargin(function () { return 56; })
    .compactMarginBetween(function () { return 28; })
    .compactMarginPair(function () { return 40; })
    .siblingsMargin(function () { return 24; })
    .initialExpandLevel(1)
    .nodeContent(card)
    .buttonContent(function (o) {
      var count = o.node.data._directSubordinates || 0;
      var open = !!o.node.children;
      return '<div style="margin:auto;width:fit-content;padding:2px 8px;background:#fff;border:1px solid #b9b0a0;'
        + 'font:700 11px Calibri,Carlito,Arial,sans-serif;color:#0b1f36;letter-spacing:.04em">'
        + (open ? '&minus;' : '+') + ' ' + count + '</div>';
    })
    .nodeUpdate(function () {
      d3.select(this).select('.node-rect').attr('stroke', 'none');
    })
    .linkUpdate(function (d) {
      d3.select(this)
        .attr('stroke', d.data._upToTheRootHighlighted ? '#f2b630' : '#b9b0a0')
        .attr('stroke-width', d.data._upToTheRootHighlighted ? 3 : 1.25);
      if (d.data._upToTheRootHighlighted) d3.select(this).raise();
    })
    .onNodeClick(function (d) {
      var href = (d.data || d).href;
      if (href) window.location.href = href;
    })
    .render()
    .fit();

  // Toolbar.
  toolbar.addEventListener('click', function (e) {
    var btn = e.target.closest('button');
    if (!btn) return;
    var act = btn.getAttribute('data-act');
    if (act === 'expand') chart.expandAll().fit();
    else if (act === 'collapse') { chart.collapseAll(); chart.setExpanded('root').render().fit(); }
    else if (act === 'fit') chart.fit();
    else if (act === 'in') chart.zoomIn();
    else if (act === 'out') chart.zoomOut();
    var mode = btn.getAttribute('data-color');
    if (mode) {
      colorMode = mode;
      toolbar.querySelectorAll('[data-color]').forEach(function (b) { b.classList.toggle('on', b === btn); });
      legend.hidden = mode !== 'spent';
      chart.render();
    }
  });

  // Search: highlight the first match, open its branch and centre on it.
  var search = toolbar.querySelector('.oc2-search');
  var timer;
  search.addEventListener('input', function () {
    clearTimeout(timer);
    timer = setTimeout(function () {
      var q = search.value.trim().toLowerCase();
      chart.clearHighlighting();
      if (q.length < 2) { chart.render(); return; }
      var hit = data.find(function (n) {
        return (n.name + ' ' + n.leader + ' ' + n.title).toLowerCase().indexOf(q) !== -1;
      });
      if (!hit) return;
      chart.setUpToTheRootHighlighted(hit.id).setCentered(hit.id).render();
    }, 180);
  });
})();
