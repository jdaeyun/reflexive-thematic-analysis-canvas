// Reflexive Thematic Analysis Canvas — correcting a document's text
// MIT License · https://github.com/jdaeyun/reflexive-thematic-analysis-canvas
// The imported text is fixed, and everything points at character offsets in it. A correction (a missed pseudonym, a
// transcription error) comes in three ways that end in the same plan and review: find and replace (one document or
// every document), editing the text in a box, or a corrected source file (read the same way as at import). The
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
// Applies one or more plans as ONE change: one Undo step, one pass over the record and the researcher's writing (so a
// replacement that contains the old wording, e.g. "Tanaka" → "Tanaka-san", is not applied twice), one write of the
// whole project. If the write fails, nothing changes. Returns the counts over all documents.
async function applyRevisions(plans, reason, note = '', { replaceInWritings = reason === 'pseudonym' } = {}) {
  await flushAllPendingSaves();
  const pseudo = reason === 'pseudonym';
  const before = { meta: JSON.parse(JSON.stringify(state.meta)) };
  for (const c of COLLECTIONS) before[c] = JSON.parse(JSON.stringify(state[c]));
  if (!pseudo) pushUndo(['undo.revise', { doc: plans.map(p => p.doc.name).join(', ') }], ['docs', 'segments', 'ptags', 'themes']);
  // Only replaced or deleted wording is looked for elsewhere (an insertion removes nothing); longest first.
  // The same trimmed wording as the dialog looked for (planRevision), so what it listed is what gets replaced.
  const seenPair = new Set();
  const pairs = plans.flatMap(p => p.fragments).filter(f => !f.inserted && [...f.from.trim()].length >= 2)
    .map(f => ({ from: f.from.trim(), to: f.to.trim() }))
    .filter(f => { const k = `${f.from}\u0000${f.to}`; if (seenPair.has(k)) return false; seenPair.add(k); return true; })
    .sort((a, b) => b.from.length - a.from.length);
  const scrub = t => pairs.reduce((acc, f) => acc.split(f.from).join(f.to), t);

  const lost = new Set(), mergedInto = new Map();
  for (const plan of plans) {
    const doc = plan.doc;
    doc.text = plan.newText;
    doc.blocks = plan.newBlocks;
    // Extracts: moved, re-read from the new text, or removed when their text was deleted. Two extracts that now cover
    // the same range become one (one extract per exact range).
    for (const x of plan.segs) if (x.status === 'lost') lost.add(x.seg.id);
    const byRange = new Map();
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
    // Speaker tags follow the same mapping; where a replacement spans two speakers, mapSpeakerRanges (logic.js) keeps
    // them from overlapping. A tag left empty is removed.
    const kept = new Set(plan.ptags.map(x => x.pt.id));
    for (const x of plan.ptags) Object.assign(x.pt, { s: x.s, e: x.e });
    state.ptags = state.ptags.filter(p => p.docId !== doc.id || kept.has(p.id));
  }
  state.segments = state.segments.filter(s => !lost.has(s.id));
  // a theme that left out an extract now merged into another leaves that one out (as resizeSegment does)
  for (const t of state.themes) if ((t.excludedSegIds || []).some(id => mergedInto.has(id))) t.excludedSegIds = [...new Set(t.excludedSegIds.map(id => mergedInto.get(id) || id))];

  if (pseudo) {
    // Quotes the app wrote into the record (and journal context) are corrected; what the researcher wrote only if chosen
    for (const l of state.logs) {
      if (QUOTING_LOGS.has(l.ak)) for (const f of ['detail', 'from', 'to']) if (typeof l[f] === 'string') l[f] = scrub(l[f]);
      if (l.ctx) for (const k of ['extract', 'quote']) if (l.ctx[k] && typeof l.ctx[k].text === 'string') l.ctx[k].text = scrub(l.ctx[k].text);
    }
    if (replaceInWritings) {
      // each place once, however many plans listed it
      const done = new Set();
      for (const w of plans.flatMap(p => p.writings)) {
        const k = `${w.kind}:${w.item.id || ''}:${w.field}`;
        if (done.has(k)) continue;
        done.add(k);
        w.item[w.field] = scrub(w.item[w.field]);
      }
      // names quoted in the record (a code or participant renamed above appears in older entries too)
      for (const l of state.logs) {
        if (!QUOTING_LOGS.has(l.ak)) for (const f of ['from', 'to']) if (typeof l[f] === 'string') l[f] = scrub(l[f]);
        if (l.ap) for (const [k, v] of Object.entries(l.ap)) if (typeof v === 'string') l.ap[k] = scrub(v);
      }
    }
  }
  repairReferences();
  if (!pseudo) commitUndo();
  // One entry per document, in the same write as the corrected project
  const total = { changed: 0, lost: 0, edits: 0 };
  for (const plan of plans) {
    const dp = { changed: plan.counts.changed, lost: plan.counts.lost, edits: plan.counts.edits };
    for (const k of Object.keys(total)) total[k] += dp[k];
    const changes = pseudo ? '' : plan.fragments.map(f => `“${clip(f.from, 60)}” → “${clip(f.to, 60)}”`).join('\n');
    state.logs.push(logEntry({ category: 'familiarisation', ak: 'log.docRevised', ap: { doc: plan.doc.name, reason: `revise.r.${reason}` }, dk: 'log.d.revised', dp, reason: note || '', to: changes }));
  }
  try {
    await dbReplaceProject(state, state.meta);
  } catch (e) {
    for (const c of COLLECTIONS) state[c] = before[c];
    state.meta = before.meta;
    if (!pseudo) state.undoStack.pop();
    updateUndoButton();
    renderAll();
    throw e;
  }
  if (pseudo) { state.undoStack = []; updateUndoButton(); } // an undo would bring the old wording back
  updateAuditBadge();
  state.activeSegId = null;
  renderAll();
  return total;
}
// One document (a corrected file)
function applyRevision(plan, reason, note = '', opts = {}) {
  return applyRevisions([plan], reason, note, opts);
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
  openRevisionDialog([plan], { file: file.name });
}

