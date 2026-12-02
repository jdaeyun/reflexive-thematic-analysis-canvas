// Reflexive Thematic Analysis Canvas — pure logic
// MIT License · https://github.com/jdaeyun/reflexive-thematic-analysis-canvas
// Everything that can be decided without the page: no DOM, no `state`, no IndexedDB, no tr(). Functions take the
// project (any object with docs, segments, ptags, codes, themes, participants, logs, meta — `state` is one) or plain
// values, and return values. Unit- and scenario-tested in Node (tests/unit.test.cjs, tests/scenario.test.cjs), which
// load this file as it is. Loaded after i18n.js and before core.js. ARCHITECTURE.md §9, stage 2.

// ---- Constants shared by the app and the checks ----
const THEME_STATUS_IDS = ['candidate', 'reviewed', 'defined', 'discarded'];

const CODE_COLORS = ['#f59e0b', '#10b981', '#3b82f6', '#ec4899', '#8b5cf6', '#ef4444', '#14b8a6', '#f97316', '#6366f1', '#84cc16', '#06b6d4', '#d946ef'];

const PARTICIPANT_COLORS = ['#0f766e', '#7c3aed', '#b45309', '#be123c', '#1d4ed8', '#4d7c0f', '#a21caf', '#0369a1'];

// Checks a backup (or any project data from outside) before it goes into state: ids end up in HTML attributes and
// colours in style attributes, so both must have a safe shape. Drops what cannot be used, then repairs references.
const SAFE_ID = /^[A-Za-z0-9_.:-]{1,100}$/;

const HEX_COLOR = /^#[0-9a-f]{6}$/i;

// Normalise line breaks, drop empty lines, and build one block per remaining line.
// Speaker-turn transcripts are line based, and .docx/.doc paragraphs become lines too.
// Unicode NFC first (e.g. が, not か + combining ゛, as text from macOS sometimes arrives): the text is fixed from
// here on and every offset points into it, so this is the only moment it can be done. (.qdpx keeps its text as is:
// its coding positions refer to the original.)
function textToDoc(raw) {
  const lines = String(raw).normalize('NFC')
    .replace(/\r\n?/g, '\n')
    .replace(/[\u000b\u000c\u2028\u2029]/g, '\n')
    .replace(/\u00A0/g, ' ')
    .split('\n')
    .map(l => l.replace(/[\t ]+$/g, ''))
    .filter(l => l.trim() !== '');
  let text = '';
  const blocks = [];
  lines.forEach((line, i) => {
    if (i > 0) text += '\n';
    blocks.push({ s: text.length, e: text.length + line.length, label: '' });
    text += line;
  });
  return { text, blocks };
}

// Fingerprint of a document's text (length + two 32-bit hashes), used to reconnect a backup made without document
// texts to the texts file or the original files. Not a security measure: it only tells whether two texts are the same.
function textFingerprint(text) {
  const s = String(text || '');
  let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 2654435761);
    h2 = Math.imul(h2 ^ c, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return `${s.length}:${(h2 >>> 0).toString(16).padStart(8, '0')}${(h1 >>> 0).toString(16).padStart(8, '0')}`;
}

// Three-way merge of one item: fields changed since the undone step keep their current value;
// arrays of plain values get the step's additions removed and its removals put back.
function undoMergeItem(before, after, current) {
  const out = { ...current };
  for (const k of new Set([...Object.keys(before), ...Object.keys(after), ...Object.keys(current)])) {
    const b = before[k], a = after[k], c = current[k];
    const sb = JSON.stringify(b), sa = JSON.stringify(a), sc = JSON.stringify(c);
    if (sb === sa) continue;           // the step did not touch this field
    if (sc === sa) {                   // untouched since: put back
      if (b === undefined) delete out[k]; else out[k] = JSON.parse(sb);
    } else if (Array.isArray(b) && Array.isArray(a) && Array.isArray(c) && [...b, ...a, ...c].every(x => x === null || typeof x !== 'object')) {
      const added = a.filter(x => !b.includes(x)), removed = b.filter(x => !a.includes(x));
      const merged = c.filter(x => !added.includes(x));
      for (const x of removed) if (!merged.includes(x)) merged.push(x);
      out[k] = merged;
    }                                  // otherwise a later edit wins
  }
  return out;
}

function defaultMeta() {
  return { id: 'project', name: '', question: '', approach: 'reflexive', createdAt: Date.now() };
}

