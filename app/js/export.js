// Reflexive Thematic Analysis Canvas — Tab 4: Writing up (Braun & Clarke phase 6)
// MIT License · https://github.com/jdaeyun/reflexive-thematic-analysis-canvas
// Phase 6 is writing an analytic narrative, not producing tables: the first view is a writing space per theme
// (theme.narrative, meta.storyline). Supporting tables are secondary. Every table is built once as a spec
// { title, note, headers, rows } by getTableSpec(); preview, copy, Markdown, CSV and .docx all read it.
// Prevalence (theme × participant) and the code list are optional and left out by default.

const EXPORT_VIEWS = ['narrative', 'summary', 'participants', 'themes', 'matrix', 'codelist', 'appendix']; // labels: tr('exp.nav.<id>')
const NUMBERED_TABLES = ['participants', 'themes', 'matrix', 'codelist'];
const OPTIONAL_TABLES = { matrix: 'includeCounts', codelist: 'includeCodeList' };

// Tables that go into the combined Markdown / .docx, in order
function includedTables(opts) {
  return EXPORT_VIEWS.filter(id => id !== 'narrative' && (!OPTIONAL_TABLES[id] || opts[OPTIONAL_TABLES[id]]));
}
// "Table n." follows the tables actually included
function tableNumber(id, opts) {
  const nums = includedTables(opts).filter(x => NUMBERED_TABLES.includes(x));
  const i = nums.indexOf(id);
  return i >= 0 ? i + 1 : null;
}

// Table language can differ from the interface (e.g. Japanese interface, English manuscript)
function tableLang() {
  const v = document.getElementById('optTableLang')?.value || 'ui';
  return v === 'ui' ? LANG : v;
}

function exportOptions() {
  return {
    maxExtracts: Math.max(1, Math.min(10, Number(document.getElementById('optMaxExtracts')?.value) || 2)),
    includeCodingActions: !!document.getElementById('optIncludeCoding')?.checked,
    includeSetAside: !!document.getElementById('optIncludeSetAside')?.checked,
    includeCounts: !!document.getElementById('optCounts')?.checked,
    includeCodeList: !!document.getElementById('optCodeList')?.checked,
    participantRows: !!document.getElementById('optParticipantRows')?.checked,
    lang: tableLang()
  };
}

function liveThemes(opts) {
  return sortedThemes(null).filter(t => opts.includeSetAside || t.status !== 'discarded');
}
function liveSubthemes(t, opts) {
  return sortedThemes(t.id).filter(s => opts.includeSetAside || s.status !== 'discarded');
}

// Illustrative extracts: only those the researcher marked as key (★), oldest first, up to n. Choosing which
// extracts illustrate a theme is an analytic decision, so nothing is filled in automatically.
function keyExtracts(segs, n) {
  return segs.filter(s => s.key).sort((a, b) => a.createdAt - b.createdAt).slice(0, n);
}
function extractCite(seg, L) {
  const p = participantLabels(participantsForRange(seg.docId, seg.s, seg.e));
  const text = clip(seg.text, 300);
  const who = p || docById(seg.docId)?.name || '—';
  // Do not double the quotation marks when the extract is already a quotation
  const quoted = /^[「『“"].*[」』”"]$/s.test(text);
  if (L === 'ja') return quoted ? `${text}（${who}）` : `「${text}」（${who}）`;
  return quoted ? `${text} (${who})` : `“${text}” (${who})`;
}

