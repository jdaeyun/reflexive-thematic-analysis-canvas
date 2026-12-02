// Reflexive Thematic Analysis Canvas — Tab 2: Themes (Braun & Clarke phases 3–5)
// MIT License · https://github.com/jdaeyun/reflexive-thematic-analysis-canvas
// One board for generating, reviewing and defining themes. The phases are recursive, so they are
// tracked as a status on each theme (Candidate → Reviewed → Defined) rather than as separate tabs.
// Codes are dragged from the pool into themes (or subthemes); a code may sit in more than one theme.

// One setting for the codebook and the theme board
function setShowCounts(on) {
  state.showCounts = on;
  lsSet('ta_show_counts', on ? 'true' : 'false');
  renderCountsToggles();
  if (state.activeTab === 'code') renderCodebook();
  if (state.activeTab === 'themes') renderThemesView();
}
function renderCountsToggles() {
  document.querySelectorAll('.counts-toggle').forEach(b => {
    b.classList.toggle('counts-on', state.showCounts);
    b.querySelector('.counts-label').textContent = tr(state.showCounts ? 'counts.hide' : 'counts.show');
    b.title = tr('counts.title');
  });
}

function renderThemesView() {
  renderCountsToggles();
  renderThemeToolbar();
  const isMap = state.themeView === 'map';
  document.getElementById('themeBoardPane').classList.toggle('hidden', isMap);
  document.getElementById('themeMapPane').classList.toggle('hidden', !isMap);
  document.getElementById('themeStatusFilter').classList.toggle('hidden', isMap);
  for (const [id, on] of /** @type {[string, boolean][]} */ ([['viewBoardBtn', !isMap], ['viewMapBtn', isMap]])) {
    document.getElementById(id).className = on
      ? 'px-2 py-1 text-[11px] font-bold rounded bg-white text-indigo-700 shadow-sm cursor-pointer flex items-center gap-1'
      : 'px-2 py-1 text-[11px] rounded text-slate-500 hover:text-slate-800 cursor-pointer flex items-center gap-1';
  }
  if (isMap) { renderThemeMap(); return; }
  renderCodePool();
  renderThemeBoard();
}

function renderThemeToolbar() {
  const counts = { all: state.themes.length };
  for (const k of Object.keys(THEME_STATUS)) counts[k] = state.themes.filter(t => t.status === k).length;
  const el = document.getElementById('themeStatusFilter');
  const opts = [['all', tr('themes.all')], ...Object.keys(THEME_STATUS).map(k => [k, statusLabel(k)])];
  el.innerHTML = opts.map(([k, label]) => `<button type="button" data-action="status-filter" data-f="${k}" class="px-2 py-1 text-[11px] rounded-md cursor-pointer border ${state.themeStatusFilter === k ? 'bg-indigo-600 text-white border-indigo-600 font-bold' : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'}">${escapeHtml(label)} <span class="opacity-70">${counts[k] || 0}</span></button>`).join('');
  const nAssigned = state.codes.filter(c => c.themeIds.some(t => themeById(t) && themeById(t).status !== 'discarded')).length;
  document.getElementById('themeProgress').textContent = tr('themes.progress', { a: nAssigned, n: state.codes.length });
}