// The format of a project file (backup). Raise it when the shape of stored records changes, and add the step from the
// format before to FORMAT_STEPS: a backup from any earlier version then opens (tests/fixtures holds one of each format).
// Backups say `format`; those made before it existed (v0.10.x and earlier) say `schema: 1`, which is format 1.
const PROJECT_FORMAT = 1;
const FORMAT_STEPS = {
  // 1: (data) => data,   // from format 1 to 2, when there is a format 2
};
const PROJECT_APPS = ['reflexive-thematic-analysis-canvas', 'thematic-analysis-canvas']; // the second: v0.1 beta, before the rename
// → { data, from } brought up to PROJECT_FORMAT, or { error: 'notBackup' | 'newer', format }. Pure: data is not changed.
function upgradeProjectData(input) {
  if (!input || typeof input !== 'object' || !PROJECT_APPS.includes(input.app)) return { error: 'notBackup' };
  const from = Number.isInteger(input.format) ? input.format : Number.isInteger(input.schema) ? input.schema : 1;
  if (from > PROJECT_FORMAT) return { error: 'newer', format: from };
  if (from < 1) return { error: 'notBackup' }; // there has never been a format below 1
  let data = JSON.parse(JSON.stringify(input));
  for (let f = from; f < PROJECT_FORMAT; f++) data = FORMAT_STEPS[f](data);
  data.format = PROJECT_FORMAT;
  return { data, from };
}

function sanitizeProjectData(data) {
  const str = v => (typeof v === 'string' ? v : v == null ? '' : String(v));
  const int = v => (Number.isFinite(Number(v)) ? Math.max(0, Math.floor(Number(v))) : NaN);
  const num = (v, d) => (Number.isFinite(Number(v)) ? Number(v) : d);
  const ids = v => (Array.isArray(v) ? [...new Set(v.filter(x => typeof x === 'string' && SAFE_ID.test(x)))] : []);
  const optId = v => (typeof v === 'string' && SAFE_ID.test(v) ? v : null);
  const plain = v => (v && typeof v === 'object' && !Array.isArray(v));
  const list = (c) => (Array.isArray(data?.[c]) ? data[c] : []).filter(x => plain(x) && typeof x.id === 'string' && SAFE_ID.test(x.id));
  const out = {};
  out.docs = list('docs').filter(d => typeof d.text === 'string').map(d => {
    const n = d.text.length;
    const blocks = (Array.isArray(d.blocks) ? d.blocks : []).filter(plain).map(b => ({ ...b, s: int(b.s), e: int(b.e), label: str(b.label) }))
      .filter(b => b.s <= b.e && b.e <= n);
    return { ...d, name: str(d.name), kind: str(d.kind), blocks: blocks.length ? blocks : [{ s: 0, e: n, label: '' }], defaultParticipantId: optId(d.defaultParticipantId), note: str(d.note), createdAt: num(d.createdAt, 0) };
  });
  const docLen = new Map(out.docs.map(d => [d.id, d.text.length]));
  const inDoc = x => docLen.has(x.docId) && Number.isFinite(x.s) && Number.isFinite(x.e) && x.s < x.e && x.e <= docLen.get(x.docId);
  out.segments = list('segments').map(x => ({ ...x, s: int(x.s), e: int(x.e), text: str(x.text), codeIds: ids(x.codeIds), memo: str(x.memo), key: !!x.key, createdAt: num(x.createdAt, 0) })).filter(inDoc);
  out.ptags = list('ptags').map(x => ({ ...x, s: int(x.s), e: int(x.e), participantId: optId(x.participantId) })).filter(x => inDoc(x) && x.participantId);
  out.codes = list('codes').map((c, i) => ({ ...c, name: str(c.name).trim() || '—', description: str(c.description), color: HEX_COLOR.test(c.color || '') ? c.color : CODE_COLORS[i % CODE_COLORS.length], themeIds: ids(c.themeIds), createdAt: num(c.createdAt, i) }));
  out.themes = list('themes').map((t, i) => ({ ...t, name: str(t.name), parentId: optId(t.parentId), status: THEME_STATUS_IDS.includes(t.status) ? t.status : 'candidate', excludedSegIds: ids(t.excludedSegIds), definition: str(t.definition), reviewNote: str(t.reviewNote), narrative: str(t.narrative), createdAt: num(t.createdAt, i) }));
  out.participants = list('participants').map((p, i) => {
    const attributes = {};
    if (plain(p.attributes)) for (const [k, v] of Object.entries(p.attributes)) attributes[str(k)] = str(v);
    return { ...p, label: str(p.label).trim() || '—', role: p.role === 'interviewer' ? 'interviewer' : 'participant', attributes, color: HEX_COLOR.test(p.color || '') ? p.color : PARTICIPANT_COLORS[i % PARTICIPANT_COLORS.length], createdAt: num(p.createdAt, i) };
  });
  out.logs = list('logs').map(l => ({ ...l, ts: num(l.ts, 0), category: str(l.category), action: str(l.action), detail: str(l.detail), from: str(l.from), to: str(l.to), by: str(l.by), linkedLogId: optId(l.linkedLogId) || undefined }));
  // Project setup: built from the defaults, never merged with the project that was open before
  const meta = defaultMeta();
  if (plain(data?.meta)) {
    for (const [k, v] of Object.entries(data.meta)) {
      if (k === 'id' || k === 'mapLinks') continue;
      if (v === null || ['string', 'number', 'boolean'].includes(typeof v)) meta[k] = v;
    }
    if (Array.isArray(data.meta.mapLinks)) {
      meta.mapLinks = data.meta.mapLinks.filter(l => plain(l) && SAFE_ID.test(str(l.id)) && optId(l.from) && optId(l.to)).map(l => ({ id: l.id, from: l.from, to: l.to, label: str(l.label) }));
    }
  }
  meta.approach = 'reflexive';
  return { collections: out, meta };
}

