// Reflexive Thematic Analysis Canvas — replacing a document with a corrected version
// MIT License · https://github.com/jdaeyun/reflexive-thematic-analysis-canvas
// The imported text is fixed, and everything points at character offsets in it. When the researcher corrects the
// source file (a missed pseudonym, a transcription error), the corrected file is read the same way as at import, the
// old and new texts are compared (lines first, then characters inside changed lines), and coded extracts, speaker
// tags and blocks are moved onto the new text. Nothing is guessed: the old text is still here, so this is an exact
// alignment, not fuzzy matching. The change, its reason and what it did to the extracts go into the analysis record.
// For a missed pseudonym the old wording is never written to the record, the quotes in the record are corrected too,
// and undo is cleared (an undo would bring the name back).






// ---- Plan: what the corrected version would do, before anything changes ----
function planRevision(doc, newText, newBlocks) {
  const ops = textEditScript(doc.text, newText);
  if (ops.tooDifferent) throw new Error(tr('revise.tooDifferent'));
  const map = offsetMapper(ops);
  const segs = state.segments.filter(s => s.docId === doc.id).map(seg => {
    const s = map.start(seg.s), e = map.end(seg.e);
    const text = s < e ? newText.slice(s, e) : '';
    return { seg, s, e, text, status: s >= e ? 'lost' : text === seg.text ? 'same' : 'changed' };
  });
  const ptags = mapSpeakerRanges(state.ptags.filter(p => p.docId === doc.id), map);
  const fragments = changedFragments(doc.text, newText, ops);
  // Old wordings worth looking for elsewhere (at least two characters: a single letter is everywhere)
  const removed = [...new Set(fragments.filter(f => !f.inserted).map(f => f.from.trim()).filter(f => [...f].length >= 2))];
  const writings = [];
  if (removed.length) {
    const has = t => typeof t === 'string' && removed.some(r => t.includes(r));
    const addW = (kind, item, field, label) => { if (has(item[field])) writings.push({ kind, item, field, label }); };
    for (const s of state.segments) addW('segments', s, 'memo', tr('revise.w.memo', { text: clip(s.text, 40) }));
    for (const d of state.docs) addW('docs', d, 'note', tr('revise.w.docNote', { doc: d.name }));
    for (const c of state.codes) addW('codes', c, 'description', tr('revise.w.code', { code: c.name }));
    // names are writing too: an in-vivo code is named with words from the transcript
    for (const c of state.codes) addW('codes', c, 'name', tr('revise.w.codeName', { code: c.name }));
    for (const t of state.themes) addW('themes', t, 'name', tr('revise.w.themeName', { theme: t.name }));
    for (const p of state.participants) addW('participants', p, 'label', tr('revise.w.participant', { label: p.label }));
    for (const t of state.themes) for (const f of ['definition', 'reviewNote', 'narrative']) addW('themes', t, f, tr(`revise.w.theme.${f}`, { theme: t.name }));
    for (const f of ['storyline', 'conclusions', 'dataPrep']) addW('meta', state.meta, f, tr(`revise.w.meta.${f}`));
    for (const l of state.logs) {
      if (l.category === 'journal') addW('logs', l, 'detail', tr('revise.w.journal', { time: fmtTime(l.ts) }));
      addW('logs', l, 'reason', tr('revise.w.reason', { time: fmtTime(l.ts) }));
    }
  }
  const elsewhere = removed.length ? state.docs.filter(d => d.id !== doc.id && removed.some(r => d.text.includes(r))).map(d => d.name) : [];
  return { doc, newText, newBlocks, ops, segs, ptags, fragments, removed, writings, elsewhere,
    counts: { same: segs.filter(x => x.status === 'same').length, changed: segs.filter(x => x.status === 'changed').length, lost: segs.filter(x => x.status === 'lost').length, edits: fragments.length } };
}

