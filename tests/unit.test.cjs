// Unit tests for app/js/logic.js (Node, no browser): npm test runs them with the browser tests.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const L = require('./load-logic.cjs');

const project = (over = {}) => ({ docs: [], segments: [], ptags: [], codes: [], themes: [], participants: [], logs: [], meta: { mapLinks: [] }, ...over });
const docOf = (id, text) => ({ id, name: id + '.txt', text, blocks: L.textToDoc(text).blocks });

test('textToDoc: NFC, line endings, blank lines and trailing spaces; one block per line', () => {
  const r = L.textToDoc('P1: がん\r\n\r\n  \nP2: ok    last');
  assert.equal(r.text, 'P1: がん\nP2: ok\nlast');
  assert.deepEqual(r.blocks.map(b => r.text.slice(b.s, b.e)), ['P1: がん', 'P2: ok', 'last']);
});

test('textFingerprint: same text, same value; one character changes it; length is part of it', () => {
  assert.equal(L.textFingerprint('abc'), L.textFingerprint('abc'));
  assert.notEqual(L.textFingerprint('abc'), L.textFingerprint('abd'));
  assert.match(L.textFingerprint('abc'), /^3:[0-9a-f]{16}$/);
});

test('text diff and offset mapping', () => {
  const run = (a, b, s, e) => { const m = L.offsetMapper(L.textEditScript(a, b)); return b.slice(m.start(s), m.end(e)); };
  assert.equal(run('abc def', 'abc XX def', 4, 7), 'def');            // insertion before the extract stays out
  assert.equal(run('abc def', 'abc defXX', 4, 7), 'def');             // insertion after it stays out
  assert.equal(run('I met Tanaka today', 'I met [P2] today', 2, 18), 'met [P2] today');
  assert.equal(run('前置き。😀 山田さんが来た。', '前置き。😀 ［A］が来た。', 7, 15), '［A］が来た。');
  assert.equal(run('one\ntwo\nthree', 'one\nthree', 4, 7), '');           // a deleted line collapses
  assert.equal(L.textEditScript('a', 'a').every(o => o.eq), true);
});

test('changes separated by a few letters are one change; insertions are marked', () => {
  const frag = (a, b) => L.changedFragments(a, b, L.textEditScript(a, b)).map(f => [f.from, f.to, f.inserted]);
  assert.deepEqual(frag('I felt alone. Mr Tanaka, the nurse, left.', 'I felt alone. [Senior nurse], the nurse, left.'), [['Mr Tanaka', '[Senior nurse]', false]]);
  const ins = frag('I just kept going.', 'I just kept on going.');
  assert.equal(ins.length, 1);
  assert.equal(ins[0][2], true);         // an insertion removes nothing (never scrubbed elsewhere)
  assert.match(ins[0][1], /on/);
});

test('texts too different to align are marked, not mapped onto one replacement', () => {
  const a = 'x'.repeat(10) + Array.from({ length: 2000 }, (_, i) => String.fromCharCode(65 + (i * 7) % 26)).join('');
  const b = 'x'.repeat(10) + Array.from({ length: 2000 }, (_, i) => String.fromCharCode(97 + (i * 11) % 26)).join('');
  assert.equal(L.textEditScript(a, b).tooDifferent, true);
});

test('undoMergeItem: fields changed since stay; arrays of ids are merged', () => {
  const before = { name: 'A', codeIds: ['a'] }, after = { name: 'B', codeIds: ['a', 'b'] };
  assert.deepEqual(L.undoMergeItem(before, after, { name: 'B', codeIds: ['a', 'b', 'c'] }), { name: 'A', codeIds: ['a', 'c'] });
  assert.deepEqual(L.undoMergeItem(before, after, { name: 'Later', codeIds: ['a', 'b'] }).name, 'Later');
});