function getTableSpec(id, opts = exportOptions()) {
  const L = opts.lang || LANG;
  const T = (k, p) => tr(k, p, L);
  const nPart = countedParticipants().length;
  const byLabel = (a, b) => a.label.localeCompare(b.label, undefined, { numeric: true });
  const setAside = st => st === 'discarded' ? ` (${statusLabel('discarded', L)})` : '';
  const numbered = (key) => { const n = tableNumber(id, opts); return (n ? T('exp.tableN', { n }) + ' ' : '') + T(key); };
  if (id === 'summary') {
    const themes = liveThemes(opts);
    const subs = themes.reduce((a, t) => a + liveSubthemes(t, opts).length, 0);
    const kinds = {};
    for (const d of state.docs) kinds[d.kind] = (kinds[d.kind] || 0) + 1;
    const journal = state.logs.filter(l => l.category === 'journal').length;
    const statusLine = Object.keys(THEME_STATUS).map(k => `${statusLabel(k, L)}: ${state.themes.filter(t => t.status === k).length}`).join(' · ');
    return {
      title: T('exp.summary.title'),
      note: T('exp.summary.note'),
      headers: [T('exp.h.item'), T('exp.h.value')],
      rows: [
        [T('exp.r.project'), state.meta.name || '—'],
        [T('exp.r.question'), state.meta.question || '—'],
        [T('exp.r.approach'), T('approach.reflexive')],
        [T('exp.r.theory'), state.meta.theory || '—'],
        [T('exp.r.orientation'), orientationText(L)],
        [T('exp.r.dataset'), T('exp.v.dataset', { n: state.docs.length, kinds: Object.entries(kinds).map(([k, v]) => `${v} ${k.toUpperCase()}`).join(', ') || '—' })],
        [T('exp.r.length'), datasetLengthText(L)],
        [T('exp.r.dataPrep'), state.meta.dataPrep || '—'],
        [T('exp.r.participants'), String(nPart)],
        // numbers of extracts and codes say nothing about quality: only with the prevalence option
        ...(opts.includeCounts ? [[T('exp.r.extracts'), String(state.segments.length)], [T('exp.r.codes'), String(state.codes.length)]] : []),
        [T('exp.r.themes'), T('exp.v.themes', { t: themes.length, s: subs })],
        [T('exp.r.status'), statusLine],
        [T('exp.r.journal'), String(journal)],
        [T('exp.r.audit'), String(state.logs.length)]
      ]
    };
  }
  if (id === 'participants') {
    const keys = [];
    for (const p of countedParticipants()) for (const k of Object.keys(p.attributes || {})) if (!keys.includes(k)) keys.push(k);
    const parts = countedParticipants().sort(byLabel);
    // RTARG: situate the participant group without compromising anonymity — aggregate by default
    if (!opts.participantRows) {
      const smallCells = []; // values only one participant has: may identify them when combined with the context
      const rows = keys.map(k => {
        const tally = new Map();
        for (const p of parts) { const v = String((p.attributes || {})[k] || '').trim() || T('exp.v.notStated'); tally.set(v, (tally.get(v) || 0) + 1); }
        const vals = [...tally.entries()].sort((a, b) => a[0].localeCompare(b[0], undefined, { numeric: true }));
        if (parts.length > 1) for (const [v, n] of vals) if (n === 1 && v !== T('exp.v.notStated')) smallCells.push(`${k}: ${v}`);
        return [k, vals.map(([v, n]) => T('exp.v.tally', { v, n })).join(L === 'ja' ? '、' : ', ')];
      });
      return {
        title: numbered('exp.participants.titleAgg'),
        note: T('exp.participants.noteAgg'),
        headers: [T('exp.h.characteristic'), T('exp.h.groupN', { n: parts.length })],
        rows: rows.length ? rows : [[T('exp.r.participants'), String(parts.length)]],
        smallCells // shown as a hint in the preview only, never exported
      };
    }
    return {
      title: numbered('exp.participants.title'),
      note: T('exp.participants.noteRows'),
      // extracts per participant is a prevalence count: only with the prevalence option
      headers: [T('exp.h.participant'), ...keys, T('exp.h.documents'), ...(opts.includeCounts ? [T('exp.h.extracts')] : [])],
      rows: parts.map(p => {
        const docs = new Set(state.ptags.filter(t => t.participantId === p.id).map(t => t.docId).concat(state.docs.filter(d => d.defaultParticipantId === p.id).map(d => d.id)));
        const row = [p.label, ...keys.map(k => (p.attributes || {})[k] || '—'), String(docs.size)];
        if (opts.includeCounts) row.push(String(state.segments.filter(s => participantsForRange(s.docId, s.s, s.e).includes(p.id)).length));
        return row;
      })
    };
  }
  if (id === 'themes') {
    const rows = [];
    for (const t of liveThemes(opts)) {
      const subs = liveSubthemes(t, opts);
      const own = codesForTheme(t.id, false);
      const ownSegs = segmentsForTheme(t.id, false);
      const cov = coverage(segmentsForTheme(t.id, true));
      rows.push([
        `${t.name}${setAside(t.status)}` + (opts.includeCounts ? `\n[${T('n.participantsOf', { n: cov.participants.size, of: nPart })}]` : ''),
        subs.length ? '' : '—',
        t.definition || '—',
        own.map(c => c.name).join('; ') || '—',
        keyExtracts(ownSegs, opts.maxExtracts).map(s => extractCite(s, L)).join('\n') || T('exp.v.noKeyExtract')
      ]);
      for (const s of subs) {
        rows.push([
          '',
          `${s.name}${setAside(s.status)}`,
          s.definition || '—',
          codesForTheme(s.id, false).map(c => c.name).join('; ') || '—',
          keyExtracts(segmentsForTheme(s.id, false), opts.maxExtracts).map(x => extractCite(x, L)).join('\n') || T('exp.v.noKeyExtract')
        ]);
      }
    }
    return {
      title: numbered('exp.themes.title'),
      note: T('exp.themes.note'),
      headers: [T('exp.h.theme'), T('exp.h.subtheme'), T('exp.h.definition'), T('exp.h.codes'), T('exp.h.illustrative')],
      rows
    };
  }
  if (id === 'matrix') {
    const parts = countedParticipants().sort(byLabel);
    const rows = [];
    const rowFor = (t, prefix) => {
      const cov = coverage(segmentsForTheme(t.id, true));
      return [prefix + t.name, ...parts.map(p => cov.participants.has(p.id) ? '●' : ''), `${cov.participants.size}/${parts.length}`];
    };
    for (const t of liveThemes(opts)) {
      rows.push(rowFor(t, ''));
      for (const s of liveSubthemes(t, opts)) rows.push(rowFor(s, '↳ '));
    }
    return {
      title: numbered('exp.matrix.title'),
      note: T('exp.matrix.note'),
      headers: [T('exp.h.theme'), ...parts.map(p => p.label), 'n'],
      rows
    };
  }
  if (id === 'codelist') {
    return {
      title: numbered('exp.codelist.title'),
      note: T('exp.codelist.note'),
      // counts per code only with the prevalence option, like everywhere else
      headers: [T('exp.h.code'), T('exp.h.description'), T('exp.h.themes'), ...(opts.includeCounts ? [T('exp.h.extractsShort'), T('exp.h.participants'), T('exp.h.documents')] : [])],
      rows: sortedCodes().map(c => {
        const row = [c.name, c.description || '—', c.themeIds.map(t => themeById(t)?.name).filter(Boolean).join('; ') || '—'];
        if (opts.includeCounts) {
          const segs = segmentsForCode(c.id);
          const cov = coverage(segs);
          row.push(String(segs.length), String(cov.participants.size), String(cov.docs.size));
        }
        return row;
      })
    };
  }
  if (id === 'appendix') {
    const logs = opts.includeCodingActions ? state.logs.filter(l => l.category !== 'system') : filteredLogs('decisions');
    return {
      title: T('exp.appendix.title'),
      note: [T('exp.appendix.notePurpose'), T(opts.includeCodingActions ? 'exp.appendix.noteAll' : 'exp.appendix.noteDecisions'), T('exp.appendix.noteWhy')].join(L === 'ja' ? '' : ' '),
      headers: [T('exp.h.date'), T('exp.h.type'), T('exp.h.entry'), T('exp.h.details')],
      rows: logs.map(l => {
        const linked = l.linkedLogId ? state.logs.find(x => x.id === l.linkedLogId) : null;
        return [
          fmtTime(l.ts, L) + (l.by ? `\n${l.by}` : ''),
          categoryLabel(l.category, L),
          logAction(l, L),
          [
            logDetail(l, L),
            l.from ? `${T('exp.d.from')}: ${logFromTo(l, l.from, L)}` : '',
            l.to ? `${T('exp.d.to')}: ${logFromTo(l, l.to, L)}` : '',
            l.reason ? `${T('audit.why')}: ${l.reason}` : '',
            l.linkedLogId ? `${T('audit.about')}: ${linked ? logAction(linked, L) : T('exp.d.removedEntry')}` : '',
            logContextText(l.ctx, L)
          ].filter(Boolean).join('\n') || '—'
        ];
      })
    };
  }
  return { title: '', note: '', headers: [], rows: [] };
}