// ---- Apply ----
// reason: 'pseudonym' | 'transcription' | 'other'; note: free text (optional, required for 'other' by the dialog)
async function applyRevision(plan, reason, note = '', { replaceInWritings = reason === 'pseudonym' } = {}) {
  await flushAllPendingSaves();
  const pseudo = reason === 'pseudonym';
  const doc = plan.doc;
  const before = { meta: JSON.parse(JSON.stringify(state.meta)) };
  for (const c of COLLECTIONS) before[c] = JSON.parse(JSON.stringify(state[c]));
  if (!pseudo) pushUndo(['undo.revise', { doc: doc.name }], ['docs', 'segments', 'ptags', 'themes']);
  // Only replaced or deleted wording is looked for elsewhere (an insertion removes nothing); longest first
  // The same trimmed wording as the dialog looked for (planRevision), so what it listed is what gets replaced
  const pairs = plan.fragments.filter(f => !f.inserted && [...f.from.trim()].length >= 2)
    .map(f => ({ from: f.from.trim(), to: f.to.trim() })).sort((a, b) => b.from.length - a.from.length);
  const scrub = t => pairs.reduce((acc, f) => acc.split(f.from).join(f.to), t);

  // The document
  doc.text = plan.newText;
  doc.blocks = plan.newBlocks;
  // Extracts: moved, re-read from the new text, or removed when their text was deleted. Two extracts that now cover
  // the same range become one (one extract per exact range).
  const lost = new Set(plan.segs.filter(x => x.status === 'lost').map(x => x.seg.id));
  const byRange = new Map(), mergedInto = new Map();
  for (const x of plan.segs) {
    if (lost.has(x.seg.id)) continue;
    Object.assign(x.seg, { s: x.s, e: x.e, text: x.text });
    const key = `${x.s}:${x.e}`, other = byRange.get(key);
    if (other) {
      other.codeIds = [...new Set([...other.codeIds, ...x.seg.codeIds])];
      other.memo = [other.memo, x.seg.memo].filter(Boolean).join('\n');
      other.key = other.key || x.seg.key;
      lost.add(x.seg.id);
      mergedInto.set(x.seg.id, other.id);
    } else byRange.set(key, x.seg);
  }
  state.segments = state.segments.filter(s => !lost.has(s.id));
  // a theme that left out an extract now merged into another leaves that one out (as resizeSegment does)
  for (const t of state.themes) if ((t.excludedSegIds || []).some(id => mergedInto.has(id))) t.excludedSegIds = [...new Set(t.excludedSegIds.map(id => mergedInto.get(id) || id))];
  // Speaker tags follow the same mapping; where a replacement spans two speakers, mapSpeakerRanges (logic.js) keeps them
  // from overlapping. A tag left empty is removed.
  const kept = new Set(plan.ptags.map(x => x.pt.id));
  for (const x of plan.ptags) Object.assign(x.pt, { s: x.s, e: x.e });
  state.ptags = state.ptags.filter(p => p.docId !== doc.id || kept.has(p.id));

  if (pseudo) {
    // Quotes the app wrote into the record (and journal context) are corrected; what the researcher wrote only if chosen
    for (const l of state.logs) {
      if (QUOTING_LOGS.has(l.ak)) for (const f of ['detail', 'from', 'to']) if (typeof l[f] === 'string') l[f] = scrub(l[f]);
      if (l.ctx) for (const k of ['extract', 'quote']) if (l.ctx[k] && typeof l.ctx[k].text === 'string') l.ctx[k].text = scrub(l.ctx[k].text);
    }
    if (replaceInWritings) {
      for (const w of plan.writings) w.item[w.field] = scrub(w.item[w.field]);
      // names quoted in the record (a code or participant renamed above appears in older entries too)
      for (const l of state.logs) {
        for (const f of ['from', 'to']) if (typeof l[f] === 'string') l[f] = scrub(l[f]);
        if (l.ap) for (const [k, v] of Object.entries(l.ap)) if (typeof v === 'string') l.ap[k] = scrub(v);
      }
    }
  }
  repairReferences();
  if (!pseudo) commitUndo();
  // The entry goes into the same write as the corrected project
  const dp = { changed: plan.counts.changed, lost: plan.counts.lost, edits: plan.counts.edits };
  const changes = pseudo ? '' : plan.fragments.map(f => `“${clip(f.from, 60)}” → “${clip(f.to, 60)}”`).join('\n');
  state.logs.push(logEntry({ category: 'familiarisation', ak: 'log.docRevised', ap: { doc: doc.name, reason: `revise.r.${reason}` }, dk: 'log.d.revised', dp, reason: note || '', to: changes }));
  try {
    await dbReplaceProject(state, state.meta);
  } catch (e) {
    for (const c of COLLECTIONS) state[c] = before[c];
    state.meta = before.meta;
    if (!pseudo) state.undoStack.pop();
    renderAll();
    throw e;
  }
  if (pseudo) { state.undoStack = []; updateUndoButton(); } // an undo would bring the old wording back
  updateAuditBadge();
  state.activeSegId = null;
  renderAll();
  return dp;
}