test('sanitizeProjectData: unsafe ids and colours, out-of-range extracts, unknown statuses', () => {
  const clean = L.sanitizeProjectData({
    meta: { name: 'P', mapLinks: [{ id: 'l1', from: 't1', to: 't2' }, { id: '"x', from: 't1', to: 't2' }] },
    docs: [{ id: 'd1', text: 'hello world', blocks: [{ s: 0, e: 11 }] }],
    segments: [{ id: 's1', docId: 'd1', s: 0, e: 5, codeIds: ['c1'] }, { id: 's2', docId: 'd1', s: 0, e: 99, codeIds: ['c1'] }],
    codes: [{ id: 'c1', name: 'x', color: 'red;x' }, { id: '<b>', name: 'bad' }],
    themes: [{ id: 't1', status: 'weird' }]
  });
  assert.deepEqual(clean.collections.segments.map(s => s.id), ['s1']);
  assert.deepEqual(clean.collections.codes.map(c => c.id), ['c1']);
  assert.match(clean.collections.codes[0].color, /^#[0-9a-f]{6}$/i);
  assert.equal(clean.collections.themes[0].status, 'candidate');
  assert.deepEqual(clean.meta.mapLinks.map(l => l.id), ['l1']);
  assert.equal(clean.meta.approach, 'reflexive');
});

test('a theme’s extracts: its codes, minus those left out of it, plus its subthemes’', () => {
  const p = project({
    docs: [docOf('d', 'one two three four')],
    segments: [{ id: 's1', docId: 'd', s: 0, e: 3, text: 'one', codeIds: ['a'] }, { id: 's2', docId: 'd', s: 4, e: 7, text: 'two', codeIds: ['a'] }, { id: 's3', docId: 'd', s: 8, e: 13, text: 'three', codeIds: ['b'] }],
    codes: [{ id: 'a', themeIds: ['T'], createdAt: 1 }, { id: 'b', themeIds: ['S'], createdAt: 2 }],
    themes: [{ id: 'T', status: 'candidate', excludedSegIds: ['s2'] }, { id: 'S', parentId: 'T', status: 'candidate' }]
  });
  assert.deepEqual(L.segmentsForThemeOf(p, 'T', false).map(s => s.id), ['s1']);
  assert.deepEqual(L.segmentsForThemeOf(p, 'T', true).map(s => s.id), ['s1', 's3']);
  assert.deepEqual(L.setAsideSegmentsForThemeOf(p, 'T').map(s => s.id), ['s2']);
  assert.deepEqual(L.checkInvariants(p), []);
});

test('checkInvariants names each broken rule', () => {
  const p = project({
    docs: [docOf('d', 'hello world')],
    segments: [
      { id: 'r', docId: 'd', s: 5, e: 99, text: '', codeIds: ['c'] },
      { id: 't', docId: 'd', s: 0, e: 5, text: 'HELLO', codeIds: ['c'] },
      { id: 'u', docId: 'd', s: 0, e: 5, text: 'hello', codeIds: ['gone'] },
      { id: 'v', docId: 'nodoc', s: 0, e: 1, text: 'h', codeIds: ['c'] }
    ],
    ptags: [{ id: 'p1', docId: 'd', s: 0, e: 6, participantId: 'P' }, { id: 'p2', docId: 'd', s: 5, e: 8, participantId: 'P' }],
    codes: [{ id: 'c', themeIds: ['nothere'] }],
    themes: [{ id: 'T', status: 'candidate', excludedSegIds: ['missing'] }, { id: 'S', parentId: 'T', status: 'x' }, { id: 'SS', parentId: 'S', status: 'candidate' }],
    participants: [{ id: 'P' }],
    meta: { mapLinks: [{ id: 'l', from: 'T', to: 'gone' }] }
  });
  const rules = [...new Set(L.checkInvariants(p).map(x => x.rule))].sort();
  assert.deepEqual(rules, ['code-theme', 'map-link', 'ptag-overlap', 'segment-code', 'segment-doc', 'segment-duplicate', 'segment-range', 'segment-text', 'theme-depth', 'theme-excluded', 'theme-status'].sort());
});

test('speaker ranges carried over a replacement that spans two speakers do not overlap', () => {
  const a = 'P1: I was alone.\nP2: Nobody came.', b = 'P1: I was [P2 removed] came.';
  const m = L.offsetMapper(L.textEditScript(a, b));
  const r = L.mapSpeakerRanges([{ id: 'x', s: 0, e: 16 }, { id: 'y', s: 17, e: a.length }], m);
  for (let i = 1; i < r.length; i++) assert.ok(r[i].s >= r[i - 1].e);
  assert.ok(r.every(x => x.s < x.e && x.e <= b.length));
});

test('logic.js uses nothing of the page, `state`, IndexedDB or tr()', () => {
  const src = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'app', 'js', 'logic.js'), 'utf8')
    .replace(/\/\/.*$/gm, '').replace(/'(?:[^'\\]|\\.)*'|`(?:[^`\\]|\\.)*`/g, "''");
  const found = [/\bdocument\./, /\bwindow\./, /\blocalStorage\b/, /\bindexedDB\b/, /\bstate\./, /\btr\(/, /\bdbPut/, /\brecordLog\b/, /\brender[A-Z]/].filter(re => re.test(src)).map(String);
  assert.deepEqual(found, []);
});