function renderCodePool() {
  renderExtractFilters();
  const el = document.getElementById('codePool');
  const onlyFree = document.getElementById('poolUnassignedOnly').checked;
  const q = (document.getElementById('poolSearch').value || '').toLowerCase();
  const codes = sortedCodes().filter(c => {
    const live = c.themeIds.filter(t => themeById(t));
    if (onlyFree && live.length) return false;
    return !q || c.name.toLowerCase().includes(q) || (c.description || '').toLowerCase().includes(q);
  });
  if (!state.codes.length) {
    el.innerHTML = `<div class="text-[11px] text-slate-400 p-2 leading-relaxed">${escapeHtml(tr('pool.empty'))}</div>`;
    return;
  }
  if (!codes.length) {
    el.innerHTML = `<div class="text-[11px] text-slate-400 p-2">${escapeHtml(tr(onlyFree ? 'pool.allAssigned' : 'pool.noMatch'))}</div>`;
    return;
  }
  el.innerHTML = codes.map(c => {
    const segs = segmentsForCode(c.id);
    const cov = coverage(segs);
    const open = state.openCodeExtracts.has(c.id);
    const themes = c.themeIds.map(t => themeById(t)?.name).filter(Boolean);
    return `<div class="pool-code bg-white border border-slate-200 rounded-md shadow-sm" data-code="${c.id}">
      <div data-action="pool-row" class="pool-row flex items-start gap-1.5 px-2 py-1.5 cursor-grab" draggable="true" title="${escapeHtml(c.description || tr('pool.dragHint'))}">
        <span class="w-2.5 h-2.5 rounded-sm shrink-0 mt-0.5" style="background:${c.color}"></span>
        <div class="flex-1 min-w-0">
          <div class="text-xs text-slate-800 leading-snug">${escapeHtml(c.name)}</div>
          ${themes.length ? `<div class="text-[10px] text-slate-400 truncate">${escapeHtml(tr('pool.in', { themes: themes.join(', ') }))}</div>` : ''}
        </div>
        ${state.showCounts ? `<span class="text-[10px] text-slate-400 shrink-0" title="${escapeHtml(tr('code.countsHeader'))}">${segs.length}/${cov.participants.size}</span>` : ''}
      </div>
      ${open ? `<div class="px-2 pb-2 space-y-1">${extractListHtml(segs)}</div>` : ''}
    </div>`;
  }).join('');
}

function renderThemeBoard() {
  flushAllPendingSaves(); // the cards are rebuilt below: commit what was typed in them first
  const el = document.getElementById('themeBoard');
  rememberThemeDetails(el);
  const f = state.themeStatusFilter;
  const top = sortedThemes(null).filter(t => f === 'all' || t.status === f || sortedThemes(t.id).some(s => s.status === f));
  if (!state.themes.length) {
    el.innerHTML = `<div class="col-span-full text-center text-xs text-slate-500 bg-white border border-dashed border-slate-300 rounded-xl p-10 leading-relaxed">
      <div class="text-sm font-bold text-slate-700 mb-1">${escapeHtml(tr('board.emptyTitle'))}</div>
      ${tr('board.emptyBody')}
    </div>`;
    return;
  }
  // A reflective question, not a rule: no number of themes counts as too many. Shown once the review has begun.
  const reviewing = state.themes.some(t => t.status === 'reviewed' || t.status === 'defined');
  const ask = reviewing ? `<div class="col-span-full text-[11px] text-slate-500 px-1"><i class="ph ph-lightbulb"></i> ${escapeHtml(tr('hint.themesQ'))}</div>` : '';
  el.innerHTML = ask + top.map((t, i) => themeCardHtml(t, 0, i, top.length)).join('') || `<div class="col-span-full text-xs text-slate-400 p-6 text-center">${escapeHtml(tr('board.noneWithStatus'))}</div>`;
  bindThemeCards(el);
}

// Gentle hints (never blocking). Questions about names, subthemes and the number of themes are shown as plain
// questions where they belong, with no counting thresholds: a number would read as a rule.
function themeHintsHtml(t) {
  const hints = [];
  if (t.status === 'defined' && !(t.definition || '').trim()) hints.push(tr('hint.noDefinition'));
  return hints.map(h => `<div class="mx-3 mt-1 text-[10px] text-amber-800 bg-amber-50 border border-amber-100 rounded px-2 py-1 leading-snug"><i class="ph ph-lightbulb"></i> ${escapeHtml(h)}</div>`).join('');
}