// ---- Dialog ----
async function readCorrectedVersion(doc, file) {
  const kind = fileKind(file.name);
  const buf = await file.arrayBuffer();
  if (doc.kind === 'csv') {
    if (kind !== 'csv') throw new Error(tr('revise.needCsv'));
    const { text, encoding } = decodeTextBytes(buf);
    const res = await openCsvImportDialog(file.name, text.normalize('NFC'), encoding, { buildOnly: true });
    return res ? { text: res.text, blocks: res.blocks } : null;
  }
  if (!['txt', 'docx', 'doc'].includes(kind)) throw new Error(tr('revise.needText'));
  const { text, blocks } = textToDoc((await readPlainText(buf, kind)).raw);
  if (!text) throw new Error(tr('imp.noText'));
  return { text, blocks };
}

async function startRevision(file) {
  const doc = docById(state.activeDocId);
  if (!doc || !file) return;
  let read;
  try { read = await readCorrectedVersion(doc, file); } catch (e) { showToast(tr('imp.failed', { file: file.name, msg: e.message }), 'error'); return; }
  if (!read) return;
  if (read.text === doc.text) { showToast(tr('revise.same')); return; }
  let plan;
  try { plan = planRevision(doc, read.text, read.blocks); } catch (e) { await showNotice(e.message); return; }
  openRevisionDialog(plan, file.name);
}

