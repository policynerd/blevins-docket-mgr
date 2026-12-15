'use strict';

// The application skin: navy masthead with a gold rule, warm paper ground,
// Calibri for the interface and Times New Roman for headings and the record.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const css = fs.readFileSync(
  path.join(__dirname, '..', 'public', 'assets', 'institutional.css'),
  'utf8',
);
const layout = fs.readFileSync(
  path.join(__dirname, '..', 'src', 'views', 'layout-base.js'),
  'utf8',
);

test('interface type is Calibri; headings and the record are Times New Roman', () => {
  assert.match(css, /--font-ui:Calibri,Carlito,/);
  assert.match(css, /--font-document:"Times New Roman",Times,/);
  assert.match(css, /--font-display:"Times New Roman",Times,/);
  assert.match(css, /\.page-head h1, \.main-area h1 \{[\s\S]*?font-family:var\(--font-display\);/);
  assert.match(css, /\.ld-doc,[\s\S]*?font-family:var\(--font-document\)!important;/);
});

test('body text is readable: 15px base and nothing set below 11px', () => {
  assert.match(css, /body \{[\s\S]*?font-size:15px;/);
  const sizes = [...css.matchAll(/font-size:(\d+(?:\.\d+)?)px/g)].map((m) => Number(m[1]));
  assert.ok(sizes.length > 0);
  assert.ok(sizes.every((n) => n >= 11), `font sizes below 11px: ${sizes.filter((n) => n < 11)}`);
});

test('the masthead is navy with a gold rule, and so is the footer', () => {
  assert.match(css, /--bh-navy:#0b1f36;/);
  assert.match(css, /--bh-gold:#f2b630;/);
  assert.match(css, /\.masthead \{[\s\S]*?background:var\(--bh-navy\);[\s\S]*?border-bottom:4px solid var\(--bh-gold\);/);
  assert.match(css, /\.site-footer \{[\s\S]*?background:var\(--bh-navy\);[\s\S]*?border-top:3px solid var\(--bh-gold\);/);
});

test('primary actions are navy; other buttons are quiet outlines', () => {
  assert.match(css, /\.btn\.primary, \.btn-primary,[\s\S]*?background:var\(--bh-navy\);/);
  assert.doesNotMatch(css, /--ip-btn-top/);
});

test('one masthead, no left rail: modules across the top, sections beneath', () => {
  assert.match(layout, /<header class="masthead">/);
  assert.match(layout, /<nav class="mod-bar" aria-label="Modules">/);
  assert.match(layout, /function subNav\(/);
  assert.doesNotMatch(layout, /<aside class="sidebar"/);
});

test('set like a record: square corners, no shadows, no boxed sections', () => {
  assert.match(css, /--r:0;/);
  assert.match(css, /--lift:none;/);
  assert.match(css, /--rule:3px double var\(--bh-ink\);/);
  assert.match(css, /\.card-head h2::after[\s\S]*?background:var\(--bh-gold\);/);
  assert.doesNotMatch(css, /border-radius:999px/);
});

test('the lockup names the parent company over the body', () => {
  assert.match(layout, /const PARENT_NAME = 'Blevins Holdings';/);
  assert.match(layout, /<span class="brand-rule"/);
});

test('the front-page band uses the reversed (light) seal, which reads on navy', () => {
  const pages = fs.readFileSync(path.join(__dirname, '..', 'src', 'views', 'pages.js'), 'utf8');
  assert.match(pages, /brandMark\(\{ variant: 'light', cls: 'hb-seal-img'/);
});