// The theme starts from its central organising concept, not from its codes: the definition (or a question when there is
// none yet) sits under the name; clicking it opens the definition box.
function themeConceptHtml(t) {
  const def = (t.definition || '').trim();
  return `<div class="px-3 mt-1"><button type="button" data-action="theme-concept" class="theme-concept block w-full text-left text-[11px] leading-snug cursor-pointer hover:underline decoration-slate-300" title="${escapeHtml(tr('theme.conceptTitle'))}">
    ${def ? `<span class="text-slate-600 italic">${escapeHtml(clip(def, 220))}</span>` : `<span class="text-slate-400"><i class="ph ph-target"></i> ${escapeHtml(tr('theme.conceptQ'))}</span>`}</button></div>`;
}
// Extracts of the theme; those that reach it through its own codes can be set aside from it (review, phase 4)
function themeExtractListHtml(t, segs) {
  const own = themeOwnSegmentIds(t.id);
  return `<div class="mx-3 mb-3 space-y-1 max-h-72 overflow-y-auto">${segs.map(s => `<div class="flex items-start gap-1">
    <div class="flex-1 min-w-0">${extractLinkHtml(s)}</div>
    ${own.has(s.id) ? `<button type="button" data-action="theme-setaside" class="theme-setaside shrink-0 mt-1 text-slate-300 hover:text-amber-700 cursor-pointer" data-seg="${s.id}" title="${escapeHtml(tr('theme.setAsideTitle'))}"><i class="ph ph-minus-circle"></i></button>` : '<span class="w-3.5 shrink-0"></span>'}
  </div>`).join('')}</div>`;
}
function themeSetAsideHtml(t) {
  const segs = setAsideSegmentsForTheme(t.id);
  if (!segs.length) return '';
  return `<details class="mx-3 mb-2.5">
    <summary class="text-[11px] font-semibold text-amber-800 cursor-pointer select-none">${escapeHtml(tr('theme.setAsideList', { n: segs.length }))}</summary>
    <div class="mt-1 text-[10px] text-slate-500 leading-snug">${escapeHtml(tr('theme.setAsideHelp'))}</div>
    <div class="mt-1 space-y-1 max-h-60 overflow-y-auto">${segs.map(s => `<div class="flex items-start gap-1 opacity-75">
      <div class="flex-1 min-w-0">${extractLinkHtml(s)}</div>
      <button type="button" data-action="theme-putback" class="theme-putback shrink-0 mt-1 text-[10px] font-semibold text-indigo-700 hover:underline cursor-pointer" data-seg="${s.id}">${escapeHtml(tr('theme.putBack'))}</button>
    </div>`).join('')}</div>
  </details>`;
}

async function setAsideExtract(themeId, segId) {
  const t = themeById(themeId), seg = state.segments.find(s => s.id === segId);
  if (!t || !seg) return;
  pushUndo(['undo.setAside', {}], ['themes']);
  const [entry] = await saveChange([{ store: 'themes', put: { ...t, excludedSegIds: [...new Set([...(t.excludedSegIds || []), segId])] } }],
    { category: 'themes', ak: 'log.extractSetAside', ap: { theme: t.name }, detail: `“${clip(seg.text, 120)}”` });
  commitUndo();
  renderThemesView();
  promptNote({ title: tr('prompt.setAside', { theme: clip(t.name, 40) }), placeholder: tr('prompt.setAsidePh'), logEntry: entry });
}
async function putBackExtract(themeId, segId) {
  const t = themeById(themeId), seg = state.segments.find(s => s.id === segId);
  if (!t || !seg) return;
  pushUndo(['undo.putBack', {}], ['themes']);
  await saveChange([{ store: 'themes', put: { ...t, excludedSegIds: (t.excludedSegIds || []).filter(id => id !== segId) } }],
    { category: 'themes', ak: 'log.extractPutBack', ap: { theme: t.name }, detail: `“${clip(seg.text, 120)}”` });
  commitUndo();
  renderThemesView();
}