// ---- Diff (Myers, O((N+M)·D)) over two arrays; returns runs of '=', '-', '+' with lengths in elements ----
function myersDiff(a, b, maxD = 4000) {
  const n = a.length, m = b.length, max = n + m;
  const v = new Map([[1, 0]]);
  const trace = [];
  for (let d = 0; d <= Math.min(max, maxD); d++) {
    trace.push(new Map(v));
    for (let k = -d; k <= d; k += 2) {
      let x = (k === -d || (k !== d && (v.get(k - 1) ?? -1) < (v.get(k + 1) ?? -1))) ? (v.get(k + 1) ?? 0) : (v.get(k - 1) ?? 0) + 1;
      let y = x - k;
      while (x < n && y < m && a[x] === b[y]) { x++; y++; }
      v.set(k, x);
      if (x >= n && y >= m) return backtrack(trace, n, m);
    }
  }
  return null; // too different: the caller treats the whole range as replaced
}

function backtrack(trace, n, m) {
  const runs = [];
  const push = (t) => { const last = runs[0]; if (last && last.t === t) last.n++; else runs.unshift({ t, n: 1 }); };
  let x = n, y = m;
  for (let d = trace.length - 1; d >= 0 && (x > 0 || y > 0); d--) {
    const v = trace[d], k = x - y;
    const prevK = (k === -d || (k !== d && (v.get(k - 1) ?? -1) < (v.get(k + 1) ?? -1))) ? k + 1 : k - 1;
    const prevX = v.get(prevK) ?? 0, prevY = prevX - prevK;
    while (x > prevX && y > prevY) { push('='); x--; y--; }
    if (d > 0) { if (x === prevX) push('+'); else push('-'); }
    x = prevX; y = prevY;
  }
  while (x > 0 && y > 0) { push('='); x--; y--; }
  return runs;
}