function logContextText(ctx, L = LANG) {
  if (!ctx) return '';
  const q = s => L === 'ja' ? `「${s}」` : `“${s}”`;
  const parts = [];
  if (ctx.doc) parts.push(`${tr('ctx.doc', {}, L)} ${q(ctx.doc.name)}`);
  if (ctx.extract) parts.push(`${tr('ctx.extract', {}, L)} ${q(clip(ctx.extract.text, 80))}`);
  if (ctx.quote) parts.push(`${tr('ctx.quote', {}, L)} ${q(clip(ctx.quote.text, 80))}`);
  if (ctx.theme) parts.push(`${tr('ctx.theme', {}, L)} ${q(ctx.theme.name)}`);
  return parts.length ? `${tr('ctx.label', {}, L)}: ${parts.join(' · ')}` : '';
}

// ========================================================
// RENDERERS
// ========================================================
function specToHtml(spec, L = tableLang()) {
  const cell = v => escapeHtml(v).replace(/\n/g, '<br>');
  return `<h3 style="font-family:Georgia,serif;font-size:15px;font-weight:bold;color:#0f172a;margin:0 0 6px">${escapeHtml(spec.title)}</h3>
    <table class="pub-table"><thead><tr>${spec.headers.map(h => `<th>${cell(h)}</th>`).join('')}</tr></thead>
    <tbody>${spec.rows.length ? spec.rows.map(r => `<tr>${r.map(v => `<td>${cell(v)}</td>`).join('')}</tr>`).join('') : `<tr><td colspan="${spec.headers.length}" style="color:#94a3b8">${escapeHtml(tr('exp.noData', {}, L))}</td></tr>`}</tbody></table>
    ${spec.note ? `<p style="font-family:Georgia,serif;font-size:11px;color:#64748b;font-style:italic;margin-top:6px">${escapeHtml(tr('exp.noteLabel', {}, L))} ${escapeHtml(spec.note)}</p>` : ''}`;
}
function specToMarkdown(spec, L = tableLang()) {
  const esc = v => String(v ?? '').replace(/\|/g, '\\|').replace(/\n/g, '<br>');
  let md = `### ${spec.title}\n\n| ${spec.headers.map(esc).join(' | ')} |\n| ${spec.headers.map(() => '---').join(' | ')} |\n`;
  for (const r of spec.rows) md += `| ${r.map(esc).join(' | ')} |\n`;
  if (spec.note) md += `\n*${tr('exp.noteLabel', {}, L)}* ${spec.note}\n`;
  return md + '\n';
}
function rowsToCsv(headers, rows) {
  const q = v => `"${String(v ?? '').replace(/"/g, '""')}"`;
  return '\uFEFF' + [headers, ...rows].map(r => r.map(q).join(',')).join('\r\n');
}