// The review before anything changes, for one or more documents. source: { file } (a corrected file was chosen) or
// { edit: true } (the text was edited or found-and-replaced in the app). Every plan gets the same reason.
function openRevisionDialog(plans, source = {}) {
  const modal = document.getElementById('reviseModal');
  const body = document.getElementById('reviseBody');
  const okBtn = document.getElementById('reviseOk');
  document.getElementById('reviseTitle').textContent = tr(source.file ? 'revise.title' : 'dtext.reviewTitle');
  okBtn.textContent = tr(source.file ? 'revise.apply' : 'dtext.apply');
  const many = plans.length > 1;
  const segLine = x => `<li class="px-2 py-1 border-b border-slate-100 text-[11px] leading-snug">
      ${many ? `<div class="text-[10px] font-semibold text-slate-500">${escapeHtml(x.doc)}</div>` : ''}
      <div class="text-slate-400 line-through decoration-slate-300">“${escapeHtml(clip(x.seg.text, 140))}”</div>
      ${x.status === 'changed' ? `<div class="text-slate-800">“${escapeHtml(clip(x.text, 140))}”</div>` : ''}
      <div class="text-[10px] text-slate-400">${escapeHtml(x.seg.codeIds.map(id => codeById(id)?.name).filter(Boolean).join(', '))}</div></li>`;
  const all = plans.flatMap(p => p.segs.map(x => ({ ...x, doc: p.doc.name })));
  const changed = all.filter(x => x.status === 'changed'), lost = all.filter(x => x.status === 'lost');
  // what the researcher wrote that contains the old wording, once each (several plans can find the same memo)
  const seen = new Set(), writings = [];
  for (const w of plans.flatMap(p => p.writings)) { const k = `${w.kind}:${w.item.id || ''}:${w.field}`; if (!seen.has(k)) { seen.add(k); writings.push(w); } }
  const planDocs = new Set(plans.map(p => p.doc.name));
  const elsewhere = [...new Set(plans.flatMap(p => p.elsewhere))].filter(n => !planDocs.has(n));
  const summary = p => tr(source.file ? 'revise.summary' : 'dtext.summary', { doc: p.doc.name, file: source.file || '', edits: p.counts.edits, same: p.counts.same, changed: p.counts.changed, lost: p.counts.lost });
  body.innerHTML = `
    ${plans.map(p => `<p class="text-[11px] text-slate-500">${escapeHtml(summary(p))}</p>`).join('')}
    <fieldset class="space-y-1">
      <legend class="text-xs font-bold text-slate-700 mb-1">${escapeHtml(tr('revise.reason'))}</legend>
      ${['pseudonym', 'transcription', 'other'].map(r => `<label class="flex items-start gap-1.5 text-xs text-slate-700"><input type="radio" name="reviseReason" value="${r}" class="mt-0.5"> <span>${escapeHtml(tr(`revise.r.${r}`))}<span class="block text-[10px] text-slate-400">${escapeHtml(tr(`revise.r.${r}.help`))}</span></span></label>`).join('')}
      <input id="reviseNote" class="mt-1 w-full text-xs border border-slate-300 rounded px-2 py-1 focus:outline-none focus:border-teal-500" placeholder="${escapeHtml(tr('revise.notePh'))}">
    </fieldset>
    ${changed.length ? `<details open><summary class="text-xs font-semibold text-slate-700 cursor-pointer">${escapeHtml(tr('revise.changed', { n: changed.length }))}</summary><ul class="mt-1 max-h-48 overflow-y-auto border border-slate-200 rounded">${changed.map(segLine).join('')}</ul></details>` : ''}
    ${lost.length ? `<details open><summary class="text-xs font-semibold text-rose-700 cursor-pointer">${escapeHtml(tr('revise.lost', { n: lost.length }))}</summary><p class="text-[10px] text-slate-500 mt-0.5">${escapeHtml(tr('revise.lostHelp'))}</p><ul class="mt-1 max-h-40 overflow-y-auto border border-rose-200 rounded">${lost.map(segLine).join('')}</ul></details>` : ''}
    <div id="revisePseudo" class="hidden space-y-2 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 text-[11px] text-amber-900 leading-relaxed">
      <div>${escapeHtml(tr('revise.pseudoNote'))}</div>
      ${writings.length ? `<label class="flex items-start gap-1.5"><input type="checkbox" id="reviseWritings" checked class="mt-0.5"> <span>${escapeHtml(tr('revise.writings', { n: writings.length }))}<ul class="list-disc ml-4 text-[10px] text-amber-800">${writings.slice(0, 12).map(w => `<li>${escapeHtml(w.label)}</li>`).join('')}${writings.length > 12 ? '<li>…</li>' : ''}</ul></span></label>` : ''}
      ${elsewhere.length ? `<div class="font-semibold">${escapeHtml(tr('revise.elsewhere', { docs: elsewhere.join(', ') }))}</div>` : ''}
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
      const note = document.getElementById('reviseNote').value.trim();
      const replaceInWritings = !!document.getElementById('reviseWritings')?.checked;
      const total = await applyRevisions(plans, reason, note, { replaceInWritings }); // all documents as one change
      modal.classList.add('hidden');
      showToast(tr('revise.done', total), 'success');
      // the app's copy no longer has the name; earlier backups (and, after an edit here, the source file) still do
      if (reason === 'pseudonym') await showNotice(tr(source.file ? 'dtext.pseudoAfterFile' : 'dtext.pseudoAfter'));
    } catch (e) {
      console.error(e);
      await showNotice(tr('revise.failed', { error: e?.message || String(e) }));
      okBtn.disabled = false;
    }
  };
  modal.classList.remove('hidden');
}

// ---- Correcting in the app: find and replace, or edit the text ----
// A document's blocks after its text was edited. A CSV document keeps one answer per line, each with its label
// (participant · question): lines may change, not be added, removed or emptied. Other documents: one block per line
// with text (as at import).
function blocksAfterEdit(doc, text) {
  const lines = text.split('\n');
  if (doc.kind === 'csv') {
    if (lines.length !== doc.blocks.length || lines.some(l => !l.trim())) throw new Error(tr('dtext.csvLines', { n: doc.blocks.length }));
    let pos = 0;
    return lines.map((l, i) => { const b = { s: pos, e: pos + l.length, label: doc.blocks[i].label }; pos += l.length + 1; return b; });
  }
  const { blocks } = textToDoc(text); // the text itself was read with textToDoc too (planEdits)
  if (!blocks.length) throw new Error(tr('imp.noText'));
  return blocks;
}
// The plans for an edit: [{ doc, text }] → plans of the documents whose text changes (an error names the document)
function planEdits(edits) {
  const plans = [];
  for (const edit of edits) {
    const { doc } = edit;
    // a text document is read the same way as at import (no empty lines, no trailing spaces), so text and blocks agree
    const text = doc.kind === 'csv' ? edit.text : textToDoc(edit.text).text;
    if (text === doc.text) continue;
    try { plans.push(planRevision(doc, text, blocksAfterEdit(doc, text))); }
    catch (e) { throw new Error(`${doc.name}: ${e.message}`); }
  }
  return plans;
}
// Every occurrence of find in text (exact, case-sensitive), replaced. Both are taken in NFC, as the text is.
function replaceAllIn(text, find, rep) {
  const f = find.normalize('NFC');
  return f ? text.split(f).join(rep.normalize('NFC')) : text;
}

function openTextEdit(mode) {
  const doc = docById(state.activeDocId);
  if (!doc) return;
  flushAllPendingSaves();
  const modal = document.getElementById('textEditModal');
  const body = document.getElementById('textEditBody');
  const next = document.getElementById('textEditNext');
  document.getElementById('textEditTitle').textContent = tr(mode === 'replace' ? 'dtext.replaceTitle' : 'dtext.editTitle', { doc: doc.name });
  const help = `<p class="text-[11px] text-slate-500 leading-relaxed">${escapeHtml(tr('dtext.help'))}</p>`;
  if (mode === 'replace') {
    body.innerHTML = `${help}
      <label class="block text-xs font-semibold text-slate-600">${escapeHtml(tr('dtext.find'))}
        <input id="textEditFind" class="mt-1 w-full text-sm border border-slate-300 rounded px-2 py-1.5 focus:outline-none focus:border-teal-500"></label>
      <label class="block text-xs font-semibold text-slate-600">${escapeHtml(tr('dtext.with'))}
        <input id="textEditWith" class="mt-1 w-full text-sm border border-slate-300 rounded px-2 py-1.5 focus:outline-none focus:border-teal-500" placeholder="${escapeHtml(tr('dtext.withPh'))}"></label>
      <div class="flex flex-wrap gap-4 text-xs text-slate-700">
        <label class="flex items-center gap-1.5"><input type="radio" name="textEditScope" value="doc" checked> ${escapeHtml(tr('dtext.scopeDoc'))}</label>
        <label class="flex items-center gap-1.5"><input type="radio" name="textEditScope" value="all"> ${escapeHtml(tr('dtext.scopeAll'))}</label>
      </div>
      <p id="textEditCount" class="text-[11px] text-slate-500"></p>`;
    const find = body.querySelector('#textEditFind'), withEl = body.querySelector('#textEditWith');
    const targets = () => (body.querySelector('input[name="textEditScope"]:checked').value === 'all' ? state.docs : [doc]);
    const count = () => {
      const f = find.value.normalize('NFC');
      if (!f) { body.querySelector('#textEditCount').textContent = ''; next.disabled = true; return; }
      const hits = targets().map(d => d.text.split(f).length - 1).filter(n => n > 0);
      body.querySelector('#textEditCount').textContent = tr('dtext.count', { n: hits.reduce((a, b) => a + b, 0), d: hits.length });
      next.disabled = !hits.length || f === withEl.value.normalize('NFC');
    };
    body.oninput = count; body.onchange = count; // one handler each: the body is reused every time the dialog opens
    count();
    next.onclick = () => reviewEdits(targets().map(d => ({ doc: d, text: replaceAllIn(d.text, find.value, withEl.value) })));
    setTimeout(() => find.focus(), 0);
  } else {
    body.innerHTML = `${help}
      ${doc.kind === 'csv' ? `<p class="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded px-2 py-1">${escapeHtml(tr('dtext.csvHelp'))}</p>` : ''}
      <textarea id="textEditArea" rows="18" spellcheck="false" class="w-full text-sm leading-relaxed border border-slate-300 rounded-lg px-3 py-2 resize-y focus:outline-none focus:border-teal-500">${escapeHtml(doc.text)}</textarea>`;
    const area = body.querySelector('#textEditArea');
    body.oninput = null; body.onchange = null;
    next.disabled = false;
    next.onclick = () => reviewEdits([{ doc, text: area.value.replace(/\r\n?/g, '\n').normalize('NFC') }]);
  }
  modal.classList.remove('hidden');
  modal.dataset.dirty = '';
}
async function reviewEdits(edits) {
  let plans;
  try { plans = planEdits(edits); } catch (e) { await showNotice(e.message); return; }
  if (!plans.length) { showToast(tr('dtext.nothing')); return; }
  const modal = document.getElementById('textEditModal');
  modal.dataset.dirty = ''; // closing it is not discarding: the edit goes on to the review
  modal.classList.add('hidden');
  openRevisionDialog(plans, { edit: true });
}

// ---- Downloading a document's text (e.g. to keep the corrected version as the new source file) ----
function docFileStem(doc) {
  return (doc.name || 'document').replace(/\.[^.]+$/, '').replace(/[\\/:*?"<>|]+/g, '_') || 'document';
}
async function downloadDocText(kind) {
  const doc = docById(state.activeDocId);
  if (!doc) return;
  const stem = `${docFileStem(doc)}_${new Date().toISOString().slice(0, 10)}`;
  if (kind === 'txt') {
    downloadBlob(new Blob([doc.text + '\n'], { type: 'text/plain;charset=utf-8' }), `${stem}.txt`);
  } else if (kind === 'csv') {
    // one row per answer: who, which question, the text (the columns not chosen at import were never kept)
    const rows = doc.blocks.map(b => {
      // the block label is "participant · question": the participant comes from the speaker tag (a label or a question
      // may itself contain " · "), the question is what follows it
      const label = b.label || '';
      const who = participantLabels(participantsForRange(doc.id, b.s, b.e));
      const cut = label.indexOf(' · ');
      const question = who && label.startsWith(`${who} · `) ? label.slice(who.length + 3) : cut >= 0 ? label.slice(cut + 3) : '';
      return [who || label.split(' · ')[0], question, doc.text.slice(b.s, b.e)];
    });
    downloadBlob(new Blob([rowsToCsv([tr('dtext.csvId'), tr('dtext.csvQuestion'), tr('dtext.csvText')], rows)], { type: 'text/csv;charset=utf-8' }), `${stem}.csv`);
  } else {
    if (typeof docx === 'undefined') { await showNotice(tr('err.docxLib')); return; }
    const d = new docx.Document({ sections: [{ children: doc.text.split('\n').map(l => new docx.Paragraph({ text: l })) }] });
    downloadBlob(await docx.Packer.toBlob(d), `${stem}.docx`);
  }
  // the text leaves the app: noted in the record, as other exports are
  await recordLog({ category: 'system', ak: 'log.textDownloaded', ap: { doc: doc.name, kind: kind.toUpperCase() } });
}

function setupRevisionEvents() {
  const input = document.getElementById('reviseInput');
  const btn = document.getElementById('docTextBtn'), menu = document.getElementById('docTextMenu');
  btn.onclick = (e) => {
    e.stopPropagation();
    const csv = docById(state.activeDocId)?.kind === 'csv';
    menu.querySelectorAll('.dtext-csv').forEach(x => x.classList.toggle('hidden', !csv));
    menu.querySelectorAll('.dtext-notcsv').forEach(x => x.classList.toggle('hidden', csv));
    menu.classList.toggle('hidden');
  };
  document.addEventListener('click', () => menu.classList.add('hidden'));
  delegateActions(menu, {
    'dtext-replace': () => { menu.classList.add('hidden'); openTextEdit('replace'); },
    'dtext-edit': () => { menu.classList.add('hidden'); openTextEdit('edit'); },
    'dtext-file': () => { menu.classList.add('hidden'); input.click(); },
    'dtext-txt': () => { menu.classList.add('hidden'); return downloadDocText('txt'); },
    'dtext-docx': () => { menu.classList.add('hidden'); return downloadDocText('docx'); },
    'dtext-csv': () => { menu.classList.add('hidden'); return downloadDocText('csv'); }
  });
  input.onchange = async () => { const f = input.files[0]; input.value = ''; await startRevision(f); };
}