function openRevisionDialog(plan, fileName) {
  const modal = document.getElementById('reviseModal');
  const body = document.getElementById('reviseBody');
  const okBtn = document.getElementById('reviseOk');
  const c = plan.counts;
  const segLine = x => `<li class="px-2 py-1 border-b border-slate-100 text-[11px] leading-snug">
      <div class="text-slate-400 line-through decoration-slate-300">“${escapeHtml(clip(x.seg.text, 140))}”</div>
      ${x.status === 'changed' ? `<div class="text-slate-800">“${escapeHtml(clip(x.text, 140))}”</div>` : ''}
      <div class="text-[10px] text-slate-400">${escapeHtml(x.seg.codeIds.map(id => codeById(id)?.name).filter(Boolean).join(', '))}</div></li>`;
  const changed = plan.segs.filter(x => x.status === 'changed'), lost = plan.segs.filter(x => x.status === 'lost');
  body.innerHTML = `
    <p class="text-[11px] text-slate-500">${escapeHtml(tr('revise.summary', { doc: plan.doc.name, file: fileName, edits: c.edits, same: c.same, changed: c.changed, lost: c.lost }))}</p>
    <fieldset class="space-y-1">
      <legend class="text-xs font-bold text-slate-700 mb-1">${escapeHtml(tr('revise.reason'))}</legend>
      ${['pseudonym', 'transcription', 'other'].map(r => `<label class="flex items-start gap-1.5 text-xs text-slate-700"><input type="radio" name="reviseReason" value="${r}" class="mt-0.5"> <span>${escapeHtml(tr(`revise.r.${r}`))}<span class="block text-[10px] text-slate-400">${escapeHtml(tr(`revise.r.${r}.help`))}</span></span></label>`).join('')}
      <input id="reviseNote" class="mt-1 w-full text-xs border border-slate-300 rounded px-2 py-1 focus:outline-none focus:border-teal-500" placeholder="${escapeHtml(tr('revise.notePh'))}">
    </fieldset>
    ${changed.length ? `<details open><summary class="text-xs font-semibold text-slate-700 cursor-pointer">${escapeHtml(tr('revise.changed', { n: changed.length }))}</summary><ul class="mt-1 max-h-48 overflow-y-auto border border-slate-200 rounded">${changed.map(segLine).join('')}</ul></details>` : ''}
    ${lost.length ? `<details open><summary class="text-xs font-semibold text-rose-700 cursor-pointer">${escapeHtml(tr('revise.lost', { n: lost.length }))}</summary><p class="text-[10px] text-slate-500 mt-0.5">${escapeHtml(tr('revise.lostHelp'))}</p><ul class="mt-1 max-h-40 overflow-y-auto border border-rose-200 rounded">${lost.map(segLine).join('')}</ul></details>` : ''}
    <div id="revisePseudo" class="hidden space-y-2 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 text-[11px] text-amber-900 leading-relaxed">
      <div>${escapeHtml(tr('revise.pseudoNote'))}</div>
      ${plan.writings.length ? `<label class="flex items-start gap-1.5"><input type="checkbox" id="reviseWritings" checked class="mt-0.5"> <span>${escapeHtml(tr('revise.writings', { n: plan.writings.length }))}<ul class="list-disc ml-4 text-[10px] text-amber-800">${plan.writings.slice(0, 12).map(w => `<li>${escapeHtml(w.label)}</li>`).join('')}${plan.writings.length > 12 ? '<li>…</li>' : ''}</ul></span></label>` : ''}
      ${plan.elsewhere.length ? `<div class="font-semibold">${escapeHtml(tr('revise.elsewhere', { docs: plan.elsewhere.join(', ') }))}</div>` : ''}
    </div>`;
  const reasonOf = () => (modal.querySelector('input[name="reviseReason"]:checked') || {}).value || '';
  const update = () => {
    const r = reasonOf();
    document.getElementById('revisePseudo').classList.toggle('hidden', r !== 'pseudonym');
    okBtn.disabled = !r || (r === 'other' && !document.getElementById('reviseNote').value.trim());
  };
  body.querySelectorAll('input[name="reviseReason"]').forEach(x => x.addEventListener('change', update));
  document.getElementById('reviseNote').addEventListener('input', update);
  update();
  okBtn.onclick = async () => {
    const reason = reasonOf();
    if (!reason) return;
    if (reason === 'pseudonym' && !await askConfirm(tr('revise.pseudoConfirm'))) return;
    okBtn.disabled = true;
    try {
      const res = await applyRevision(plan, reason, document.getElementById('reviseNote').value.trim(), { replaceInWritings: !!document.getElementById('reviseWritings')?.checked });
      modal.classList.add('hidden');
      showToast(tr('revise.done', res), 'success');
    } catch (e) {
      console.error(e);
      await showNotice(tr('revise.failed', { error: e?.message || String(e) }));
      okBtn.disabled = false;
    }
  };
  modal.classList.remove('hidden');
}

function setupRevisionEvents() {
  const input = document.getElementById('reviseInput');
  document.getElementById('reviseDocBtn').onclick = () => input.click();
  input.onchange = async () => { const f = input.files[0]; input.value = ''; await startRevision(f); };
}