// Character-level edit script between two texts: [{ eq: true, o, n } | { eq: false, o, n }] (o, n = lengths in old / new)
function textEditScript(oldText, newText) {
  const ops = /** @type {any} */ ([]); // an array that may carry .tooDifferent
  const add = (eq, o, n) => {
    if (!o && !n) return;
    const last = ops[ops.length - 1];
    if (last && last.eq === eq) { last.o += o; last.n += n; } else ops.push({ eq, o, n });
  };
  const charDiff = (a, b) => {
    // common prefix / suffix first, then Myers on what is left (small for corrections)
    let p = 0;
    while (p < a.length && p < b.length && a[p] === b[p]) p++;
    let s = 0;
    while (s < a.length - p && s < b.length - p && a[a.length - 1 - s] === b[b.length - 1 - s]) s++;
    add(true, p, p);
    const am = a.slice(p, a.length - s), bm = b.slice(p, b.length - s);
    // Myers on code points (a surrogate pair is never split), lengths converted back to UTF-16
    const A = [...am], B = [...bm];
    const runs = (A.length && B.length) ? myersDiff(A, B, 1500) : null;
    if (runs) {
      let i = 0, j = 0;
      for (const r of runs) {
        if (r.t === '=') { const t = A.slice(i, i + r.n).join(''); add(true, t.length, t.length); i += r.n; j += r.n; }
        else if (r.t === '-') { add(false, A.slice(i, i + r.n).join('').length, 0); i += r.n; }
        else { add(false, 0, B.slice(j, j + r.n).join('').length); j += r.n; }
      }
    } else {
      // Too different to align character by character: fine for a short replaced phrase, but a long one would pull
      // every extract inside it onto the whole replacement, so the caller refuses it
      if (A.length && B.length && (A.length > 400 || B.length > 400)) ops.tooDifferent = true;
      add(false, am.length, bm.length);
    }
    add(true, s, s);
  };
  // Lines first: unchanged lines are matched cheaply, characters are compared only inside changed stretches
  const split = t => t.split(/(?<=\n)/);
  const A = split(oldText), B = split(newText);
  const runs = myersDiff(A, B, 1500);
  if (!runs) { ops.tooDifferent = true; return ops; }
  let i = 0, j = 0, pendO = '', pendN = '';
  const flush = () => { if (pendO || pendN) charDiff(pendO, pendN); pendO = ''; pendN = ''; };
  for (const r of runs) {
    if (r.t === '=') {
      flush();
      const t = A.slice(i, i + r.n).join('');
      add(true, t.length, t.length);
      i += r.n; j += r.n;
    } else if (r.t === '-') { pendO += A.slice(i, i + r.n).join(''); i += r.n; }
    else { pendN += B.slice(j, j + r.n).join(''); j += r.n; }
  }
  flush();
  return mergeNearbyChanges(ops, oldText);
}

// A character diff matches stray letters inside a replaced name ("Mr Tanaka" → "[Senior nurse]" shares a, n …).
// Two changes separated only by a short or within-word stretch are one change, as a person would read it.
function mergeNearbyChanges(ops, oldText) {
  const out = /** @type {any} */ ([]);
  let o = 0;
  for (let i = 0; i < ops.length; i++) {
    const op = { ...ops[i] };
    const prev = out[out.length - 1], next = ops[i + 1];
    if (op.eq && prev && !prev.eq && next && !next.eq) {
      const between = oldText.slice(o, o + op.o);
      if (op.o <= 4 || !/[\s\p{P}]/u.test(between)) { prev.o += op.o; prev.n += op.n; o += op.o; continue; }
    }
    if (!op.eq && prev && !prev.eq) { prev.o += op.o; prev.n += op.n; }
    else out.push(op);
    o += op.o;
  }
  if (ops.tooDifferent) out.tooDifferent = true;
  return out;
}

// Maps old offsets to new ones. start(): a start inside a replaced stretch goes to the start of its replacement and
// skips a pure insertion at that point; end(): an end inside a replaced stretch goes to the end of its replacement
// and stops before a pure insertion. A range that was only deleted collapses (start >= end).
function offsetMapper(ops) {
  return {
    start(p) {
      let o = 0, n = 0;
      for (const op of ops) {
        if (op.eq) { if (p < o + op.o) return n + (p - o); }
        else if (op.o > 0 && p < o + op.o) return n;
        o += op.o; n += op.n;
      }
      return n;
    },
    end(p) {
      let o = 0, n = 0;
      for (const op of ops) {
        if (op.eq) { if (p <= o + op.o) return n + (p - o); }
        else if (op.o > 0 && p <= o + op.o && p > o) return n + op.n;
        o += op.o; n += op.n;
      }
      return n;
    }
  };
}

// The replaced wordings, widened to whole words for Latin script (so "Yamada" → "Yamamoto" is one pair, not "da" → "moto")
const REVISE_WORD = /[A-Za-z0-9À-ɏ]/;
function changedFragments(oldText, newText, ops) {
  const out = [];
  let o = 0, n = 0;
  ops.forEach((op, idx) => {
    if (!op.eq) {
      let o0 = o, o1 = o + op.o, n0 = n, n1 = n + op.n;
      const prevEq = idx > 0 && ops[idx - 1].eq ? ops[idx - 1].o : 0;
      const nextEq = idx < ops.length - 1 && ops[idx + 1].eq ? ops[idx + 1].o : 0;
      let k = 0;
      while (k < prevEq && REVISE_WORD.test(oldText[o0 - k - 1] || '') && (REVISE_WORD.test(oldText[o0] || '') || REVISE_WORD.test(newText[n0] || '') || o0 === o1)) k++;
      o0 -= k; n0 -= k;
      let j = 0;
      while (j < nextEq && REVISE_WORD.test(oldText[o1 + j] || '') && (REVISE_WORD.test(oldText[o1 - 1] || '') || REVISE_WORD.test(newText[n1 - 1] || ''))) j++;
      o1 += j; n1 += j;
      // shared whitespace at either end is not part of the change
      while (o1 > o0 && n1 > n0 && /\s/.test(oldText[o1 - 1]) && oldText[o1 - 1] === newText[n1 - 1]) { o1--; n1--; }
      while (o1 > o0 && n1 > n0 && /\s/.test(oldText[o0]) && oldText[o0] === newText[n0]) { o0++; n0++; }
      out.push({ from: oldText.slice(o0, o1), to: newText.slice(n0, n1), at: o0, inserted: op.o === 0 });
    }
    o += op.o; n += op.n;
  });
  return out;
}

