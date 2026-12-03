// Reflexive Thematic Analysis Canvas — Core
// MIT License · https://github.com/jdaeyun/reflexive-thematic-analysis-canvas
// IndexedDB storage, app state, audit log, undo snapshots and shared helpers. Must load first.
// Classic <script> (shared global scope); see the load order in ta_canvas.html.

// ========================================================
// INDEXEDDB
// ========================================================
const TA_DB_NAME = DEMO_MODE ? 'ReflexiveThematicAnalysisCanvasDB_demo' : 'ReflexiveThematicAnalysisCanvasDB'; // ?demo: its own
const TA_DB_VERSION = 1;
// docs: imported sources (plain text, fixed at import) · segments: coded extracts · ptags: participant ranges
// codes · themes · participants · logs: audit trail + reflexive journal · meta: project settings
const TA_STORES = ['docs', 'segments', 'ptags', 'codes', 'themes', 'participants', 'logs', 'meta'];
let taDbPromise = null;

function initDB() {
  if (taDbPromise) return taDbPromise;
  taDbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(TA_DB_NAME, TA_DB_VERSION);
    req.onupgradeneeded = (e) => {
      const db = req.result;
      for (const s of TA_STORES) if (!db.objectStoreNames.contains(s)) db.createObjectStore(s, { keyPath: 'id' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => { taDbPromise = null; reject(req.error); };
  });
  return taDbPromise;
}

function flashSaveStatus(status = 'saved') {
  const badge = document.getElementById('saveStatusBadge');
  if (!badge) return;
  badge.classList.remove('hidden');
  if (status === 'error') {
    badge.className = 'inline-flex items-center space-x-1 px-2 py-1 rounded-md text-[11px] font-bold whitespace-nowrap bg-rose-50 text-rose-700 border border-rose-200';
    badge.innerHTML = `<i class="ph ph-warning-circle"></i><span>${escapeHtml(tr('save.error'))}</span>`;
  } else {
    const time = new Date().toLocaleTimeString(localeOf(), { hour: '2-digit', minute: '2-digit' });
    badge.className = 'inline-flex items-center space-x-1 px-2 py-1 rounded-md text-[11px] font-bold whitespace-nowrap bg-emerald-50 text-emerald-700 border border-emerald-200';
    badge.title = tr('save.saved', { time });
    badge.innerHTML = `<i class="ph ph-check-circle"></i><span class="hidden xl:inline">${escapeHtml(tr('save.saved', { time }))}</span>`;
  }
}

// One record, outside saveChange: only drafts saved while typing (saveSoon) and saveMeta use it
async function dbPut(store, item) {
  const db = await initDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, 'readwrite');
    tx.objectStore(store).put(item);
    tx.oncomplete = () => { flashSaveStatus('saved'); resolve(); };
    tx.onerror = () => { flashSaveStatus('error'); reject(tx.error); };
    tx.onabort = () => { flashSaveStatus('error'); reject(tx.error || new Error('IndexedDB transaction aborted')); };
  });
}
async function dbGetAll(store) {
  const db = await initDB();
  return new Promise((resolve, reject) => {
    const req = db.transaction(store, 'readonly').objectStore(store).getAll();
    req.onsuccess = e => resolve(e.target.result);
    req.onerror = () => reject(req.error);
  });
}