// ---- One save path: ops, projections, undo, repair ----
test('applyOps: put keeps the identity of a record already there; del removes; meta is replaced in place', () => {
  const t = { id: 't1', name: 'A', status: 'candidate' };
  const p = project({ themes: [t], meta: { mapLinks: [], name: 'x' } });
  const meta = p.meta;
  L.applyOps(p, [{ store: 'themes', put: { id: 't1', name: 'B' } }, { store: 'themes', put: { id: 't2', name: 'C' } }, { store: 'meta', put: { mapLinks: [1] } }]);
  assert.equal(p.themes[0], t);
  assert.deepEqual(t, { id: 't1', name: 'B' });
  assert.equal(p.themes.length, 2);
  assert.equal(p.meta, meta);
  assert.deepEqual(p.meta, { mapLinks: [1] });
  L.applyOps(p, [{ store: 'themes', del: 't1' }]);
  assert.deepEqual(p.themes.map(x => x.id), ['t2']);
});

test('projectAfter leaves the project as it is; structureSnapshot reads the projection', () => {
  const p = project({
    codes: [{ id: 'c1', name: 'one', themeIds: ['t1'], order: 0 }, { id: 'c2', name: 'two', themeIds: [], order: 1 }],
    themes: [{ id: 't1', name: 'T', parentId: null, status: 'candidate', order: 0 }],
    segments: [{ id: 's1', docId: 'd', s: 0, e: 1, codeIds: ['c1', 'c2'] }]
  });
  const ops = [{ store: 'themes', put: { ...p.themes[0], status: 'defined' } }, { store: 'codes', put: { ...p.codes[1], themeIds: ['t1'] } }];
  const snap = L.structureSnapshot(L.projectAfter(p, ops));
  assert.equal(p.themes[0].status, 'candidate');
  assert.deepEqual(p.codes[1].themeIds, []);
  assert.equal(snap.themes[0].status, 'defined');
  assert.deepEqual(snap.themes[0].codes.map(c => [c.name, c.n]), [['one', 1], ['two', 1]]);
  assert.deepEqual(snap.unassigned, []);
  assert.deepEqual(L.structureSnapshot(p).unassigned.map(c => c.id), ['c2']);
});

test('undoOps: a step is undone field by field; a later change to another field stays', () => {
  const before = { id: 't1', name: 'A', status: 'candidate' };
  const after = { id: 't1', name: 'A', status: 'defined' };
  const p = project({ themes: [{ ...after, definition: 'written later' }], meta: { mapLinks: [], name: 'n' } });
  const diff = { themes: new Map([['t1', { b: JSON.stringify(before), a: JSON.stringify(after) }], ['t2', { b: undefined, a: '{"id":"t2"}' }]]) };
  p.themes.push({ id: 't2' });
  const ops = L.undoOps(p, diff);
  L.applyOps(p, ops);
  assert.deepEqual(p.themes, [{ id: 't1', name: 'A', status: 'candidate', definition: 'written later' }]);
});

test('referenceRepairOps: what points at something gone, as ops; the project is not changed', () => {
  const p = project({
    docs: [docOf('d1', 'abc')],
    codes: [{ id: 'c1', name: 'one', themeIds: ['gone'] }],
    segments: [{ id: 's1', docId: 'd1', s: 0, e: 1, text: 'a', codeIds: ['c1', 'cx'] }, { id: 's2', docId: 'dx', s: 0, e: 1, text: 'a', codeIds: ['c1'] }, { id: 's3', docId: 'd1', s: 1, e: 2, text: 'b', codeIds: ['cx'] }],
    themes: [{ id: 't1', name: 'T', parentId: 'gone', status: 'candidate', excludedSegIds: ['s1', 's2'] }],
    meta: { mapLinks: [{ id: 'l', from: 't1', to: 'gone' }] }
  });
  const copy = JSON.parse(JSON.stringify(p));
  const ops = L.referenceRepairOps(p);
  assert.deepEqual(p, copy);
  L.applyOps(p, ops);
  assert.deepEqual(p.segments.map(s => [s.id, s.codeIds]), [['s1', ['c1']]]);
  assert.deepEqual(p.codes[0].themeIds, []);
  assert.equal(p.themes[0].parentId, null);
  assert.deepEqual(p.themes[0].excludedSegIds, ['s1']);
  assert.deepEqual(p.meta.mapLinks, []);
  assert.deepEqual(L.checkInvariants(p), []);
});