function renderExportView() {
  const opts = exportOptions();
  const nav = document.getElementById('exportNav');
  const navBtn = (id) => {
    const excluded = OPTIONAL_TABLES[id] && !opts[OPTIONAL_TABLES[id]];
    const n = tableNumber(id, opts);
    const label = (n ? tr('exp.tableN', { n }) + ' ' : '') + tr(`exp.nav.${id}`);
    const on = state.exportTable === id;
    return `<button type="button" data-action="exp-nav" data-t="${id}" class="w-full text-left px-3 py-2 text-xs rounded-md cursor-pointer ${on ? 'bg-indigo-600 text-white font-bold' : excluded ? 'text-slate-400 hover:bg-slate-100' : 'text-slate-700 hover:bg-slate-100'}">
      ${id === 'narrative' ? '<i class="ph ph-pen-nib"></i> ' : ''}${escapeHtml(label)}${excluded ? ` <span class="text-[10px] ${on ? 'text-indigo-200' : 'text-slate-400'}">${escapeHtml(tr('exp.notIncluded'))}</span>` : ''}</button>`;
  };
  nav.innerHTML = navBtn('narrative') + `<div class="text-[10px] font-bold text-slate-400 uppercase tracking-wide px-3 pt-3 pb-1">${escapeHtml(tr('exp.supporting'))}</div>` +
    EXPORT_VIEWS.filter(id => id !== 'narrative').map(navBtn).join('');
  const isNarr = state.exportTable === 'narrative';
  document.getElementById('csvBtn').disabled = isNarr;
  document.getElementById('copyTableLabel').textContent = tr(isNarr ? 'exp.copyText' : 'exp.copy');
  if (isNarr) renderNarrativeEditor();
  else {
    const spec = getTableSpec(state.exportTable);
    // Gentle anonymity hint for the group summary (not part of the table, never exported)
    const small = spec.smallCells?.length ? `<div class="mb-3 text-[11px] text-amber-800 bg-amber-50 border border-amber-100 rounded-lg px-3 py-2"><i class="ph ph-lightbulb"></i> ${escapeHtml(tr('hint.smallCells', { list: spec.smallCells.join(', ') }))}</div>` : '';
    document.getElementById('exportPreview').innerHTML = small + specToHtml(spec);
  }
}

// ========================================================
// PHASE 6: ANALYTIC NARRATIVE (writing is part of the analysis)
// ========================================================
function narrativeThemes(opts = exportOptions()) {
  const out = [];
  for (const t of liveThemes(opts)) {
    out.push({ t, depth: 0 });
    for (const s of liveSubthemes(t, opts)) out.push({ t: s, depth: 1 });
  }
  return out;
}

