// UI labels quoted on the website (<span class="ui">…</span>) must match the app's messages exactly (CLAUDE.md,
// "Website and releases"). A label with a live part may be quoted without it: "Show extracts" for "Show extracts ({n})",
// "Saved" for "Saved {time}". Tab names may be quoted with their number ("2. Themes").
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');
const read = f => fs.readFileSync(path.join(root, f), 'utf8');
const I18N = new Function('fmtTime', 'tr', `${read('app/js/messages-en.js')}\n${read('app/js/messages-ja.js')}\nreturn I18N;`)(() => '', () => '');
const html = read('ta_canvas.html');

for (const L of ['en', 'ja']) {
  test(`site labels match the app's messages (${L})`, () => {
    const vals = new Set();
    for (const v of Object.values(I18N[L])) {
      if (typeof v !== 'string') continue;
      const t = v.replace(/<[^>]+>/g, '').trim();
      vals.add(t);
      vals.add(t.replace(/\s*[（(]\{\w+\}[）)]/g, '').replace(/\s*\{\w+\}$/, '').trim()); // without a live part
    }
    const bad = [];
    for (const f of fs.readdirSync(path.join(root, 'site', L)).filter(f => f.endsWith('.html'))) {
      for (const m of read(`site/${L}/${f}`).matchAll(/<span class="ui">(.*?)<\/span>/g)) {
        const label = m[1].replace(/&amp;/g, '&').replace(/<[^>]+>/g, '').trim();
        const bare = label.replace(/^\d\.\s*/, '');
        if (!vals.has(label) && !vals.has(bare) && !html.includes(`>${label}<`)) bad.push(`${f}: ${label}`);
      }
    }
    assert.deepEqual([...new Set(bad)], []);
  });
}