// ---- Themes and their extracts (a theme is not a box of codes) ----
// An extract coded with one of a theme's own codes belongs to it unless the researcher left it out of that theme
// (theme.excludedSegIds — a review decision, logged). With includeSub, a subtheme's extracts follow the subtheme's own
// decisions. Every list, count and export of a theme goes through these.
function themeAndDescendantIdsOf(project, themeId, seen = new Set()) {
  seen.add(themeId); // a cycle in parentId (only in damaged data) cannot loop forever
  const out = [themeId];
  for (const t of project.themes) if (t.parentId === themeId && !seen.has(t.id)) out.push(...themeAndDescendantIdsOf(project, t.id, seen));
  return out;
}
function codesForThemeOf(project, themeId, includeSub = true) {
  const ids = includeSub ? themeAndDescendantIdsOf(project, themeId) : [themeId];
  return [...project.codes].sort((a, b) => (a.order ?? a.createdAt) - (b.order ?? b.createdAt)).filter(c => (c.themeIds || []).some(t => ids.includes(t)));
}
function themeOwnSegmentIdsOf(project, themeId) {
  const t = project.themes.find(x => x.id === themeId);
  const out = new Set(t?.excludedSegIds || []);
  const codeIds = new Set(codesForThemeOf(project, themeId, false).map(c => c.id));
  const ids = new Set();
  for (const s of project.segments) if (!out.has(s.id) && s.codeIds.some(c => codeIds.has(c))) ids.add(s.id);
  return ids;
}
function segmentsForThemeOf(project, themeId, includeSub = true) {
  const ids = new Set();
  for (const id of includeSub ? themeAndDescendantIdsOf(project, themeId) : [themeId]) for (const x of themeOwnSegmentIdsOf(project, id)) ids.add(x);
  return project.segments.filter(s => ids.has(s.id));
}
// Extracts of the theme's own codes that were left out of it (shown on the card so they can be put back)
function setAsideSegmentsForThemeOf(project, themeId) {
  const out = new Set(project.themes.find(x => x.id === themeId)?.excludedSegIds || []);
  if (!out.size) return [];
  const codeIds = new Set(codesForThemeOf(project, themeId, false).map(c => c.id));
  return project.segments.filter(s => out.has(s.id) && s.codeIds.some(c => codeIds.has(c)));
}

