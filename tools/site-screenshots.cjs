// Screenshots for the website (site/assets/img/{ja,en}/*.webp), built from the practice data in samples/tutorial.
// Builds a small, realistic demo project in each language through the app's own functions, then captures each view.
// Needs Playwright (with Chromium) and Python 3 with Pillow (PNG → WebP):
//   node tools/site-screenshots.cjs
// Re-run after visible UI changes so the guide keeps matching the app.
const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');
const { execFileSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const APP = 'file://' + path.join(ROOT, 'ta_canvas.html');
const OUT = path.join(ROOT, 'site', 'assets', 'img');

const { PLAN, buildProject, DATA } = require('./demo-project.cjs');

async function shot(page, lang, name, clip) {
  await page.evaluate(() => { document.querySelectorAll('#toastHost > *').forEach(x => x.remove()); document.getElementById('notePrompt').classList.add('hidden'); });
  await page.waitForTimeout(250);
  const png = path.join(OUT, lang, name + '.png');
  await page.screenshot({ path: png, clip });
  execFileSync('python3', ['-c', 'import sys; from PIL import Image; im = Image.open(sys.argv[1]); im.save(sys.argv[2], "WEBP", quality=88, method=6)', png, png.replace(/\.png$/, '.webp')]);
  fs.unlinkSync(png);
  console.log('  ', lang, name);
}

(async () => {
  const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
  for (const lang of ['ja', 'en']) {
    fs.mkdirSync(path.join(OUT, lang), { recursive: true });
    const P = PLAN[lang];
    const ctx = await browser.newContext({ locale: lang === 'ja' ? 'ja-JP' : 'en-GB', viewport: { width: 1440, height: 860 }, deviceScaleFactor: 2 });
    // The app asks with its own dialog (askConfirm / showNotice): answer OK as soon as it opens
    await ctx.addInitScript(() => document.addEventListener('DOMContentLoaded', () => {
      const m = document.getElementById('askModal');
      if (m) new MutationObserver(() => { if (!m.classList.contains('hidden')) setTimeout(() => document.getElementById('askOk').click(), 0); }).observe(m, { attributes: true, attributeFilter: ['class'] });
    }));
    const page = await ctx.newPage();
    page.on('pageerror', e => console.error('page error:', e.message));
    await page.goto(APP);
    await page.waitForTimeout(400);

    // Project setup (first run)
    await page.evaluate((P) => { openProjectModal(); document.getElementById('projName').value = P.project.name; document.getElementById('projQuestion').value = P.project.question; }, P);
    await shot(page, lang, 'setup', { x: 380, y: 170, width: 680, height: 520 });
    await buildProject(page, lang);

    // CSV import dialog
    await page.setInputFiles('#fileInput', path.join(DATA, lang, 'survey.csv'));
    await page.waitForSelector('#csvModal:not(.hidden)');
    await shot(page, lang, 'csv-import', { x: 300, y: 120, width: 840, height: 620 });
    await page.click('#csvImportCancel');

    // Coding: P01 open, the key extract selected
    await page.evaluate((k) => { switchTab('code'); const seg = state.segments.find(s => s.text.includes(k)); openDocument(seg.docId, seg.id); state.openCodeExtracts = new Set(); renderCodebook(); }, P.keys[0]);
    await shot(page, lang, 'coding');

    // A new selection with the selection panel
    await page.evaluate(() => {
      const d = state.docs[0]; const b = d.blocks[3];
      state.activeSegId = null; renderViewer(); renderSegmentPanel();
      const body = document.getElementById('viewerBody');
      const spans = [...body.querySelectorAll(`.ta-block[data-bi="3"] [data-s]`)];
      const r = document.createRange(); r.setStart(spans[0].firstChild, 4); const last = spans[spans.length - 1]; r.setEnd(last.firstChild, Math.min(last.textContent.length, 30));
      const sel = window.getSelection(); sel.removeAllRanges(); sel.addRange(r); captureSelection();
    });
    await shot(page, lang, 'selection', { x: 280, y: 60, width: 1160, height: 520 });
    await page.evaluate(() => clearPendingSelection());

    // Full-text search
    await page.fill('#textSearchInput', P.search);
    await page.waitForTimeout(400);
    await page.press('#textSearchInput', 'Enter');
    await shot(page, lang, 'search', { x: 0, y: 0, width: 1120, height: 600 });
    await page.evaluate(() => clearTextSearch());

    // Split a code
    await page.evaluate((c) => { openSplitModal(state.codes.find(x => x.name === c).id); }, P.splitCode);
    await page.fill('#splitName', P.splitName);
    await page.evaluate(() => { const rows = [...document.querySelectorAll('#splitList .split-chk')]; rows[2].checked = true; document.getElementById('splitList').dispatchEvent(new Event('change')); });
    await shot(page, lang, 'split', { x: 360, y: 60, width: 720, height: 740 });
    await page.evaluate(() => document.getElementById('splitModal').classList.add('hidden'));

    // Themes board, with one theme's extracts open and the filter on one role
    await page.evaluate(() => { switchTab('themes'); setThemeView('board'); document.getElementById('poolUnassignedOnly').checked = false; state.openThemeExtracts = new Set([state.themes[0].id]); renderThemesView(); });
    await shot(page, lang, 'themes');
    const role = lang === 'ja' ? 'attr\u0001職種\u0001介護福祉士' : 'attr\u0001Role\u0001Care worker';
    await page.evaluate((v) => { setExtractFilter(v); state.openCodeExtracts = new Set([state.codes.find(c => /最初の判断|first call/i.test(c.name)).id]); renderCodePool(); }, role);
    await shot(page, lang, 'filter', { x: 0, y: 50, width: 900, height: 620 });
    await page.evaluate(() => { setExtractFilter(''); state.openCodeExtracts = new Set(); state.openThemeExtracts = new Set(); });

    // Thematic map
    await page.evaluate(() => { setThemeView('map'); renderThemesView(); });
    await shot(page, lang, 'map', { x: 272, y: 50, width: 900, height: 800 });
    await page.evaluate(() => setThemeView('board'));

    // Journal drawer while reading an extract
    await page.evaluate((k) => { switchTab('code'); const seg = state.segments.find(s => s.text.includes(k)); openDocument(seg.docId, seg.id); openJournal(); }, P.keys[1]);
    await page.waitForTimeout(300);
    await shot(page, lang, 'journal', { x: 700, y: 0, width: 740, height: 760 });
    await page.evaluate(() => closeJournal());

    // Audit trail
    await page.evaluate(() => switchTab('audit'));
    await shot(page, lang, 'audit');

    // Writing up: the narrative editor
    await page.evaluate(() => { switchTab('export'); });
    await page.waitForTimeout(300);
    // Top of the narrative editor, with the first theme's extracts open next to its narrative
    await page.evaluate(() => { const d = document.querySelector('#exportPreview details'); if (d) d.open = true; document.getElementById('exportPreview').parentElement.scrollTop = 0; });
    await shot(page, lang, 'writing');

    await ctx.close();
  }
  await browser.close();
})();
