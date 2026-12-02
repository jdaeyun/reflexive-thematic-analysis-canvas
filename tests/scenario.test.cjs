// Scenario tests for app/js/logic.js (Node): seeded random corrections of a coded document. After each, extracts and
// speaker ranges are carried over the way applyRevision does it, and the project must keep its rules (checkInvariants).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const L = require('./load-logic.cjs');

function rng(seed) { let x = seed >>> 0; return () => ((x = (Math.imul(x ^ (x >>> 15), 2246822519) + 0x9e3779b9) >>> 0) / 2 ** 32); }
const WORDS = ['I', 'felt', 'alone', 'at', 'night', 'Mr', 'Tanaka', 'the', 'nurse', '夜勤', 'は', '一人', 'でした', '山田さん', '😀', 'P01:', 'we', 'helped', 'each', 'other'];
const sentence = (r) => Array.from({ length: 3 + Math.floor(r() * 9) }, () => WORDS[Math.floor(r() * WORDS.length)]).join(' ');

// Carry extracts and speaker ranges over a correction, as applyRevision does (minus the record and the writes)
function carryOver(project, docId, newText) {
  const doc = project.docs.find(d => d.id === docId);
  const ops = L.textEditScript(doc.text, newText);
  if (ops.tooDifferent) return null;
  const m = L.offsetMapper(ops);
  const byRange = new Map(), segments = [];
  for (const s of project.segments) {
    if (s.docId !== docId) { segments.push(s); continue; }
    const ns = m.start(s.s), ne = m.end(s.e);
    if (ns >= ne) continue;
    const key = `${ns}:${ne}`;
    if (byRange.has(key)) { const o = byRange.get(key); o.codeIds = [...new Set([...o.codeIds, ...s.codeIds])]; continue; }
    const seg = { ...s, s: ns, e: ne, text: newText.slice(ns, ne) };
    byRange.set(key, seg); segments.push(seg);
  }
  const ptags = [...project.ptags.filter(p => p.docId !== docId), ...L.mapSpeakerRanges(project.ptags.filter(p => p.docId === docId), m).map(x => ({ ...x.pt, s: x.s, e: x.e }))];
  return { ...project, docs: project.docs.map(d => (d.id === docId ? { ...d, text: newText, blocks: L.textToDoc(newText).blocks } : d)), segments, ptags, ops };
}

for (let seed = 1; seed <= 300; seed++) {
  test(`random correction #${seed}: coding carried over, rules kept`, () => {
    const r = rng(seed);
    const text = L.textToDoc(Array.from({ length: 3 + Math.floor(r() * 6) }, () => sentence(r)).join('\n')).text;
    // non-overlapping speaker ranges over lines; random extracts with one or two codes
    const lines = L.textToDoc(text).blocks;
    const ptags = lines.map((b, i) => ({ id: 'p' + i, docId: 'd', s: b.s, e: b.e, participantId: i % 2 ? 'B' : 'A' })).filter(p => p.s < p.e);
    const segments = [], seen = new Set();
    for (let i = 0; i < 6; i++) {
      const s = Math.floor(r() * (text.length - 1)), e = Math.min(text.length, s + 1 + Math.floor(r() * 25));
      if (s >= e || seen.has(`${s}:${e}`) || /[\uDC00-\uDFFF]/.test(text[s]) || /[\uD800-\uDBFF]/.test(text[e - 1])) continue;
      seen.add(`${s}:${e}`);
      segments.push({ id: 's' + i, docId: 'd', s, e, text: text.slice(s, e), codeIds: [r() < 0.5 ? 'a' : 'b'] });
    }
    const project = { docs: [{ id: 'd', text, blocks: lines }], segments, ptags, codes: [{ id: 'a', themeIds: [] }, { id: 'b', themeIds: [] }], themes: [], participants: [{ id: 'A' }, { id: 'B' }], logs: [], meta: { mapLinks: [] } };
    assert.deepEqual(L.checkInvariants(project), []);
    // A correction: replace, insert or delete a few word-sized pieces
    let next = text;
    for (let k = 0; k < 1 + Math.floor(r() * 3); k++) {
      const words = next.split(' ');
      const i = Math.floor(r() * words.length), op = r();
      if (op < 0.4) words[i] = '[' + WORDS[Math.floor(r() * WORDS.length)] + ']';
      else if (op < 0.7) words.splice(i, 0, WORDS[Math.floor(r() * WORDS.length)]);
      else if (words.length > 3) words.splice(i, 1);
      next = words.join(' ');
    }
    next = L.textToDoc(next).text;
    const after = carryOver(project, 'd', next);
    if (!after) return; // refused as too different: nothing to check
    assert.deepEqual(L.checkInvariants(after), [], `seed ${seed}`);
    // An extract whose text lies in an unchanged stretch keeps exactly its text
    const m = L.offsetMapper(after.ops);
    let o = 0;
    const unchanged = [];
    for (const op of after.ops) { if (op.eq) unchanged.push([o, o + op.o]); o += op.o; }
    for (const s of segments) {
      if (unchanged.some(([a, b]) => s.s >= a && s.e <= b)) {
        const moved = after.segments.find(x => x.id === s.id);
        if (moved) assert.equal(moved.text, s.text, `seed ${seed}: ${s.id}`);
      }
    }
    // Order is kept: mapping never swaps two positions
    const ps = [...Array(text.length + 1).keys()].map(p => m.start(p));
    for (let i = 1; i < ps.length; i++) assert.ok(ps[i] >= ps[i - 1], `seed ${seed}: order at ${i}`);
  });
}