function themeCardHtml(t, depth, idx, total) {
  const st = THEME_STATUS[t.status] || THEME_STATUS.candidate;
  const ownCodes = codesForTheme(t.id, false);
  const segs = segmentsForTheme(t.id, true);
  const cov = coverage(segs);
  const nPart = countedParticipants().length;
  const subs = depth === 0 ? sortedThemes(t.id) : [];
  const open = state.openThemeExtracts.has(t.id);
  const shown = filterSegments(segs); // the extract filter (tab 2 code pool) narrows what is read, not the counts
  const keyFirst = [...shown].sort((a, b) => (b.key ? 1 : 0) - (a.key ? 1 : 0));
  return `<div class="theme-card ${depth ? 'bg-slate-50 border-slate-200 mt-2' : 'bg-white border-slate-300 shadow-sm'} border rounded-xl ${t.status === 'discarded' ? 'opacity-60' : ''}" data-theme="${t.id}">
    <div class="flex items-center gap-1.5 px-3 pt-2.5">
      <i class="ph ${depth ? 'ph-arrow-elbow-down-right' : 'ph-shapes'} text-slate-400"></i>
      <input class="theme-name flex-1 min-w-0 text-sm font-bold text-slate-900 bg-transparent border-b border-transparent hover:border-slate-200 focus:border-indigo-500 focus:outline-none px-0.5" value="${escapeHtml(t.name)}" placeholder="${escapeHtml(tr(depth ? 'theme.subNamePh' : 'theme.namePh'))}">
      <select data-action="theme-status" class="theme-status text-[11px] font-bold border rounded-md px-1 py-0.5 cursor-pointer ${st.cls}" title="${escapeHtml(tr('theme.statusTitle'))}">
        ${Object.keys(THEME_STATUS).map(k => `<option value="${k}" ${t.status === k ? 'selected' : ''}>${escapeHtml(statusLabel(k))}</option>`).join('')}
      </select>
      ${depth === 0 ? `<button data-action="theme-up" class="theme-up text-slate-300 hover:text-slate-700 cursor-pointer ${idx === 0 ? 'invisible' : ''}" title="${escapeHtml(tr('theme.up'))}"><i class="ph ph-caret-up"></i></button>
      <button data-action="theme-down" class="theme-down text-slate-300 hover:text-slate-700 cursor-pointer ${idx === total - 1 ? 'invisible' : ''}" title="${escapeHtml(tr('theme.down'))}"><i class="ph ph-caret-down"></i></button>` : ''}
      <button data-action="theme-delete" class="theme-delete text-slate-300 hover:text-rose-600 cursor-pointer" title="${escapeHtml(tr(depth ? 'theme.deleteSub' : 'theme.delete'))}"><i class="ph ph-trash"></i></button>
    </div>
    <div class="px-3 text-[10px] text-slate-500 mt-0.5">${escapeHtml(tr('n.codes', { n: ownCodes.length }))}${subs.length ? ` + ${escapeHtml(tr('n.subthemes', { n: subs.length }))}` : ''}${state.showCounts ? ` · ${escapeHtml(tr('n.extracts', { n: segs.length }))} · <b>${escapeHtml(tr('n.participantsOf', { n: cov.participants.size, of: nPart }))}</b> · ${escapeHtml(tr('n.documents', { n: cov.docs.size }))}` : ''}</div>
    ${themeConceptHtml(t)}
    ${themeHintsHtml(t)}

    <div class="mx-3 mt-2 text-[10px] font-semibold text-slate-400">${escapeHtml(tr('theme.codesLabel'))}</div>
    <div class="theme-drop mx-3 mt-0.5 min-h-[38px] rounded-lg border-2 border-dashed border-slate-200 p-1.5 flex flex-wrap gap-1 content-start" title="${escapeHtml(tr('theme.dropHere'))}">
      ${ownCodes.length ? ownCodes.map(c => `<span class="theme-code inline-flex items-center gap-1 text-[11px] pl-1.5 pr-1 py-0.5 rounded border bg-white cursor-grab" draggable="true" data-code="${c.id}" style="border-color:${c.color}" title="${escapeHtml(c.description || tr('theme.dragToMove'))}">
        <span class="w-2 h-2 rounded-sm" style="background:${c.color}"></span>${escapeHtml(c.name)}${state.showCounts ? ` <span class="text-slate-400">${segmentsForCode(c.id).length}</span>` : ''}
        <button data-action="theme-code-remove" class="theme-code-remove text-slate-300 hover:text-rose-600 cursor-pointer" title="${escapeHtml(tr('theme.removeCode'))}" aria-label="${escapeHtml(tr('theme.removeCode'))}: ${escapeHtml(c.name)}"><i class="ph ph-x text-[10px]"></i></button></span>`).join('') : `<span class="text-[11px] text-slate-400 px-1 py-1">${escapeHtml(tr('theme.dropHere'))}</span>`}
    </div>
    ${(() => {
      // Same as dragging a code here, for keyboard and touch
      const addable = sortedCodes().filter(c => !c.themeIds.includes(t.id));
      return addable.length ? `<div class="px-3 mt-1"><select data-action="theme-add-code" class="theme-add-code w-full text-[11px] border border-slate-200 rounded px-1.5 py-0.5 bg-white text-slate-600 cursor-pointer" aria-label="${escapeHtml(tr('theme.addCode'))}"><option value="">${escapeHtml(tr('theme.addCode'))}</option>${addable.map(c => `<option value="${c.id}">${escapeHtml(c.name)}${c.themeIds.length ? ' ·' : ''}</option>`).join('')}</select></div>` : '';
    })()}

    <details class="theme-details mx-3 mt-2 group" data-k="review" data-default="${t.status !== 'candidate' ? 1 : 0}" ${detailsOpen(t.id, 'review', t.status !== 'candidate') ? 'open' : ''}>
      <summary class="text-[11px] font-bold text-sky-700 cursor-pointer select-none">${escapeHtml(tr('theme.phase4'))} ${(t.reviewNote || '').trim() ? '✓' : ''}</summary>
      <div class="mt-1 space-y-1">
        <ul class="text-[11px] text-slate-600 leading-snug list-disc ml-4"><li>${escapeHtml(tr('theme.reviewQExtracts'))}</li><li>${escapeHtml(tr('theme.reviewQDataset'))}</li></ul>
        <textarea class="theme-review w-full text-[11px] border border-slate-300 rounded px-2 py-1 resize-y focus:outline-none focus:border-sky-500" rows="2" placeholder="${escapeHtml(tr('theme.reviewPh'))}">${escapeHtml(t.reviewNote || '')}</textarea>
      </div>
    </details>
    <details class="theme-details mx-3 mt-1.5" data-k="def" data-default="${t.status === 'reviewed' || t.status === 'defined' ? 1 : 0}" ${detailsOpen(t.id, 'def', t.status === 'reviewed' || t.status === 'defined') ? 'open' : ''}>
      <summary class="text-[11px] font-bold text-emerald-700 cursor-pointer select-none">${escapeHtml(tr('theme.phase5'))} ${t.definition ? '✓' : ''}</summary>
      <div class="mt-1 text-[11px] text-slate-600 leading-snug">${escapeHtml(tr('theme.nameQ'))}</div>
      <textarea class="theme-def mt-1 w-full text-[11px] border border-slate-300 rounded px-2 py-1 resize-y focus:outline-none focus:border-emerald-500" rows="3" placeholder="${escapeHtml(tr('theme.defPh'))}">${escapeHtml(t.definition || '')}</textarea>
    </details>

    <div class="mx-3 mt-1.5 mb-2.5 flex items-center gap-3">
      <button data-action="theme-toggle-extracts" class="theme-toggle-extracts text-[11px] font-semibold text-indigo-700 hover:underline cursor-pointer" ${shown.length ? '' : 'disabled'}>${escapeHtml(tr(open ? 'theme.hideExtracts' : 'theme.showExtracts', { n: shown.length }))}${state.extractFilter ? ` · ${escapeHtml(extractFilterLabel())}` : ''}</button>
      ${depth === 0 ? `<button data-action="theme-add-sub" class="theme-add-sub text-[11px] text-slate-500 hover:text-slate-800 cursor-pointer">${escapeHtml(tr('theme.addSub'))}</button>` : ''}
    </div>
    ${open ? themeExtractListHtml(t, keyFirst) : ''}
    ${themeSetAsideHtml(t)}
    ${subs.length ? `<div class="px-3 pb-3"><div class="text-[11px] text-slate-500 leading-snug"><i class="ph ph-lightbulb"></i> ${escapeHtml(tr('hint.subthemesQ'))}</div>${subs.map(s => themeCardHtml(s, 1, 0, 0)).join('')}</div>` : ''}
  </div>`;
}