function renderNarrativeEditor() {
  flushAllPendingSaves(); // the boxes are rebuilt below: commit what was typed in them first
  const el = document.getElementById('exportPreview');
  const items = narrativeThemes();
  el.innerHTML = `
    <div class="max-w-3xl">
      <div class="text-[11px] text-slate-500 bg-emerald-50 border border-emerald-100 rounded-lg px-3 py-2 leading-relaxed mb-4">${tr('narr.intro')}</div>
      <label class="block text-xs font-bold text-slate-700 mb-1">${escapeHtml(tr('narr.overview'))}</label>
      <textarea id="narrOverview" rows="4" class="w-full text-sm leading-relaxed border border-slate-300 rounded-lg px-3 py-2 resize-y focus:outline-none focus:border-emerald-500" placeholder="${escapeHtml(tr('narr.overviewPh'))}">${escapeHtml(state.meta.storyline || '')}</textarea>
      ${items.length ? items.map(({ t, depth }) => {
        const segs = [...segmentsForTheme(t.id, depth === 0 ? false : true)].sort((a, b) => (b.key ? 1 : 0) - (a.key ? 1 : 0));
        return `<section class="narr-section mt-6 ${depth ? 'ml-6' : ''}" data-theme="${t.id}">
          <div class="flex items-baseline gap-2">
            <h3 class="${depth ? 'text-sm' : 'text-base'} font-bold text-slate-900">${depth ? '<span class="text-slate-400">↳</span> ' : ''}${escapeHtml(t.name)}</h3>
            <span class="text-[10px] font-bold border rounded px-1 ${THEME_STATUS[t.status]?.cls || ''}">${escapeHtml(statusLabel(t.status))}</span>
          </div>
          ${t.definition ? `<div class="text-[11px] text-slate-500 italic mt-0.5">${escapeHtml(t.definition)}</div>` : `<div class="text-[11px] text-amber-700 mt-0.5">${escapeHtml(tr('narr.noDefinition'))}</div>`}
          <textarea class="narr-text mt-2 w-full text-sm leading-relaxed border border-slate-300 rounded-lg px-3 py-2 resize-y focus:outline-none focus:border-emerald-500" rows="${depth ? 5 : 8}" placeholder="${escapeHtml(tr('narr.themePh'))}">${escapeHtml(t.narrative || '')}</textarea>
          <details class="mt-1">
            <summary class="text-[11px] font-semibold text-indigo-700 cursor-pointer select-none">${escapeHtml(tr('narr.extracts', { n: segs.length }))}</summary>
            <div class="mt-1 space-y-1 max-h-64 overflow-y-auto">${segs.map(s => `<div class="flex items-start gap-1.5">
              <button type="button" data-action="narr-insert" class="narr-insert shrink-0 text-[10px] font-bold text-emerald-700 border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 rounded px-1.5 py-0.5 cursor-pointer" data-seg="${s.id}" title="${escapeHtml(tr('narr.insertTitle'))}">${escapeHtml(tr('narr.insert'))}</button>
              <div class="flex-1 min-w-0">${extractLinkHtml(s)}</div></div>`).join('') || `<div class="text-[11px] text-slate-400">${escapeHtml(tr('code.noExtracts'))}</div>`}</div>
          </details>
        </section>`;
      }).join('') : `<div class="mt-6 text-xs text-slate-400">${escapeHtml(tr('narr.noThemes'))}</div>`}
      <label class="block text-xs font-bold text-slate-700 mt-8 mb-1">${escapeHtml(tr('narr.conclusions'))}</label>
      <div class="text-[11px] text-slate-500 mb-1">${escapeHtml(tr('narr.conclusionsHelp'))}</div>
      <textarea id="narrConclusions" rows="6" class="w-full text-sm leading-relaxed border border-slate-300 rounded-lg px-3 py-2 resize-y focus:outline-none focus:border-emerald-500" placeholder="${escapeHtml(tr('narr.conclusionsPh'))}">${escapeHtml(state.meta.conclusions || '')}</textarea>
    </div>`;

  // Long texts: written while typing (saveSoon), logged once per editing pass (bindPendingCommit)
  const bindMetaText = (box, key, ak) => {
    let logged = state.meta[key] || '';
    box.addEventListener('input', () => { state.meta[key] = box.value; saveSoon(`meta.${key}`, saveMeta); });
    bindPendingCommit(box, async () => {
      state.meta[key] = box.value; // a text field: memory first (ARCHITECTURE.md §6)
      const changed = (state.meta[key] || '') !== logged;
      logged = state.meta[key] || '';
      await saveChange([{ store: 'meta', put: { ...state.meta } }], changed ? { category: 'themes', ak, dk: 'log.d.chars', dp: { n: logged.length } } : []);
    });
  };
  bindMetaText(el.querySelector('#narrConclusions'), 'conclusions', 'log.conclusions');
  bindMetaText(el.querySelector('#narrOverview'), 'storyline', 'log.storyline');
  el.querySelectorAll('.narr-section').forEach(sec => {
    const t = themeById(sec.dataset.theme);
    const ta = sec.querySelector('.narr-text');
    let logged = t.narrative || '';
    ta.dataset.caret = String(ta.value.length); // where “Insert” puts an extract: the last caret position
    const remember = () => { ta.dataset.caret = String(ta.selectionStart ?? ta.value.length); };
    ['keyup', 'click', 'blur', 'input'].forEach(ev => ta.addEventListener(ev, remember));
    ta.addEventListener('input', () => { t.narrative = ta.value; saveSoon(`narr.${t.id}`, () => isLive('themes', t) && dbPut('themes', t)); });
    bindPendingCommit(ta, async () => {
      if (!isLive('themes', t)) return; // deleted (or the project replaced) since the editor was drawn
      t.narrative = ta.value; // a text field: memory first (ARCHITECTURE.md §6)
      const changed = (t.narrative || '') !== logged;
      logged = t.narrative || '';
      await saveChange([{ store: 'themes', put: { ...t } }], changed ? { category: 'themes', ak: 'log.narrative', ap: { theme: t.name }, dk: 'log.d.chars', dp: { n: logged.length } } : []);
    });
  });
}