// ---- The project's rules ----
// Returns a list of problems ([] when the project keeps every rule): { rule, id, detail }. Run by the app at start-up
// and before a backup, after every step of the scenario tests and at the end of every browser test.
// The rules: offsets lie inside the document's fixed text and an extract's text is that slice; one extract per exact
// range; speaker ranges of a document do not overlap; every id that names another record names one that exists
// (logs keep ids as history and are not checked); a subtheme's parent is a top-level theme; statuses are known.
function checkInvariants(project) {
  const problems = [];
  const add = (rule, id, detail = '') => problems.push({ rule, id, detail });
  const docs = new Map(project.docs.map(d => [d.id, d]));
  const codes = new Set(project.codes.map(c => c.id));
  const themes = new Map(project.themes.map(t => [t.id, t]));
  const parts = new Set(project.participants.map(p => p.id));
  const segIds = new Set(project.segments.map(s => s.id));
  for (const d of project.docs) {
    if (typeof d.text !== 'string') { add('doc-text', d.id); continue; }
    for (const b of d.blocks || []) if (!(b.s >= 0 && b.s <= b.e && b.e <= d.text.length)) add('block-range', d.id, `${b.s}-${b.e}`);
    if (d.defaultParticipantId && !parts.has(d.defaultParticipantId)) add('doc-participant', d.id, d.defaultParticipantId);
  }
  const ranges = new Set();
  for (const s of project.segments) {
    const d = docs.get(s.docId);
    if (!d) { add('segment-doc', s.id, s.docId); continue; }
    if (!(Number.isInteger(s.s) && Number.isInteger(s.e) && s.s >= 0 && s.s < s.e && s.e <= d.text.length)) { add('segment-range', s.id, `${s.s}-${s.e}`); continue; }
    if (s.text !== d.text.slice(s.s, s.e)) add('segment-text', s.id);
    if (!Array.isArray(s.codeIds) || !s.codeIds.length) add('segment-codes', s.id);
    else for (const c of s.codeIds) if (!codes.has(c)) add('segment-code', s.id, c);
    const key = `${s.docId}:${s.s}:${s.e}`;
    if (ranges.has(key)) add('segment-duplicate', s.id, key); else ranges.add(key);
  }
  const byDoc = new Map();
  for (const p of project.ptags) {
    const d = docs.get(p.docId);
    if (!d) { add('ptag-doc', p.id, p.docId); continue; }
    if (!(p.s >= 0 && p.s < p.e && p.e <= d.text.length)) add('ptag-range', p.id, `${p.s}-${p.e}`);
    if (!parts.has(p.participantId)) add('ptag-participant', p.id, p.participantId);
    (byDoc.get(p.docId) || byDoc.set(p.docId, []).get(p.docId)).push(p);
  }
  for (const list of byDoc.values()) {
    list.sort((a, b) => a.s - b.s);
    for (let i = 1; i < list.length; i++) if (list[i].s < list[i - 1].e) add('ptag-overlap', list[i].id, list[i - 1].id);
  }
  for (const c of project.codes) for (const t of c.themeIds || []) if (!themes.has(t)) add('code-theme', c.id, t);
  for (const t of project.themes) {
    if (!THEME_STATUS_IDS.includes(t.status)) add('theme-status', t.id, t.status);
    if (t.parentId) {
      const p = themes.get(t.parentId);
      if (!p) add('theme-parent', t.id, t.parentId);
      else if (p.parentId || p.id === t.id) add('theme-depth', t.id, t.parentId);
    }
    for (const x of t.excludedSegIds || []) if (!segIds.has(x)) add('theme-excluded', t.id, x);
  }
  for (const l of (project.meta && project.meta.mapLinks) || []) if (!themes.has(l.from) || !themes.has(l.to)) add('map-link', l.id, `${l.from}→${l.to}`);
  return problems;
}

// Speaker ranges of one document carried over a correction (map = offsetMapper of the edit script). Each range is
// mapped like an extract; where a replacement spans the boundary between two speakers, the two mapped ranges would
// overlap, which breaks "one speaker per character". The text in the overlap stays with the speaker who comes first
// in the document; the later range starts where the earlier one ends, and a range left empty is dropped.
// Returns [{ pt, s, e }] for the ranges that remain (ids of dropped ones are simply missing).
function mapSpeakerRanges(ptags, map) {
  const out = [];
  let lastEnd = 0;
  for (const pt of [...ptags].sort((a, b) => a.s - b.s || a.e - b.e)) {
    const s = Math.max(map.start(pt.s), lastEnd), e = map.end(pt.e);
    if (s >= e) continue;
    out.push({ pt, s, e });
    lastEnd = e;
  }
  return out;
}

// ---- Changes as ops (ARCHITECTURE.md §6) ----
// An op is { store, put: record } or { store, del: id }; for the project record, { store: 'meta', put: meta }.
// saveChange (core.js) writes the ops and their log entries in one transaction, then applyOps brings the project in
// memory up to date: a record already there keeps its object (its content is replaced, so code holding it sees the
// change), a new one is appended, a deleted one leaves.
const PROJECT_COLLECTIONS = ['docs', 'segments', 'ptags', 'codes', 'themes', 'participants', 'logs'];
function applyOps(project, ops) {
  for (const op of ops) {
    if (op.store === 'meta') {
      if (op.put && op.put !== project.meta) { for (const k of Object.keys(project.meta)) delete project.meta[k]; Object.assign(project.meta, op.put); }
      continue;
    }
    const list = project[op.store];
    if (!Array.isArray(list)) continue;
    if (op.del !== undefined) {
      const i = list.findIndex(x => x.id === op.del);
      if (i >= 0) list.splice(i, 1);
    } else if (op.put) {
      const cur = list.find(x => x.id === op.put.id);
      if (!cur) list.push(op.put);
      else if (cur !== op.put) { for (const k of Object.keys(cur)) delete cur[k]; Object.assign(cur, op.put); }
    }
  }
  return project;
}
const putOps = (store, items) => items.map(put => ({ store, put }));
const delOps = (store, ids) => ids.map(del => ({ store, del }));