// Review / definition sections: open by default once the status asks for them; a section the user opened or closed
// by hand stays that way across re-renders (until the page is reloaded).
const themeDetailsState = new Map(); // `${themeId}:${k}` → open
function rememberThemeDetails(root) {
  // read from the cards about to be replaced ('toggle' events arrive too late for a re-render straight after a click)
  root.querySelectorAll('.theme-details').forEach(d => {
    const card = d.closest('.theme-card');
    if (!card) return;
    const byDefault = d.dataset.default === '1'; // as rendered, before a status change that may follow
    const key = `${card.dataset.theme}:${d.dataset.k}`;
    if (d.open !== byDefault || themeDetailsState.has(key)) themeDetailsState.set(key, d.open);
  });
}
function detailsOpen(themeId, k, byDefault) {
  const v = themeDetailsState.get(`${themeId}:${k}`);
  return v === undefined ? byDefault : v;
}

// What the theme cards' buttons and selects do (data-action, run by one listener on #themeBoard: setupThemeEvents).
// el: the element with data-action; tid: the id of the card it belongs to.
const THEME_ACTIONS = {
  'theme-add-code': (el, tid) => { if (el.value) return addCodeToTheme(el.value, tid, null); },
  'theme-status': (el, tid) => setThemeStatus(tid, el.value),
  'theme-concept': (el, tid) => {
    const card = el.closest('.theme-card');
    const d = [...card.querySelectorAll('.theme-details')].find(x => x.closest('.theme-card') === card && x.dataset.k === 'def');
    if (!d) return;
    d.open = true;
    themeDetailsState.set(`${tid}:def`, true);
    d.querySelector('.theme-def')?.focus();
  },
  'theme-setaside': (el, tid) => setAsideExtract(tid, el.dataset.seg),
  'theme-putback': (el, tid) => putBackExtract(tid, el.dataset.seg),
  'theme-up': (el, tid) => moveTheme(tid, -1),
  'theme-down': (el, tid) => moveTheme(tid, 1),
  'theme-delete': (el, tid) => deleteTheme(tid),
  'theme-add-sub': (el, tid) => createTheme(tr('theme.newSub'), tid),
  'theme-toggle-extracts': (el, tid) => {
    if (state.openThemeExtracts.has(tid)) state.openThemeExtracts.delete(tid); else state.openThemeExtracts.add(tid);
    renderThemeBoard();
  },
  'theme-code-remove': (el, tid) => removeCodeFromTheme(el.closest('.theme-code').dataset.code, tid)
};