// Replaces the whole project (every collection + meta) in ONE transaction: if anything fails (quota, a bad item),
// IndexedDB rolls all of it back and the project that was there stays as it was. Used by Restore and Reset.
async function dbReplaceProject(collections, meta) {
  const db = await initDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(TA_STORES, 'readwrite');
    try {
      for (const c of COLLECTIONS) {
        const os = tx.objectStore(c);
        os.clear();
        for (const it of collections[c] || []) os.put(it);
      }
      const ms = tx.objectStore('meta');
      ms.clear();
      ms.put(meta);
    } catch (e) {
      try { tx.abort(); } catch (err) { /* already aborted */ }
      flashSaveStatus('error');
      reject(e);
      return;
    }
    tx.oncomplete = () => { flashSaveStatus('saved'); resolve(); };
    tx.onerror = () => { flashSaveStatus('error'); reject(tx.error); };
    tx.onabort = () => { flashSaveStatus('error'); reject(tx.error || new Error('IndexedDB transaction aborted')); };
  });
}
// Writes ops ({ store, put } / { store, del }) to their stores in ONE transaction (saveChange)
async function dbCommit(ops) {
  const db = await initDB();
  const stores = [...new Set(ops.map(o => o.store))];
  return new Promise((resolve, reject) => {
    const tx = db.transaction(stores, 'readwrite');
    try {
      for (const op of ops) {
        const os = tx.objectStore(op.store);
        if (op.del !== undefined) os.delete(op.del); else os.put(op.put);
      }
    } catch (e) {
      try { tx.abort(); } catch (err) { /* already aborted */ }
      flashSaveStatus('error');
      reject(e);
      return;
    }
    tx.oncomplete = () => { flashSaveStatus('saved'); resolve(); };
    tx.onerror = () => { flashSaveStatus('error'); reject(tx.error); };
    tx.onabort = () => { flashSaveStatus('error'); reject(tx.error || new Error('IndexedDB transaction aborted')); };
  });
}

// ========================================================
// STATE
// ========================================================
const state = {
  researcherId: lsGet('ta_researcher_id', ''),
  meta: { id: 'project', name: '', question: '', approach: 'reflexive', createdAt: Date.now() }, // = defaultMeta()
  docs: [],         // { id, name, kind: 'txt'|'csv'|'docx'|'doc', encoding, text, blocks: [{ s, e, label }], defaultParticipantId, note, createdAt }
  segments: [],     // { id, docId, s, e, text, codeIds: [], memo, key: bool, createdBy, createdAt }
  ptags: [],        // { id, docId, s, e, participantId }
  codes: [],        // { id, name, description, color, themeIds: [], createdAt, order }
  themes: [],       // { id, name, parentId, status: 'candidate'|'reviewed'|'defined'|'discarded', definition, reviewNote, order, createdAt } (checkedExtracts / checkedDataset: older data, no longer used)
  participants: [], // { id, label, role: 'participant'|'interviewer', attributes: { key: value }, color, createdAt }
  logs: [],         // { id, ts, category, action, detail, from, to, by }
  activeTab: 'code',
  activeDocId: null,
  pendingSel: null, // { docId, s, e, text }
  activeSegId: null,
  codeFilter: '',
  textQuery: '',     // full-text search over all documents (tab 1, left column)
  searchHits: [],    // [{ docId, s, e }] for textQuery, in document order
  searchIdx: -1,     // hit shown in the viewer
  // Read extracts from one group: null | { type: 'attr', key, value } | { type: 'par', id }.
  // For reading across groups only: counts, the theme structure and exports ignore it.
  extractFilter: null,
  themeStatusFilter: 'all',
  themeView: lsGet('ta_theme_view') === 'map' ? 'map' : 'board',
  openThemeExtracts: new Set(),
  openCodeExtracts: new Set(),
  exportTable: 'narrative',
  // Prevalence counts (extracts / participants per code and theme) are hidden by default: in reflexive TA
  // frequency does not decide what matters, and constant numbers nudge "more = more important"
  showCounts: lsGet('ta_show_counts') === 'true',
  // How coded text is highlighted in the viewer (display preference, per browser): standard | soft | underline
  markerStyle: lsGet('ta_marker_style', 'standard'),
  auditFilter: 'decisions', // single coding actions are hidden by default so journal notes stay visible
  lastThemeId: null,        // theme card the user last worked on (journal context)
  undoStack: []
};

const COLLECTIONS = ['docs', 'segments', 'ptags', 'codes', 'themes', 'participants', 'logs'];