// What points at something gone, as ops (after undo, restore, a correction, a deletion): extracts of a removed
// document or without any remaining code go; ids of removed codes, themes, extracts and participants are dropped.
// Pure: the project is not changed.
function referenceRepairOps(project) {
  const ops = [];
  const docIds = new Set(project.docs.map(d => d.id)), codeIds = new Set(project.codes.map(c => c.id));
  const themeIds = new Set(project.themes.map(t => t.id)), parIds = new Set(project.participants.map(p => p.id));
  const keptSegs = new Set();
  // Two extracts on the same range (e.g. one put back by Undo after the same text was coded again) become one: the
  // earlier keeps its id and gains the other's codes, memo and ★; themes that left the later one out now leave it out
  const byRange = new Map(), mergedInto = new Map();
  for (const s of project.segments) {
    const kept = (s.codeIds || []).filter(c => codeIds.has(c));
    if (!docIds.has(s.docId) || !kept.length) { ops.push({ store: 'segments', del: s.id }); continue; }
    const key = `${s.docId}:${s.s}:${s.e}`, first = byRange.get(key);
    if (first) {
      first.codeIds = [...new Set([...first.codeIds, ...kept])];
      first.memo = [first.memo, s.memo].filter(Boolean).filter((x, i, a) => a.indexOf(x) === i).join('\n');
      first.key = !!(first.key || s.key);
      first.changed = true;
      mergedInto.set(s.id, first.seg.id);
      ops.push({ store: 'segments', del: s.id });
      continue;
    }
    byRange.set(key, { seg: s, codeIds: kept, memo: s.memo || '', key: !!s.key, changed: kept.length !== s.codeIds.length });
    keptSegs.add(s.id);
  }
  for (const x of byRange.values()) if (x.changed) ops.push({ store: 'segments', put: { ...x.seg, codeIds: x.codeIds, memo: x.memo, key: x.key } });
  // Speaker tags: one participant per character. Where two tags overlap (e.g. one put back by Undo), the later in the
  // list keeps its range and the earlier is cut around it
  const keptTags = new Map(); // doc id → [{ tag, s, e }]
  for (const t of project.ptags) {
    if (!docIds.has(t.docId) || !parIds.has(t.participantId)) { ops.push({ store: 'ptags', del: t.id }); continue; }
    const list = keptTags.get(t.docId) || [];
    const next = [];
    for (const x of list) {
      if (x.gone || x.e <= t.s || x.s >= t.e) { next.push(x); continue; }
      if (x.s < t.s) next.push({ ...x, e: t.s, cut: true });
      if (x.e > t.e) next.push({ ...x, s: t.e, cut: true });
      if (!(x.s < t.s) && !(x.e > t.e)) next.push({ ...x, gone: true });
    }
    next.push({ tag: t, s: t.s, e: t.e });
    keptTags.set(t.docId, next);
  }
  for (const list of keptTags.values()) {
    const touched = new Set(list.filter(x => x.cut || x.gone).map(x => x.tag.id));
    for (const id of touched) ops.push({ store: 'ptags', del: id });
    for (const x of list) if (touched.has(x.tag.id) && !x.gone) ops.push({ store: 'ptags', put: { ...x.tag, id: `${x.tag.id}_${x.s}`, s: x.s, e: x.e } });
  }
  for (const c of project.codes) {
    const kept = (c.themeIds || []).filter(t => themeIds.has(t));
    if (kept.length !== (c.themeIds || []).length) ops.push({ store: 'codes', put: { ...c, themeIds: kept } });
  }
  for (const t of project.themes) {
    const next = { ...t };
    let changed = false;
    // A parent that is gone, the theme itself, or a subtheme (only one level of subthemes; this also ends a cycle):
    // the theme becomes a theme of its own
    const parent = t.parentId ? project.themes.find(x => x.id === t.parentId) : null;
    if (t.parentId && (!parent || parent.id === t.id || parent.parentId)) { next.parentId = null; changed = true; }
    if (Array.isArray(t.excludedSegIds)) {
      const ex = [...new Set(t.excludedSegIds.map(id => mergedInto.get(id) || id).filter(id => keptSegs.has(id)))];
      if (ex.length !== t.excludedSegIds.length || ex.some((id, i) => id !== t.excludedSegIds[i])) { next.excludedSegIds = ex; changed = true; }
    }
    if (changed) ops.push({ store: 'themes', put: next });
  }
  for (const d of project.docs) if (d.defaultParticipantId && !parIds.has(d.defaultParticipantId)) ops.push({ store: 'docs', put: { ...d, defaultParticipantId: null } });
  const links = (project.meta && project.meta.mapLinks) || [];
  const keptLinks = links.filter(l => themeIds.has(l.from) && themeIds.has(l.to));
  if (keptLinks.length !== links.length) ops.push({ store: 'meta', put: { ...project.meta, mapLinks: keptLinks } });
  return ops;
}