async function setThemeStatus(tid, v) {
  const t = themeById(tid);
  if (!t || t.status === v) return;
  const from = t.status;
  const ops = [{ store: 'themes', put: { ...t, status: v } }];
  const [entry] = await saveChange(ops, { category: 'themes', ak: 'log.statusChanged', ap: { theme: t.name }, from, to: v, ft: 'status', snapshot: takeSnapshot(ops) });
  renderThemesView();
  // Moving a theme back is part of the recursive process, not a step backwards: say so in the prompt
  const rank = { candidate: 0, reviewed: 1, defined: 2 };
  const back = v in rank && from in rank && rank[v] < rank[from];
  promptNote({ title: tr('prompt.status', { theme: clip(t.name, 40), from: statusLabel(from), to: statusLabel(v) }), placeholder: back ? tr('prompt.statusBackPh') : undefined, logEntry: entry });
}

// Text fields (bindPendingCommit) and drag and drop stay bound per card: they hold state of their own
function bindThemeCards(root) {
  root.querySelectorAll('.theme-card').forEach(card => {
    const tid = card.dataset.theme;
    const t = themeById(tid);
    // Only bind controls that belong to this card, not to nested subtheme cards
    const own = sel => [...card.querySelectorAll(sel)].filter(x => x.closest('.theme-card') === card);
    const one = sel => own(sel)[0];
    const nameEl = one('.theme-name');
    bindPendingCommit(nameEl, async () => {
      const v = nameEl.value.trim();
      if (!isLive('themes', t)) return; // deleted (or the project replaced) since the card was drawn
      if (!v || v === t.name) { nameEl.value = t.name; return; }
      const from = t.name;
      t.name = v; // a text field: memory first (ARCHITECTURE.md §6)
      renderThemeToolbar();
      await saveChange([{ store: 'themes', put: { ...t } }], { category: 'themes', ak: t.parentId ? 'log.subRenamed' : 'log.themeRenamed', from, to: v });
    });
    // Review note and definition: saved and logged with before / after, even if the page is closed straight away
    for (const [cls, key, ak] of [['.theme-review', 'reviewNote', 'log.reviewNote'], ['.theme-def', 'definition', 'log.definition']]) {
      const box = one(cls);
      bindPendingCommit(box, async () => {
        const v = box.value.trim(), from = t[key] || '';
        if (!isLive('themes', t) || v === from) return;
        t[key] = v; // a text field: memory first (ARCHITECTURE.md §6)
        await saveChange([{ store: 'themes', put: { ...t } }], { category: 'themes', ak, ap: { theme: t.name }, from, to: v });
      });
    }

    // Codes inside the theme: drag to move, × to remove
    own('.theme-code').forEach(chip => {
      chip.addEventListener('dragstart', e => {
        e.stopPropagation();
        e.dataTransfer.setData('text/x-ta-code', chip.dataset.code);
        e.dataTransfer.setData('text/x-ta-from-theme', tid);
      });
    });
    const drop = one('.theme-drop');
    drop.addEventListener('dragover', e => {
      if (![...e.dataTransfer.types].includes('text/x-ta-code')) return;
      e.preventDefault(); e.stopPropagation(); drop.classList.add('theme-drop-over');
    });
    drop.addEventListener('dragleave', () => drop.classList.remove('theme-drop-over'));
    drop.addEventListener('drop', async e => {
      e.preventDefault(); e.stopPropagation();
      drop.classList.remove('theme-drop-over');
      const cid = e.dataTransfer.getData('text/x-ta-code');
      const from = e.dataTransfer.getData('text/x-ta-from-theme');
      if (cid) await addCodeToTheme(cid, tid, from || null);
    });
  });
}