// Highlight strength for coded text: background opacity (one code / several codes) and the coloured underline
// stripes (opacity, thickness in px). 'soft' and 'underline' are for long reading sessions.
const MARKER_STYLES = {
  standard:  { bg: 0.24, bgMulti: 0.34, line: 1, lineW: 3 },
  soft:      { bg: 0.10, bgMulti: 0.16, line: 0.45, lineW: 2 },
  underline: { bg: 0, bgMulti: 0, line: 0.75, lineW: 2 }
};
function markerStyle() {
  return MARKER_STYLES[state.markerStyle] || MARKER_STYLES.standard;
}

// Labels come from i18n.js: statusLabel(id) ('status.<id>') and 'status.<id>.phase'
const THEME_STATUS = {
  candidate: { cls: 'bg-amber-100 text-amber-800 border-amber-200' },
  reviewed:  { cls: 'bg-sky-100 text-sky-800 border-sky-200' },
  defined:   { cls: 'bg-emerald-100 text-emerald-800 border-emerald-200' },
  discarded: { cls: 'bg-slate-100 text-slate-500 border-slate-200' }
};
function statusLabel(id, lang = LANG) {
  return THEME_STATUS[id] ? tr(`status.${id}`, {}, lang) : String(id || '');
}

// ========================================================
// HELPERS
// ========================================================
function uid(prefix) {
  return `${prefix}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
}
function escapeHtml(v) {
  return String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
// Sets innerHTML only when the markup differs from what this element last got through here, so long lists (a survey
// with thousands of respondents) are not rebuilt on every coding action. Returns true when the DOM was replaced.
// Every write to such an element must go through here.
function setHtml(el, html) {
  if (el._taHtml === html) return false;
  el.innerHTML = html;
  el._taHtml = html;
  return true;
}
const LABEL_ORDER = new Intl.Collator(undefined, { numeric: true });
function clip(str, n = 80) {
  const s = String(str || '').replace(/\s+/g, ' ').trim();
  return s.length > n ? s.slice(0, n - 1) + '…' : s;
}
function hexAlpha(hex, alpha) {
  const a = Math.round(alpha * 255).toString(16).padStart(2, '0');
  return hex + a;
}
function fmtTime(ts, lang = LANG) {
  return new Date(ts).toLocaleString(localeOf(lang), { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
}
// action: { label, run } adds a button (e.g. Undo after a deletion that does not ask first); such a toast stays longer
function showToast(msg, kind = 'info', { action = null } = {}) {
  const host = document.getElementById('toastHost');
  if (!host) return;
  const el = document.createElement('div');
  const cls = kind === 'error' ? 'bg-rose-600' : kind === 'success' ? 'bg-emerald-600' : 'bg-slate-800';
  el.className = `${cls} text-white text-xs font-medium px-3 py-2 rounded-md shadow-lg max-w-sm flex items-center gap-3`;
  const text = document.createElement('span');
  text.textContent = msg;
  el.appendChild(text);
  if (action) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'toast-action shrink-0 font-bold underline cursor-pointer';
    b.textContent = action.label;
    b.onclick = () => { el.remove(); action.run(); };
    el.appendChild(b);
  }
  host.appendChild(el);
  const ms = action ? 8000 : 2600;
  setTimeout(() => { el.style.opacity = '0'; el.style.transition = 'opacity .3s'; }, ms);
  setTimeout(() => el.remove(), ms + 400);
}

// Views only draw: an element that does something carries data-action="name", and one listener per view root (set up
// once, in the view's setup…Events) calls actions[name](el, id, event); id = idOf(el), e.g. the theme card it is in.
// Buttons act on click, fields (select / input) on change. Text fields keep bindPendingCommit; drag and drop stays bound.
/** @param {Element|null} root @param {Record<string, (el: any, id: any, e: Event) => any>} actions @param {(el: any) => any} [idOf] */
function delegateActions(root, actions, idOf = (el) => null) {
  if (!root) return;
  for (const type of ['click', 'change']) {
    root.addEventListener(type, (e) => {
      const el = e.target.closest('[data-action]');
      if (!el || !root.contains(el) || el.disabled) return;
      const fn = actions[el.dataset.action];
      if (!fn || (type === 'change') !== /^(SELECT|INPUT|TEXTAREA)$/.test(el.tagName)) return;
      Promise.resolve(fn(el, idOf(el), e)).catch(err => { console.error(err); showToast(String(err?.message || err), 'error'); });
    });
  }
}

// After a deletion that Undo can reverse: it does not ask first, it says what went and offers Undo
function undoToast(msg) {
  showToast(msg, 'info', { action: { label: tr('common.undo'), run: undoNow } });
}

// The app's own dialogs, in place of the browser's alert() / confirm() (which block the page, cannot be translated
// or styled, and some browsers let the user switch them off). One shared .ta-modal (#askModal): focus moves in and back,
// Esc or Cancel = no. A question asked while another is open waits for it.
let askQueue = Promise.resolve();
function openAsk({ title, message, ok, cancel, danger }) {
  const run = () => new Promise((resolve) => {
    const m = document.getElementById('askModal');
    if (!m) { resolve(cancel ? false : true); return; }
    document.getElementById('askTitle').textContent = title;
    document.getElementById('askMessage').textContent = message;
    const okBtn = document.getElementById('askOk'), cancelBtn = document.getElementById('askCancel');
    okBtn.textContent = ok;
    okBtn.className = `px-3 py-1.5 text-xs font-bold rounded-md text-white cursor-pointer ${danger ? 'bg-rose-600 hover:bg-rose-700' : 'bg-indigo-600 hover:bg-indigo-700'}`;
    cancelBtn.classList.toggle('hidden', !cancel);
    let answer = false;
    const obs = new MutationObserver(() => { if (m.classList.contains('hidden')) { obs.disconnect(); resolve(answer); } });
    okBtn.onclick = () => { answer = true; m.classList.add('hidden'); };
    cancelBtn.onclick = () => m.classList.add('hidden');
    m.classList.remove('hidden');
    obs.observe(m, { attributes: true, attributeFilter: ['class'] });
    setTimeout(() => (cancel && danger ? cancelBtn : okBtn).focus(), 0);
  });
  const p = askQueue.then(run);
  askQueue = p.catch(() => {});
  return p;
}
// Resolves true (OK) or false (Cancel, Esc). danger: the OK button is red and Cancel has the focus.
function askConfirm(message, { title = tr('ask.title'), ok = tr('common.ok'), danger = false } = {}) {
  return openAsk({ title, message, ok, cancel: true, danger });
}
// A message with one button; resolves when it is closed.
function showNotice(message, { kind = 'info', title = kind === 'error' ? tr('notice.errorTitle') : tr('notice.title') } = {}) {
  return openAsk({ title, message, ok: tr('common.ok'), cancel: false, danger: false }).then(() => {});
}
function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function safeFileStem() {
  return (state.meta.name || 'thematic-analysis').replace(/[^\p{L}\p{N}_-]+/gu, '_').slice(0, 40) || 'thematic-analysis';
}

// Lookups. Positions by id are cached per array and checked on every hit (the item at that position must still
// carry the id), so the cache can never return a stale item; a miss rebuilds it once. Keeps large projects fast.
const ID_POS = new WeakMap(); // array → Map(id → index)
function byId(coll, id) {
  const arr = state[coll];
  let pos = ID_POS.get(arr);
  let i = pos?.get(id);
  if (i !== undefined && arr[i]?.id === id) return arr[i];
  pos = new Map();
  arr.forEach((x, k) => pos.set(x.id, k));
  ID_POS.set(arr, pos);
  i = pos.get(id);
  return i === undefined ? undefined : arr[i];
}
const codeById = id => byId('codes', id);
const themeById = id => byId('themes', id);
const docById = id => byId('docs', id);
const participantById = id => byId('participants', id);

function sortedCodes() {
  return [...state.codes].sort((a, b) => (a.order ?? a.createdAt) - (b.order ?? b.createdAt));
}
function sortedThemes(parentId = null) {
  return state.themes.filter(t => (t.parentId || null) === parentId).sort((a, b) => (a.order ?? a.createdAt) - (b.order ?? b.createdAt));
}
function nextCodeColor() {
  return CODE_COLORS[state.codes.length % CODE_COLORS.length];
}

// Participant ranges per document, sorted by start, with the running maximum of their ends (so a lookup is a binary
// search even if ranges overlap). Built once per task: dropped at the next microtask, and rebuilt at once if
// state.ptags was replaced or changed length.
let ptagIndex = null;
function ptagsIndex() {
  if (ptagIndex && ptagIndex.arr === state.ptags && ptagIndex.len === state.ptags.length) return ptagIndex.byDoc;
  const byDoc = new Map();
  for (const t of state.ptags) { if (!byDoc.has(t.docId)) byDoc.set(t.docId, []); byDoc.get(t.docId).push(t); }
  for (const [docId, list] of byDoc) {
    list.sort((a, b) => a.s - b.s);
    const maxE = []; let m = -Infinity;
    for (const t of list) { m = Math.max(m, t.e); maxE.push(m); }
    byDoc.set(docId, { list, maxE });
  }
  ptagIndex = { arr: state.ptags, len: state.ptags.length, byDoc };
  queueMicrotask(() => { ptagIndex = null; });
  return byDoc;
}
// Index of the last item in a list sorted by `s` whose s < e (−1 if none)
function lastStartingBefore(list, e) {
  let lo = 0, hi = list.length - 1, ans = -1;
  while (lo <= hi) { const mid = (lo + hi) >> 1; if (list[mid].s < e) { ans = mid; lo = mid + 1; } else hi = mid - 1; }
  return ans;
}

// Participants of a coded segment: participant ranges overlapping it, else the document default.
function participantsForRange(docId, s, e) {
  const ids = [];
  const idx = ptagsIndex().get(docId);
  if (idx) {
    const found = [];
    for (let k = lastStartingBefore(idx.list, e); k >= 0 && idx.maxE[k] > s; k--) if (idx.list[k].e > s) found.push(idx.list[k]);
    for (let k = found.length - 1; k >= 0; k--) if (!ids.includes(found[k].participantId)) ids.push(found[k].participantId); // document order
  }
  if (!ids.length) {
    const d = docById(docId);
    if (d && d.defaultParticipantId) ids.push(d.defaultParticipantId);
  }
  return ids.filter(id => participantById(id));
}
// Interviewers / moderators are tagged like speakers but are not counted as participants
const INTERVIEWER_LABEL = /^(I|Q|Int\.?|Interviewer|Moderator|Facilitator|Researcher|インタビュアー|聞き手|質問者|司会|司会者|調査者|研究者)$/i;
function isInterviewer(pid) {
  return participantById(pid)?.role === 'interviewer';
}
function countedParticipants() {
  return state.participants.filter(p => p.role !== 'interviewer');
}
function participantLabels(ids) {
  return ids.map(id => participantById(id)?.label).filter(Boolean).join(', ');
}

// Segments coded with a code; with themes: every code in a theme and its subthemes
function segmentsForCode(codeId) {
  return state.segments.filter(s => s.codeIds.includes(codeId));
}
// Theme membership: the pure functions in logic.js, on the project in memory
function themeAndDescendantIds(themeId) { return themeAndDescendantIdsOf(state, themeId); }
function codesForTheme(themeId, includeSub = true) { return codesForThemeOf(state, themeId, includeSub); }
function themeOwnSegmentIds(themeId) { return themeOwnSegmentIdsOf(state, themeId); }
function segmentsForTheme(themeId, includeSub = true) { return segmentsForThemeOf(state, themeId, includeSub); }
function setAsideSegmentsForTheme(themeId) { return setAsideSegmentsForThemeOf(state, themeId); }
function coverage(segments) {
  const parts = new Set(), docs = new Set();
  for (const s of segments) {
    docs.add(s.docId);
    for (const p of participantsForRange(s.docId, s.s, s.e)) if (!isInterviewer(p)) parts.add(p);
  }
  return { participants: parts, docs };
}

// Extract filter (by participant attribute or by participant): which participants are shown, or null for all
function extractFilterParticipants() {
  const f = state.extractFilter;
  if (!f) return null;
  if (f.type === 'par') return new Set([f.id]);
  return new Set(state.participants.filter(p => String((p.attributes || {})[f.key] ?? '').trim() === f.value).map(p => p.id));
}
function matchesExtractFilter(docId, s, e, allowed = extractFilterParticipants()) {
  if (!allowed) return true;
  return participantsForRange(docId, s, e).some(id => allowed.has(id));
}
function filterSegments(segments) {
  const allowed = extractFilterParticipants();
  return allowed ? segments.filter(x => matchesExtractFilter(x.docId, x.s, x.e, allowed)) : segments;
}
function extractFilterLabel(f = state.extractFilter) {
  if (!f) return '';
  if (f.type === 'par') return participantById(f.id)?.label || '';
  return `${f.key}: ${f.value}`;
}

// ========================================================
// AUDIT LOG
// ========================================================
// Text is stored as message keys (ak/ap = action key/params, dk/dp = detail key/params) so the audit trail
// is shown and exported in whatever language is chosen later; `action` / `detail` keep an English copy.
// ft: 'status' marks from/to as theme status ids. User-written text goes in detail/from/to/reason as is.
// Optional: reason (why, from the decision prompt), ctx (what was on screen), snapshot (code/theme structure
// at that moment, see takeSnapshot in journal.js), linkedLogId (a journal note written about another entry)
// ---- The one save path (ARCHITECTURE.md §6) ----
// logEntry(args) builds an entry of the record (nothing is written). saveChange(ops, entries) writes the ops and the
// entries in ONE transaction and only then brings `state` up to date (applyOps, logic.js): a write the browser refuses
// changes nothing — not the database, not memory, not the record. Build the changed records as copies ({ ...t, name }),
// never change `state` first (exceptions: text fields while typing, and drags; ARCHITECTURE.md §6).
/** @param {EntryInput} entry */
function logEntry({ category, ak, ap = {}, dk = null, dp = {}, action = '', detail = '', from = '', to = '', ft = null, reason = '', ctx = null, snapshot = null, linkedLogId = null }) {
  const entry = { id: uid('log'), ts: Date.now(), category, action: ak ? tr(ak, ap, 'en') : action, detail: dk ? tr(dk, dp, 'en') : detail, from, to, by: state.researcherId || '' };
  if (ak) { entry.ak = ak; entry.ap = ap; }
  if (dk) { entry.dk = dk; entry.dp = dp; }
  if (ft) entry.ft = ft;
  if (reason) entry.reason = reason;
  if (ctx && Object.keys(ctx).length) entry.ctx = ctx;
  if (snapshot) entry.snapshot = snapshot;
  if (linkedLogId) entry.linkedLogId = linkedLogId;
  return entry;
}
/** @param {Op[]} ops @param {EntryInput|EntryInput[]} [entries] @returns {Promise<any[]>} the entries as stored */
async function saveChange(ops, entries = []) {
  const built = [entries].flat().filter(Boolean).map(e => (e.id && e.ts ? e : logEntry(e)));
  const all = [...ops, ...built.map(put => ({ store: 'logs', put }))];
  if (!all.length) return built;
  const p = dbCommit(all).then(() => { applyOps(state, all); if (built.length) updateAuditBadge(); });
  savesInFlight.add(p);
  try { await p; } finally { savesInFlight.delete(p); }
  return built;
}
// Saves started but not finished. Restore and Reset wait for them before replacing `state`, so a save of the old
// project never lands in the new one.
const savesInFlight = new Set();
function settleSaves() { return Promise.allSettled([...savesInFlight]); }
// Is this record (the very object) still in the project? A text field's commit checks it: the record may have been
// deleted, or the whole project replaced, since the field was drawn; saving then would bring it back.
function isLive(store, item) {
  return !!item && Array.isArray(state[store]) && state[store].includes(item);
}
// An entry on its own (a journal note, a note on an entry, an export): saveChange with no records
/** @param {EntryInput} args */
async function recordLog(args) {
  return (await saveChange([], [args]))[0];
}
// ========================================================
// TEXT FIELDS: SAVE AND LOG WITHOUT EVER SKIPPING THE COMMIT
// ========================================================
// A bare `change` handler misses text typed right before the tab is closed, a re-render or an undo, so a text
// could be saved without its audit entry, or not saved at all. Every text field that writes an audit entry (or
// that the user would expect to be kept) uses bindPendingCommit(el, commitFn): the commit runs once after typing,
// on whichever comes first: change, blur, flushAllPendingSaves() (tab switch, re-render of that view, undo,
// backup, export) or the page being hidden. commitFn must update `state` before its first await.
// saveSoon(key, fn) is a short debounce for writing while typing (long texts); it is flushed the same way.
const pendingCommits = new Set();
// Runs every pending commit now; the promise settles when they are stored (await it before reading the project for a
// backup or an export: the log entries arrive only once stored)
function flushAllPendingSaves() {
  const runs = [];
  for (const fn of [...pendingCommits]) {
    try { runs.push(fn()); } catch (e) { console.error('pending save', e); }
  }
  return Promise.allSettled(runs);
}
// Drops what was typed but not committed, without saving it (Restore and Reset replace the whole project)
function discardPendingSaves() {
  for (const { timer } of soonTimers.values()) clearTimeout(timer);
  soonTimers.clear();
  pendingCommits.clear();
}
function bindPendingCommit(el, commitFn) {
  let dirty = false;
  const run = () => {
    if (!dirty) return;
    dirty = false;
    pendingCommits.delete(run);
    return Promise.resolve(commitFn()).catch(e => console.error('commit', e));
  };
  el.addEventListener('input', () => { dirty = true; pendingCommits.add(run); });
  el.addEventListener('change', run);
  el.addEventListener('blur', run);
  return run;
}
const soonTimers = new Map(); // key → { timer, run }
function saveSoon(key, fn, delay = 600) {
  const prev = soonTimers.get(key);
  if (prev) { clearTimeout(prev.timer); pendingCommits.delete(prev.run); }
  const run = () => {
    const cur = soonTimers.get(key);
    if (cur?.run !== run) return;
    clearTimeout(cur.timer); soonTimers.delete(key); pendingCommits.delete(run);
    return Promise.resolve(fn()).catch(e => console.error('save', e));
  };
  soonTimers.set(key, { run, timer: setTimeout(run, delay) });
  pendingCommits.add(run);
}
window.addEventListener('pagehide', flushAllPendingSaves);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flushAllPendingSaves(); });

function updateAuditBadge() {
  const b = document.getElementById('auditCountBadge');
  if (b) b.textContent = String(state.logs.length);
}

// ========================================================
// UNDO (per-item differences, so later work is never rolled back)
// ========================================================
// pushUndo(label, collections) right before a destructive change, commitUndo() once the change is in `state`.
// Only the items the change touched are kept (before / after); undo puts back exactly those, merging with
// anything edited since (later edits win, arrays such as codeIds are merged), then repairs references.
// label: [messageKey, params] so the undo button follows the current language. 'meta' may be listed as a
// collection: its fields are compared one by one (e.g. mapLinks when a theme is deleted).
function undoSnapshot(coll) {
  const m = new Map();
  if (coll === 'meta') {
    for (const [k, v] of Object.entries(state.meta)) m.set(k, JSON.stringify(v));
    return m;
  }
  for (const it of state[coll]) m.set(it.id, JSON.stringify(it));
  return m;
}
function pushUndo(label, collections) {
  commitUndo(); // an earlier change left open (should not happen): close it with what is in state now
  const before = {};
  for (const c of collections) before[c] = undoSnapshot(c);
  state.undoStack.push({ label, before, diff: null });
  if (state.undoStack.length > 20) state.undoStack.shift();
  updateUndoButton();
}
// keep: ids of records the step added that Undo leaves in place (an entry saying what was removed)
function commitUndo({ keep = [] } = {}) {
  const top = state.undoStack[state.undoStack.length - 1];
  if (!top || top.diff) return;
  const leave = new Set(keep);
  const diff = {};
  for (const [coll, before] of Object.entries(top.before)) {
    const after = undoSnapshot(coll);
    const d = new Map();
    for (const [id, b] of before) if (after.get(id) !== b) d.set(id, { b, a: after.get(id) });
    for (const [id, a] of after) if (!before.has(id) && !leave.has(id)) d.set(id, { b: undefined, a });
    if (d.size) diff[coll] = d;
  }
  // a step that changed nothing (its change was refused or could not be stored) is no step
  if (!Object.keys(diff).length) { state.undoStack.pop(); updateUndoButton(); return; }
  top.diff = diff;
  delete top.before;
}
// Undo from a button or a key: a failure (the browser refused the write) is shown, not left unhandled
function undoNow() {
  return performUndo().catch(e => { console.error('undo', e); showToast(String(e?.message || e), 'error'); });
}
async function performUndo() {
  await flushAllPendingSaves(); // text typed just before Ctrl+Z is a later edit: keep it
  commitUndo();
  const last = state.undoStack.pop();
  updateUndoButton();
  if (!last) return;
  // Worked out on a copy: the step's own ops, then whatever no longer points at something that exists
  const ops = undoOps(state, last.diff);
  const after = applyOps(structuredClone({ ...Object.fromEntries(COLLECTIONS.map(c => [c, state[c]])), meta: state.meta }), structuredClone(ops));
  const repair = referenceRepairOps(after);
  try {
    await saveChange([...ops, ...repair], { category: 'system', ak: 'log.undid', ap: { lk: last.label[0], lp: last.label[1] || {} } });
  } catch (e) {
    state.undoStack.push(last); updateUndoButton();
    throw e;
  }
  state.docs.sort((a, b) => a.createdAt - b.createdAt);
  state.logs.sort((a, b) => a.ts - b.ts);
  if (state.activeDocId && !docById(state.activeDocId)) state.activeDocId = state.docs[0]?.id || null;
  state.activeSegId = null;
  renderAll();
  showToast(tr('toast.undone', { label: tr(last.label[0], last.label[1] || {}) }), 'success');
}

// Removes references to items that no longer exist (after an undo or a restore). Returns what changed.
// Memory only, before a whole-project write (restore, a correction, the start-up repair): drops what points at
// something gone. Returns the ops it applied.
function repairReferences() {
  const ops = referenceRepairOps(state);
  applyOps(state, ops);
  return ops;
}
function updateUndoButton() {
  const btn = document.getElementById('undoBtn');
  if (!btn) return;
  btn.disabled = state.undoStack.length === 0;
  const last = state.undoStack[state.undoStack.length - 1];
  btn.title = last ? tr('undo.title', { label: tr(last.label[0], last.label[1] || {}) }) : tr('undo.none');
}

// ========================================================
// LOAD
// ========================================================
async function loadAll() {
  for (const c of COLLECTIONS) state[c] = await dbGetAll(c);
  const meta = (await dbGetAll('meta')).find(m => m.id === 'project');
  if (meta) state.meta = { ...state.meta, ...meta };
  state.logs.sort((a, b) => a.ts - b.ts);
  state.docs.sort((a, b) => a.createdAt - b.createdAt);
  for (const c of state.codes) if (!Array.isArray(c.themeIds)) c.themeIds = [];
  for (const s of state.segments) if (!Array.isArray(s.codeIds)) s.codeIds = [];
}


async function saveMeta() {
  await dbPut('meta', state.meta);
}