// The ops that undo one step, from its per-item diff ({ coll: Map(id → { b, a }) } with JSON strings; 'meta' by field):
// an item the step created is removed, one it deleted is put back, one it changed is merged with what happened since
// (undoMergeItem: later edits win). Pure.
function undoOps(project, diff) {
  const ops = [];
  for (const [coll, d] of Object.entries(diff || {})) {
    if (coll === 'meta') {
      const before = {}, after = {}, current = {};
      for (const [k, { b, a }] of d) {
        if (b !== undefined) before[k] = JSON.parse(b);
        if (a !== undefined) after[k] = JSON.parse(a);
        if (project.meta[k] !== undefined) current[k] = project.meta[k];
      }
      const merged = undoMergeItem(before, after, current);
      const next = { ...project.meta };
      for (const k of d.keys()) { if (merged[k] === undefined) delete next[k]; else next[k] = merged[k]; }
      ops.push({ store: 'meta', put: next });
      continue;
    }
    const list = project[coll] || [];
    for (const [id, { b, a }] of d) {
      const cur = list.find(x => x.id === id);
      if (b === undefined) { if (cur) ops.push({ store: coll, del: id }); }
      else if (a === undefined || !cur) ops.push({ store: coll, put: JSON.parse(b) });
      else ops.push({ store: coll, put: undoMergeItem(JSON.parse(b), JSON.parse(a), cur) });
    }
  }
  return ops;
}

// The project as it would be after ops, without touching it: collections the ops touch are copied (records too),
// the others are shared. For what an entry records about the state after its own change (a structure snapshot).
function projectAfter(project, ops) {
  const touched = new Set(ops.map(o => o.store));
  const out = { meta: touched.has('meta') ? { ...project.meta } : project.meta };
  for (const c of PROJECT_COLLECTIONS) out[c] = touched.has(c) ? (project[c] || []).map(x => ({ ...x })) : project[c] || [];
  return applyOps(out, ops.map(o => (o.put ? { ...o, put: { ...o.put } } : o)));
}

// Where each code sits in a structure snapshot: code id → its theme ids, sorted and joined ('' = in no theme).
// A code can be in several themes; the order of themes on the board does not matter.
function snapshotPlacement(snap) {
  const m = new Map();
  for (const t of snap.themes || []) for (const c of t.codes || []) { if (!m.has(c.id)) m.set(c.id, []); m.get(c.id).push(t.id); }
  const out = new Map([...m].map(([id, ts]) => [id, [...new Set(ts)].sort().join(',')]));
  for (const c of snap.unassigned || []) if (!out.has(c.id)) out.set(c.id, '');
  return out;
}

// The theme structure at a moment (journal notes, status changes, deletions): themes and subthemes with their codes
// and how many extracts each code has, the codes in no theme, and overall counts. No extract text.
function structureSnapshot(project) {
  const order = (a, b) => (a.order ?? a.createdAt) - (b.order ?? b.createdAt);
  const nSeg = new Map();
  for (const s of project.segments) for (const c of s.codeIds) nSeg.set(c, (nSeg.get(c) || 0) + 1);
  const codeRef = c => ({ id: c.id, name: c.name, n: nSeg.get(c.id) || 0 });
  const themeIds = new Set(project.themes.map(t => t.id));
  const themes = [];
  for (const t of project.themes.filter(x => !x.parentId).sort(order)) {
    themes.push({ id: t.id, name: t.name, parentId: null, status: t.status, definition: t.definition || '', codes: codesForThemeOf(project, t.id, false).map(codeRef) });
    for (const s of project.themes.filter(x => x.parentId === t.id).sort(order)) {
      themes.push({ id: s.id, name: s.name, parentId: t.id, status: s.status, definition: s.definition || '', codes: codesForThemeOf(project, s.id, false).map(codeRef) });
    }
  }
  return {
    themes,
    unassigned: [...project.codes].sort(order).filter(c => !(c.themeIds || []).some(t => themeIds.has(t))).map(codeRef),
    counts: { docs: project.docs.length, segments: project.segments.length, codes: project.codes.length, themes: project.themes.length }
  };
}