async function createTheme(name, parentId = null) {
  const clean = String(name || '').trim();
  if (!clean) return;
  const t = { id: uid('thm'), name: clean, parentId, status: 'candidate', definition: '', reviewNote: '', order: sortedThemes(parentId).length, createdAt: Date.now() };
  const parent = parentId ? themeById(parentId) : null;
  const [entry] = await saveChange([{ store: 'themes', put: t }], { category: 'themes', ak: parent ? 'log.subCreated' : 'log.themeCreated', ap: { theme: t.name, parent: parent?.name || '' } });
  state.lastThemeId = t.id;
  if (!parent && state.themes.length === 1) {
    promptNote({ title: tr('prompt.firstTheme'), placeholder: tr('prompt.firstThemePh'), mode: 'journal', logEntry: entry, ttl: 20000 });
  }
  if (state.themeStatusFilter !== 'all' && state.themeStatusFilter !== 'candidate') state.themeStatusFilter = 'all';
  renderThemesView();
  const input = document.querySelector(`.theme-card[data-theme="${t.id}"] .theme-name`);
  if (input && parentId) { input.focus(); input.select(); }
}

async function addCodeToTheme(codeId, themeId, fromThemeId) {
  const c = codeById(codeId), t = themeById(themeId);
  if (!c || !t || fromThemeId === themeId) return;
  const kept = fromThemeId ? c.themeIds.filter(x => x !== fromThemeId) : c.themeIds;
  const from = fromThemeId ? themeById(fromThemeId) : null;
  await saveChange([{ store: 'codes', put: { ...c, themeIds: kept.includes(themeId) ? kept : [...kept, themeId] } }],
    { category: 'themes', ak: from ? 'log.codeMoved' : 'log.codeAddedToTheme', ap: { code: c.name, from: from?.name || '', theme: t.name } });
  renderThemesView();
}

async function removeCodeFromTheme(codeId, themeId) {
  const c = codeById(codeId), t = themeById(themeId);
  if (!c || !t) return;
  await saveChange([{ store: 'codes', put: { ...c, themeIds: c.themeIds.filter(x => x !== themeId) } }], { category: 'themes', ak: 'log.codeRemovedFromTheme', ap: { code: c.name, theme: t.name } });
  renderThemesView();
}