// ---- Project format ----
const fixture1 = require('./fixtures/project-format-1.json');
test('upgradeProjectData: format 1 (schema: 1) opens, input untouched; newer formats and other files are refused', () => {
  const copy = JSON.stringify(fixture1);
  const up = L.upgradeProjectData(fixture1);
  assert.equal(up.from, 1);
  assert.equal(up.data.format, L.PROJECT_FORMAT);
  assert.equal(JSON.stringify(fixture1), copy);
  assert.equal(L.upgradeProjectData({ ...fixture1, app: 'thematic-analysis-canvas' }).from, 1);
  assert.deepEqual(L.upgradeProjectData({ ...fixture1, format: L.PROJECT_FORMAT + 1 }), { error: 'newer', format: L.PROJECT_FORMAT + 1 });
  assert.equal(L.upgradeProjectData({ app: 'something-else' }).error, 'notBackup');
  assert.equal(L.upgradeProjectData(null).error, 'notBackup');
  for (let f = 1; f < L.PROJECT_FORMAT; f++) assert.equal(typeof L.FORMAT_STEPS[f], 'function', `a step from format ${f}`);
});

test('the format-1 fixture keeps the project rules once upgraded and sanitised', () => {
  const clean = L.sanitizeProjectData(L.upgradeProjectData(fixture1).data);
  const p = { ...clean.collections, meta: clean.meta };
  assert.deepEqual(L.checkInvariants(p), []);
  assert.equal(p.segments.length, fixture1.segments.length);
  assert.equal(p.themes.flatMap(t => t.excludedSegIds).length, 1);
  assert.equal(p.meta.mapLinks.length, 1);
});

test('snapshotPlacement: a code in two themes is placed the same whatever the order of the themes', () => {
  const snap = order => ({ themes: order.map(id => ({ id, codes: [{ id: 'c1' }] })), unassigned: [{ id: 'c2' }] });
  const a = L.snapshotPlacement(snap(['thm_1', 'thm_2'])), b = L.snapshotPlacement(snap(['thm_2', 'thm_1']));
  assert.equal(a.get('c1'), 'thm_1,thm_2');
  assert.equal(b.get('c1'), 'thm_1,thm_2');
  assert.equal(a.get('c2'), '');
});

test('referenceRepairOps: duplicate ranges merge, overlapping speaker tags are cut, cyclic or deep parents are cleared', () => {
  const p = project({
    docs: [docOf('d1', 'hello there, friend')],
    codes: [{ id: 'c1', name: 'a', themeIds: [] }, { id: 'c2', name: 'b', themeIds: [] }],
    participants: [{ id: 'p1', label: 'P1' }, { id: 'p2', label: 'P2' }],
    segments: [{ id: 's1', docId: 'd1', s: 0, e: 5, text: 'hello', codeIds: ['c1'], memo: 'x' }, { id: 's2', docId: 'd1', s: 0, e: 5, text: 'hello', codeIds: ['c2'], memo: 'y', key: true }],
    ptags: [{ id: 't1', docId: 'd1', s: 0, e: 19, participantId: 'p1' }, { id: 't2', docId: 'd1', s: 6, e: 11, participantId: 'p2' }],
    themes: [
      { id: 'A', name: 'A', parentId: 'B', status: 'candidate', excludedSegIds: ['s2'] },
      { id: 'B', name: 'B', parentId: 'A', status: 'candidate', excludedSegIds: [] }
    ]
  });
  assert.deepEqual(L.themeAndDescendantIdsOf(p, 'A').sort(), ['A', 'B']); // no endless loop
  L.applyOps(p, L.referenceRepairOps(p));
  assert.deepEqual(p.segments.map(s => [s.id, s.codeIds, s.memo, s.key]), [['s1', ['c1', 'c2'], 'x\ny', true]]);
  assert.deepEqual(p.ptags.map(t => [t.participantId, t.s, t.e]).sort((a, b) => a[1] - b[1]), [['p1', 0, 6], ['p2', 6, 11], ['p1', 11, 19]]);
  assert.deepEqual(p.themes.map(t => t.parentId), [null, null]);
  assert.deepEqual(p.themes[0].excludedSegIds, ['s1']);
  assert.deepEqual(L.checkInvariants(p), []);
  assert.equal(L.upgradeProjectData({ app: 'reflexive-thematic-analysis-canvas', format: 0 }).error, 'notBackup');
});