// An extract cited into the theme's narrative at the last caret position: saved and logged like typed text
function insertExtractInNarrative(sec, segId) {
  const seg = state.segments.find(s => s.id === segId);
  const ta = sec?.querySelector('.narr-text');
  if (!seg || !ta) return;
  const quote = extractCite(seg, tableLang()); // in the language of the write-up, not of the interface
  const caret = Math.min(Number(ta.dataset.caret ?? ta.value.length), ta.value.length);
  const before = ta.value.slice(0, caret), after = ta.value.slice(caret);
  const pad = before && !/\s$/.test(before) ? ' ' : '';
  ta.value = before + pad + quote + after;
  const at = (before + pad + quote).length;
  ta.dataset.caret = String(at);
  ta.focus(); ta.setSelectionRange(at, at);
  ta.dispatchEvent(new Event('input', { bubbles: true }));
}

// "Mostly inductive · Mostly latent" from the Project setup (RTARG: specific orientation to RTA)
function orientationText(L = LANG) {
  const parts = [];
  if (state.meta.orientInductive) parts.push(tr(`orient.ind.${state.meta.orientInductive}`, {}, L));
  if (state.meta.orientLatent) parts.push(tr(`orient.lat.${state.meta.orientLatent}`, {}, L));
  const note = String(state.meta.orientNote || '').trim(); // the researcher's own account; the choices are only a shorthand
  return [parts.join(' · '), note].filter(Boolean).join('\n') || '—';
}

// RTARG: size and scope of the dataset, e.g. range and mean length. Descriptive only — not a marker of quality.
function datasetLengthText(L = LANG) {
  const fmt = n => Math.round(n).toLocaleString(localeOf(L));
  const spaced = s => (s.match(/\s/g) || []).length / Math.max(1, s.length) > 0.08; // space-delimited script → words make sense
  const words = s => s.trim().split(/\s+/).filter(Boolean).length;
  const describe = (texts, key) => {
    if (!texts.length) return '';
    const chars = texts.map(t => t.replace(/\n/g, '').length);
    let out = tr(key, { n: texts.length, min: fmt(Math.min(...chars)), max: fmt(Math.max(...chars)), mean: fmt(chars.reduce((a, b) => a + b, 0) / chars.length) }, L);
    if (texts.every(spaced)) {
      const w = texts.map(words);
      out += tr('exp.v.lenWords', { min: fmt(Math.min(...w)), max: fmt(Math.max(...w)), mean: fmt(w.reduce((a, b) => a + b, 0) / w.length) }, L);
    }
    return out;
  };
  const docs = state.docs.filter(d => d.kind !== 'csv').map(d => d.text);
  const answers = state.docs.filter(d => d.kind === 'csv').flatMap(d => d.blocks.map(b => d.text.slice(b.s, b.e)));
  return [describe(docs, 'exp.v.lenDocs'), describe(answers, 'exp.v.lenAnswers')].filter(Boolean).join('\n') || '—';
}

// The narrative as a list of blocks, shared by copy / Markdown / .docx
function narrativeBlocks(opts) {
  const L = opts.lang;
  // RTARG: the heading is "Analysis", not "Results" or "Findings" (statistics / themes "found")
  const blocks = [{ type: 'h1', text: tr('narr.analysisTitle', {}, L) }];
  const paras = s => String(s || '').split(/\n\s*\n/).map(p => p.trim()).filter(Boolean);
  for (const p of paras(state.meta.storyline)) blocks.push({ type: 'p', text: p });
  // RTARG: an overview of the thematic structure (list, map or table) previews the analysis
  if (typeof mapThemes === 'function' && mapThemes().length) blocks.push({ type: 'figure', text: tr('narr.figureMap', {}, L) });
  for (const { t, depth } of narrativeThemes(opts)) {
    blocks.push({ type: depth ? 'h3' : 'h2', text: t.name });
    const ps = paras(t.narrative);
    if (ps.length) ps.forEach(p => blocks.push({ type: 'p', text: p }));
    else blocks.push({ type: 'p', text: tr('narr.notWritten', {}, L), muted: true });
  }
  // Final section: conclusions across themes (RTARG has no preferred heading; "General discussion" avoids false certainty)
  const concl = paras(state.meta.conclusions);
  if (concl.length) {
    blocks.push({ type: 'h1', text: tr('narr.conclusionsTitle', {}, L) });
    concl.forEach(p => blocks.push({ type: 'p', text: p }));
  }
  return blocks;
}