async function moveTheme(themeId, dir) {
  const t = themeById(themeId);
  const list = sortedThemes(t.parentId || null);
  const i = list.findIndex(x => x.id === themeId);
  const j = i + dir;
  if (j < 0 || j >= list.length) return;
  [list[i], list[j]] = [list[j], list[i]];
  // the order of themes on the board is layout, not an interpretive change: no entry
  await saveChange(putOps('themes', list.map((x, k) => ({ ...x, order: k }))));
  renderThemeBoard();
}

async function deleteTheme(themeId) {
  const t = themeById(themeId);
  if (!t) return;
  const subs = state.themes.filter(x => x.parentId === themeId);
  pushUndo(['undo.deleteTheme', { theme: t.name }], ['themes', 'codes', 'meta']);
  const changed = state.codes.filter(c => c.themeIds.includes(themeId));
  const ops = [
    ...putOps('themes', subs.map(s => ({ ...s, parentId: null }))),
    ...putOps('codes', changed.map(c => ({ ...c, themeIds: c.themeIds.filter(x => x !== themeId) }))),
    { store: 'themes', del: themeId }
  ];
  // links on the thematic map that touched this theme go with it (back again on undo)
  const links = state.meta.mapLinks || [];
  if (links.some(l => l.from === themeId || l.to === themeId)) ops.push({ store: 'meta', put: { ...state.meta, mapLinks: links.filter(l => l.from !== themeId && l.to !== themeId) } });
  const [entry] = await saveChange(ops, { category: 'themes', ak: t.parentId ? 'log.subDeleted' : 'log.themeDeleted', ap: { theme: t.name }, dk: 'log.d.returned', dp: { n: changed.length }, snapshot: takeSnapshot(ops) });
  commitUndo();
  renderThemesView();
  undoToast(tr('toast.themeDeleted', { theme: t.name }));
  promptNote({ title: tr('prompt.deleted', { theme: clip(t.name, 40) }), logEntry: entry });
}

function setupThemeEvents() {
  delegateActions(document.getElementById('themeStatusFilter'), { 'status-filter': el => { state.themeStatusFilter = el.dataset.f; renderThemesView(); } });
  const pool = document.getElementById('codePool');
  delegateActions(pool, {
    'pool-row': (el, cid) => {
      if (state.openCodeExtracts.has(cid)) state.openCodeExtracts.delete(cid); else state.openCodeExtracts.add(cid);
      renderCodePool();
    }
  }, el => el.closest('.pool-code')?.dataset.code);
  pool.addEventListener('dragstart', e => {
    const row = e.target.closest('.pool-row');
    if (row) { e.dataTransfer.setData('text/x-ta-code', row.closest('.pool-code').dataset.code); e.dataTransfer.setData('text/x-ta-from-theme', ''); }
  });
  const board = document.getElementById('themeBoard');
  delegateActions(board, THEME_ACTIONS, el => el.closest('.theme-card')?.dataset.theme);
  // The theme last touched is the context of a journal note
  const mark = (e) => {
    const tid = e.target.closest('.theme-card')?.dataset.theme;
    if (tid && state.lastThemeId !== tid) { state.lastThemeId = tid; refreshJournalContext(); }
  };
  board.addEventListener('pointerdown', mark);
  board.addEventListener('focusin', mark);
  document.querySelectorAll('.counts-toggle').forEach(b => b.onclick = () => setShowCounts(!state.showCounts));
  const inp = document.getElementById('newThemeInput');
  const go = () => { createTheme(inp.value); inp.value = ''; };
  inp.addEventListener('keydown', e => { if (e.key === 'Enter') go(); });
  document.getElementById('newThemeBtn').onclick = go;
  document.getElementById('poolUnassignedOnly').onchange = renderCodePool;
  document.getElementById('poolSearch').addEventListener('input', renderCodePool);
  // Dropping a theme's code back on the pool removes it from that theme
  pool.addEventListener('dragover', e => { if ([...e.dataTransfer.types].includes('text/x-ta-from-theme')) e.preventDefault(); });
  pool.addEventListener('drop', async e => {
    const from = e.dataTransfer.getData('text/x-ta-from-theme');
    const cid = e.dataTransfer.getData('text/x-ta-code');
    if (from && cid) { e.preventDefault(); await removeCodeFromTheme(cid, from); }
  });
}