async function copyCurrentTable() {
  await flushAllPendingSaves(); // what was typed a moment ago, with its log entry
  if (state.exportTable === 'narrative') {
    const blocks = narrativeBlocks(exportOptions());
    const html = blocks.filter(b => b.type !== 'figure').map(b => b.type === 'p' ? `<p>${escapeHtml(b.text).replace(/\n/g, '<br>')}</p>` : `<${b.type}>${escapeHtml(b.text)}</${b.type}>`).join('');
    const text = blocks.filter(b => b.type !== 'figure').map(b => b.text).join('\n\n');
    try {
      await navigator.clipboard.write([new ClipboardItem({ 'text/html': new Blob([html], { type: 'text/html' }), 'text/plain': new Blob([text], { type: 'text/plain' }) })]);
    } catch (e) {
      await navigator.clipboard.writeText(text).catch(() => {});
    }
    showToast(tr('toast.textCopied'), 'success');
    return;
  }
  const spec = getTableSpec(state.exportTable);
  const html = specToHtml(spec).replace('class="pub-table"', 'border="1" style="border-collapse:collapse;font-family:Times New Roman;font-size:10pt"');
  const text = [spec.title, spec.headers.join('\t'), ...spec.rows.map(r => r.join('\t').replace(/\n/g, ' / '))].join('\n');
  try {
    await navigator.clipboard.write([new ClipboardItem({ 'text/html': new Blob([html], { type: 'text/html' }), 'text/plain': new Blob([text], { type: 'text/plain' }) })]);
    showToast(tr('toast.tableCopied'), 'success');
  } catch (e) {
    const range = document.createRange();
    range.selectNodeContents(document.getElementById('exportPreview'));
    const sel = window.getSelection(); sel.removeAllRanges(); sel.addRange(range);
    document.execCommand('copy');
    sel.removeAllRanges();
    showToast(tr('toast.tableCopiedShort'), 'success');
  }
}

async function downloadMarkdown() {
  await flushAllPendingSaves();
  const opts = exportOptions();
  const narr = narrativeBlocks(opts).map(b => b.type === 'figure' ? `*${b.text} — ${tr('narr.figureMd', {}, opts.lang)}*` : b.type === 'h1' ? `## ${b.text}` : b.type === 'h2' ? `### ${b.text}` : b.type === 'h3' ? `#### ${b.text}` : (b.muted ? `*${b.text}*` : b.text)).join('\n\n');
  const md = `# ${state.meta.name || tr('exp.docTitle', {}, opts.lang)}\n\n${narr}\n\n## ${tr('exp.supporting', {}, opts.lang)}\n\n` + includedTables(opts).map(id => specToMarkdown(getTableSpec(id, opts), opts.lang)).join('');
  downloadBlob(new Blob([md], { type: 'text/markdown;charset=utf-8' }), `${safeFileStem()}_writeup.md`);
}
async function downloadCurrentCsv() {
  await flushAllPendingSaves();
  if (state.exportTable === 'narrative') return;
  const spec = getTableSpec(state.exportTable);
  downloadBlob(new Blob([rowsToCsv(spec.headers, spec.rows)], { type: 'text/csv;charset=utf-8' }), `${safeFileStem()}_${state.exportTable}.csv`);
}
// Long format: one row per extract × code, for re-analysis in R / Excel
async function downloadExtractsCsv() {
  await flushAllPendingSaves();
  const L = tableLang();
  const headers = ['csv.document', 'csv.participant', 'csv.code', 'csv.themes', 'csv.extract', 'csv.key', 'csv.memo', 'csv.start', 'csv.end', 'csv.codedBy', 'csv.codedAt'].map(k => tr(k, {}, L));
  const rows = [];
  for (const s of state.segments) {
    for (const cid of s.codeIds) {
      const c = codeById(cid);
      if (!c) continue;
      rows.push([docById(s.docId)?.name || '', participantLabels(participantsForRange(s.docId, s.s, s.e)), c.name,
        c.themeIds.map(t => themeById(t)?.name).filter(Boolean).join('; '), s.text, s.key ? tr('csv.yes', {}, L) : '', s.memo || '', s.s, s.e, s.createdBy || '', new Date(s.createdAt).toISOString()]);
    }
  }
  downloadBlob(new Blob([rowsToCsv(headers, rows)], { type: 'text/csv;charset=utf-8' }), `${safeFileStem()}_extracts.csv`);
}

async function downloadDocx() {
  await flushAllPendingSaves(); // what was typed a moment ago, with its log entry
  if (typeof docx === 'undefined') { await showNotice(tr('err.docxLib')); return; }
  const { Document, Packer, Paragraph, TextRun, Table, TableRow, TableCell, WidthType, BorderStyle, PageOrientation, HeadingLevel } = docx;
  const opts = exportOptions();
  const thick = { style: BorderStyle.SINGLE, size: 12, color: '0F172A' };
  const thin = { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' };
  const none = { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' };
  const L = opts.lang;
  const font = L === 'ja' ? { ascii: 'Times New Roman', hAnsi: 'Times New Roman', eastAsia: 'MS Mincho' } : 'Times New Roman';
  const run = (text, extra = {}) => new TextRun({ text, font, size: 20, ...extra });
  const cellOf = (v, { header = false, last = false } = {}) => new TableCell({
    children: String(v ?? '').split('\n').map(line => new Paragraph({ children: [run(line, { bold: header })], spacing: { after: 40 } })),
    margins: { top: 80, bottom: 80, left: 100, right: 100 },
    borders: { top: header ? thick : none, bottom: header ? thick : (last ? thick : thin), left: none, right: none }
  });
  const title = new Paragraph({ children: [run(state.meta.name || tr('exp.docTitle', {}, L), { bold: true, size: 32 })], spacing: { after: 240 } });
  // Section 1 (portrait): the analytic narrative
  const { ImageRun, AlignmentType } = docx;
  const png = await mapPng(L);
  const narrative = narrativeBlocks(opts).flatMap(b => {
    if (b.type === 'figure') {
      if (!png) return [];
      const w = Math.min(600, png.w), h = Math.round(png.h * (w / png.w));
      return [
        new Paragraph({ alignment: AlignmentType.CENTER, children: [new ImageRun({ data: png.data, transformation: { width: w, height: h } })], spacing: { before: 200 } }),
        new Paragraph({ alignment: AlignmentType.CENTER, children: [run(b.text, { italics: true, size: 18 })], spacing: { after: 240 } })
      ];
    }
    if (b.type === 'p') return new Paragraph({ children: [run(b.text, { size: 22, ...(b.muted ? { italics: true, color: '94A3B8' } : {}) })], spacing: { after: 160, line: 360 } });
    const size = b.type === 'h1' ? 28 : b.type === 'h2' ? 24 : 22;
    return new Paragraph({ heading: b.type === 'h1' ? HeadingLevel.HEADING_1 : b.type === 'h2' ? HeadingLevel.HEADING_2 : HeadingLevel.HEADING_3, children: [run(b.text, { bold: true, size, color: '0F172A' })], spacing: { before: 280, after: 120 } });
  });
  // Section 2 (landscape): supporting tables
  const children = [new Paragraph({ children: [run(tr('exp.supporting', {}, L), { bold: true, size: 28 })], spacing: { after: 120 } })];
  for (const id of includedTables(opts)) {
    const spec = getTableSpec(id, opts);
    children.push(new Paragraph({ children: [run(spec.title, { bold: true, size: 24 })], spacing: { before: 360, after: 120 } }));
    const rows = spec.rows.length ? spec.rows : [spec.headers.map((_, i) => i === 0 ? tr('exp.noData', {}, L) : '')];
    children.push(new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: [
        new TableRow({ tableHeader: true, children: spec.headers.map(h => cellOf(h, { header: true })) }),
        ...rows.map((r, i) => new TableRow({ children: r.map(v => cellOf(v, { last: i === rows.length - 1 })) }))
      ]
    }));
    if (spec.note) children.push(new Paragraph({ children: [run(tr('exp.noteLabel', {}, L) + ' ', { italics: true, size: 18 }), run(spec.note, { size: 18 })], spacing: { before: 80 } }));
  }
  const d = new Document({ sections: [
    { children: [title, ...narrative] },
    { properties: { page: { size: { orientation: PageOrientation.LANDSCAPE } } }, children }
  ] });
  const blob = await Packer.toBlob(d);
  downloadBlob(blob, `${safeFileStem()}_writeup.docx`);
  await recordLog({ category: 'system', ak: 'log.exportedDocx' });
}

function setupExportEvents() {
  delegateActions(document.getElementById('exportNav'), {
    'exp-nav': async el => { await flushAllPendingSaves(); state.exportTable = el.dataset.t; renderExportView(); } // the record shown includes the latest entries
  });
  delegateActions(document.getElementById('exportPreview'), { 'narr-insert': el => insertExtractInNarrative(el.closest('.narr-section'), el.dataset.seg) });
  document.getElementById('copyTableBtn').onclick = copyCurrentTable;
  document.getElementById('mdBtn').onclick = downloadMarkdown;
  document.getElementById('csvBtn').onclick = downloadCurrentCsv;
  document.getElementById('extractsCsvBtn').onclick = downloadExtractsCsv;
  document.getElementById('docxBtn').onclick = downloadDocx;
  ['optMaxExtracts', 'optIncludeCoding', 'optIncludeSetAside', 'optTableLang', 'optCounts', 'optCodeList', 'optParticipantRows'].forEach(id => document.getElementById(id).addEventListener('change', renderExportView));
}
