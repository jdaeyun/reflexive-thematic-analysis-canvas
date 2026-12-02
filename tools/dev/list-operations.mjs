// Lists every place in app/js that changes project data, grouped by the handler or function that does it.
// Reads the code only (TypeScript parser, no browser). Writes docs/operations-inventory.md (generated: do not edit by hand).
//   node tools/dev/list-operations.mjs            write the file          (npm run inventory)
//   node tools/dev/list-operations.mjs --check    exit 1 when the file is out of date (nothing written)
// Ported from Meta-Ethnography Canvas (tools/dev/list-operations.mjs) and adapted to this app's helpers.
//   node tools/dev/list-operations.mjs --rules    exit 1 when a unit breaks the save rules and is not in ALLOWED below
// A "unit" is the innermost event handler (onclick / addEventListener / bindPendingCommit …) around a call, or else the
// innermost named function. A unit is listed when it writes (saveChange / dbCommit, or directly: dbPut / saveMeta /
// dbReplaceProject), logs (recordLog, or an entry { category, ak } it builds) or records an Undo step (pushUndo).
// The flags are read from the shape of the code: they point at places to look at, they do not prove a bug.
// npm test runs --rules and --check (tests/inventory.test.cjs): a flagged unit must be in ALLOWED, with its reason.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ts = require('typescript');
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const outFile = path.join(root, 'docs/operations-inventory.md');
// In load order (ta_canvas.html); prefs / messages / i18n write nothing
const FILES = ['core.js', 'importers.js', 'coding.js', 'revise.js', 'themes.js', 'thematic-map.js', 'audit.js', 'journal.js', 'export.js', 'refi-qda.js', 'app.js'];

const WRITE_FNS = new Set(['saveChange', 'dbCommit', 'dbPut', 'dbReplaceProject', 'saveMeta']);
const DIRECT_FNS = new Set(['dbPut', 'saveMeta']); // a write outside saveChange (one record, no entry)
const TRACKED = new Set([...WRITE_FNS, 'recordLog', 'pushUndo', 'commitUndo', 'flushAllPendingSaves']);
// The helpers themselves (their own bodies are not operations)
const HELPERS = new Set([...TRACKED, 'logEntry', 'performUndo', 'repairReferences', 'saveSoon', 'bindPendingCommit', 'initDB', 'dbGetAll']);
// Units that break a rule on purpose, each with its reason (ARCHITECTURE.md §6). Key: 'file name [trigger]' → flags allowed.
const TEXT_FIELD = 'a text field: the typed text is set in memory first, so a re-render right after shows it';
const WHOLE = 'a whole-project write (dbReplaceProject, one transaction); memory is put back if it fails';
const ALLOWED = {
  'importers.js ensureParticipant': { flags: ['no-log'], why: 'a participant made as part of an import or of tagging, which logs the entry' },
  'coding.js clearParticipantInSelection': { flags: ['no-log'], why: 'speaker bookkeeping (like tagging on import), not an interpretive change' },
  'coding.js renderSegmentPanel bindPendingCommit(memo)': { flags: ['mutate-first', 'no-log'], why: TEXT_FIELD + '; memos are the researcher\'s own writing, not logged' },
  'coding.js setupCodingEvents bindPendingCommit(docNote)': { flags: ['mutate-first'], why: TEXT_FIELD },
  'revise.js applyRevision': { flags: ['mutate-first'], why: WHOLE },
  'themes.js bindThemeCards bindPendingCommit(nameEl)': { flags: ['mutate-first'], why: TEXT_FIELD },
  'themes.js bindThemeCards bindPendingCommit(box)': { flags: ['mutate-first'], why: TEXT_FIELD },
  'themes.js moveTheme': { flags: ['no-log'], why: 'the order of themes on the board is layout' },
  "thematic-map.js renderThemeMap svgEl on 'pointerup'": { flags: ['no-log'], why: 'positions on the map are layout; the drag moves the boxes in memory as it goes' },
  "thematic-map.js setupMapEvents document.getElementById('mapResetBtn').onclick": { flags: ['no-log'], why: 'positions on the map are layout' },
  'journal.js save': { flags: ['split-write'], why: 'two branches (a reason on an entry, or a journal entry), one write each' },
  'export.js bindMetaText bindPendingCommit(box)': { flags: ['mutate-first'], why: TEXT_FIELD },
  'export.js renderNarrativeEditor saveSoon(`narr.${t.id}`)': { flags: ['direct-write', 'no-log'], why: 'a draft saved while typing; the commit (bindPendingCommit) logs it' },
  'export.js renderNarrativeEditor bindPendingCommit(ta)': { flags: ['mutate-first'], why: TEXT_FIELD },
  'refi-qda.js importQdpx': { flags: ['mutate-first'], why: 'the import is built inside `state` (it looks up what it added as it goes), stored in one saveChange; memory is put back if that fails' },
  'app.js checkProjectIntegrity': { flags: ['mutate-first'], why: 'the start-up repair, written as a whole project (dbReplaceProject); if that fails, the next start repairs again' },
  'app.js restoreProject': { flags: ['mutate-first'], why: WHOLE },
  'app.js resetProject': { flags: ['mutate-first', 'no-log'], why: 'empties the whole project (dbReplaceProject) and then memory; the record goes with everything else' }
};
const EVENT_PROP = /^on[a-z]+$/;
const BIND_FNS = new Set(['bindPendingCommit', 'saveSoon']);
const PROJECT_STORES = /^(docs|segments|ptags|codes|themes|participants|meta)$/;

const callName = n => ts.isIdentifier(n.expression) ? n.expression.text
  : ts.isPropertyAccessExpression(n.expression) ? n.expression.name.text : '';
const short = (s, n = 70) => { s = String(s).replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1) + '…' : s; };
const strOf = (sf, n) => {
  if (!n) return '';
  if (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n)) return n.text;
  if (ts.isTemplateExpression(n)) return n.head.text + n.templateSpans.map(s => '…' + s.literal.text).join('');
  return n.getText(sf);
};
const propOf = (obj, name) => {
  if (!obj || !ts.isObjectLiteralExpression(obj)) return null;
  const p = obj.properties.find(q => q.name && q.name.getText() === name);
  return p && ts.isPropertyAssignment(p) ? p.initializer : p ? p.name : null;
};
// The stores an ops argument names: { store: 'x' } literals and putOps('x', …) / delOps('x', …)
function storesOf(sf, n) {
  const out = new Set();
  const walk = x => {
    if (ts.isObjectLiteralExpression(x)) { const st = propOf(x, 'store'); if (st && (ts.isStringLiteral(st) || ts.isNoSubstitutionTemplateLiteral(st))) out.add(st.text); }
    if (ts.isCallExpression(x) && ['putOps', 'delOps'].includes(callName(x)) && x.arguments[0] && ts.isStringLiteral(x.arguments[0])) out.add(x.arguments[0].text);
    ts.forEachChild(x, walk);
  };
  if (n) walk(n);
  return [...out];
}
// Variables whose content an ops argument stores: put: v, put: { ...v }
function putTargets(n) {
  const out = new Set();
  const walk = x => {
    if (ts.isPropertyAssignment(x) && x.name.getText() === 'put') {
      if (ts.isIdentifier(x.initializer)) out.add(x.initializer.text);
      if (ts.isObjectLiteralExpression(x.initializer)) x.initializer.properties.forEach(p => { if (ts.isSpreadAssignment(p) && ts.isIdentifier(p.expression)) out.add(p.expression.text); });
    }
    ts.forEachChild(x, walk);
  };
  walk(n);
  return out;
}
function namedFunction(fn) {
  if ((ts.isFunctionDeclaration(fn) || ts.isMethodDeclaration(fn)) && fn.name) return fn.name.getText();
  const p = fn.parent;
  if (p && ts.isVariableDeclaration(p) && ts.isIdentifier(p.name)) return p.name.text;
  return null;
}
// The trigger a function node is, or null: '<target>.onclick', '<target> on change', 'bindPendingCommit(<el>)' …
function handlerLabel(sf, fn) {
  const p = fn.parent;
  if (!p) return null;
  if (ts.isBinaryExpression(p) && p.right === fn && ts.isPropertyAccessExpression(p.left) && EVENT_PROP.test(p.left.name.text)) {
    return `${short(p.left.expression.getText(sf), 48)}.${p.left.name.text}`;
  }
  if (ts.isCallExpression(p) && callName(p) === 'addEventListener' && p.arguments[1] === fn) {
    const target = ts.isPropertyAccessExpression(p.expression) ? short(p.expression.expression.getText(sf), 48) : '';
    return `${target} on '${strOf(sf, p.arguments[0])}'`;
  }
  if (ts.isCallExpression(p) && BIND_FNS.has(callName(p)) && p.arguments.includes(fn)) return `${callName(p)}(${short(p.arguments[0].getText(sf), 40)})`;
  return null;
}
function ownerOf(sf, node) {
  let f = node.parent;
  while (f) {
    if (ts.isFunctionLike(f)) {
      const h = handlerLabel(sf, f);
      if (h) return { node: f, trigger: h };
      if (namedFunction(f)) return { node: f, trigger: null };
    }
    f = f.parent;
  }
  return { node: null, trigger: null };
}
function enclosingNamed(node) {
  let f = node && node.parent;
  while (f) { if (ts.isFunctionLike(f) && namedFunction(f)) return namedFunction(f); f = f.parent; }
  return null;
}

const units = new Map();
const topFns = new Map();
for (const file of FILES) {
  const src = fs.readFileSync(path.join(root, 'app/js', file), 'utf8');
  const sf = ts.createSourceFile(file, src, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
  sf.statements.forEach(s => { if (ts.isFunctionDeclaration(s) && s.name) topFns.set(s.name.text, file); });
  const keyOf = node => { const o = ownerOf(sf, node); return { o, key: file + ':' + (o.node ? o.node.getStart(sf) : 'top') }; };
  const unit = node => {
    const { o, key } = keyOf(node);
    if (!units.has(key)) {
      const own = o.node && !o.trigger ? namedFunction(o.node) : null;
      units.set(key, {
        file, key, line: sf.getLineAndCharacterOfPosition((o.node || node).getStart(sf)).line + 1,
        name: own || (o.node ? enclosingNamed(o.node) : null) || '(top level)', own, trigger: o.trigger,
        writes: new Map(), logs: [], undo: [], putVars: new Set(), assigned: new Set(), stateMut: new Set(), calls: new Set(), tx: 0, direct: false
      });
    }
    return units.get(key);
  };
  const pending = {}, pendingMut = {}, pendingAssign = {}, pendingLogs = {}, pendingFresh = {};
  const visit = node => {
    if (ts.isCallExpression(node)) {
      const name = callName(node);
      if (TRACKED.has(name) && ts.isIdentifier(node.expression)) {
        const owner = enclosingNamed(node);
        if (!(file === 'core.js' && HELPERS.has(owner))) {
          const u = unit(node);
          const a0 = node.arguments[0];
          if (WRITE_FNS.has(name)) {
            u.tx++;
            if (DIRECT_FNS.has(name)) u.direct = true;
            let what = name;
            if (name === 'dbPut') what = `dbPut(${strOf(sf, a0)})`;
            if (name === 'saveChange' || name === 'dbCommit') what = `${name}(${storesOf(sf, a0).join(', ') || (a0 ? '…' : '')})`;
            u.writes.set(what, (u.writes.get(what) || 0) + 1);
            if (name === 'dbPut' && node.arguments[1] && ts.isIdentifier(node.arguments[1])) u.putVars.add(node.arguments[1].text);
            if (a0) putTargets(a0).forEach(v => u.putVars.add(v));
          } else if (name === 'recordLog') {
            u.tx++;
          } else if (name === 'pushUndo') {
            const label = a0 && ts.isArrayLiteralExpression(a0) ? strOf(sf, a0.elements[0]) : 'undo';
            u.undo.push(label);
          }
        }
      } else if (ts.isIdentifier(node.expression)) {
        const { key } = keyOf(node);
        (pending[key] = pending[key] || []).push(node.expression.text);
      }
      if (ts.isPropertyAccessExpression(node.expression) && ['push', 'splice', 'unshift', 'sort', 'pop', 'shift'].includes(node.expression.name.text)) {
        const t = node.expression.expression.getText(sf);
        if (/^state\.(docs|segments|ptags|codes|themes|participants|logs)$/.test(t)) {
          const { key } = keyOf(node);
          (pendingMut[key] = pendingMut[key] || []).push(`${t.slice(6)}.${node.expression.name.text}()`);
        }
      }
    }
    // const x = { … }: a copy made here; setting its fields before storing it changes nothing in `state`
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.initializer && ts.isObjectLiteralExpression(node.initializer)) {
      const { key } = keyOf(node);
      (pendingFresh[key] = pendingFresh[key] || []).push(node.name.text);
    }
    if (ts.isObjectLiteralExpression(node) && propOf(node, 'category') && propOf(node, 'ak') !== null) {
      const { o, key } = keyOf(node);
      const owner = o.node ? namedFunction(o.node) : null;
      if (!(file === 'core.js' && HELPERS.has(owner))) {
        const ak = propOf(node, 'ak'), cat = propOf(node, 'category');
        (pendingLogs[key] = pendingLogs[key] || []).push({ ak: ak ? strOf(sf, ak) : '', category: cat ? strOf(sf, cat) : '' });
      }
    }
    if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.EqualsToken) {
      const t = node.left.getText(sf);
      const { key } = keyOf(node);
      if (/^state\.(docs|segments|ptags|codes|themes|participants|logs|meta)\b/.test(t)) (pendingMut[key] = pendingMut[key] || []).push(short(t.slice(6), 32) + ' =');
      else if (/^[A-Za-z_$][\w$]*[.[]/.test(t)) (pendingAssign[key] = pendingAssign[key] || []).push(t.split(/[.[]/)[0]);
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  for (const [key, u] of units) {
    if (u.file !== file) continue;
    (pending[key] || []).forEach(n => u.calls.add(n));
    (pendingLogs[key] || []).forEach(l => u.logs.push(l));
    (pendingMut[key] || []).forEach(m => u.stateMut.add(m));
    const fresh = new Set(pendingFresh[key] || []);
    (pendingAssign[key] || []).forEach(v => { if (u.putVars.has(v) && !fresh.has(v)) u.assigned.add(v); });
  }
}

const byName = new Map();
for (const u of units.values()) if (u.own && topFns.get(u.own) === u.file) byName.set(u.own, u);
for (const u of units.values()) if (u.own && !byName.has(u.own)) byName.set(u.file + '|' + u.own, u);
const resolve = (u, n) => byName.get(n) || byName.get(u.file + '|' + n);
const list = [...units.values()].filter(u => u.writes.size || u.logs.length || u.undo.length);
list.forEach(u => {
  u.via = [...u.calls].filter(n => { const v = n !== u.own && resolve(u, n); return v && v !== u && (v.writes.size || v.logs.length || v.undo.length); });
});
const reaches = (u, test, seen = new Set()) => {
  if (!u || seen.has(u.key)) return false;
  seen.add(u.key);
  if (test(u)) return true;
  return u.via.some(n => reaches(resolve(u, n), test, seen));
};

// ---- Flags (ARCHITECTURE.md, "Known gaps") ----
const FLAG_TEXT = {
  'split-write': 'more than one write in the unit (saveChange, recordLog, dbPut …): records and their entry can end up stored apart',
  'mutate-first': 'changes `state` (or a record it then stores) in memory before the write: if the browser refuses the write, memory and database differ',
  'direct-write': 'writes outside saveChange (dbPut / saveMeta): one record, no entry, not undoable',
  'no-log': 'writes project data and logs nothing, here or in a unit it calls: check whether the change is interpretive (draft saves, layout and bookkeeping are fine)',
  'no-key': 'a log entry without a message key (`ak`): its text is not shown in the chosen language'
};
const projectWriteOf = u => [...u.writes.keys()].some(k => /^(saveMeta|dbReplaceProject)/.test(k) || [...k.matchAll(/[a-z]+/g)].some(m => PROJECT_STORES.test(m[0])));
const flagsOf = u => {
  const f = [];
  const projectWrite = projectWriteOf(u);
  if (u.tx > 1) f.push('split-write');
  if (projectWrite && (u.assigned.size || u.stateMut.size)) f.push('mutate-first');
  if (u.direct) f.push('direct-write');
  if (projectWrite && !u.logs.length && !reaches(u, x => x.logs.length > 0)) f.push('no-log');
  if (u.logs.some(l => !l.ak)) f.push('no-key');
  return f;
};
const unitKey = u => `${u.file} ${u.name}${u.trigger ? ' ' + u.trigger : ''}`;

// ---- Markdown ----
const esc = s => String(s).replace(/\|/g, '\\|').replace(/`/g, "'");
const lines = [];
lines.push('# Operations inventory (generated)');
lines.push('');
lines.push('Generated by `node tools/dev/list-operations.mjs` (`npm run inventory`) from the code in `app/js/`. Do not edit by hand:');
lines.push('re-run it after a change (`-- --check` reports whether this file is out of date). Columns and flags: ARCHITECTURE.md §8.');
lines.push('Every change is stored through `saveChange(ops, entries)` (records and log entries in one transaction), except the');
lines.push('exceptions listed below.');
lines.push('');
const flagCount = {};
list.forEach(u => flagsOf(u).forEach(fl => { flagCount[fl] = (flagCount[fl] || 0) + 1; }));
const undoCount = list.filter(u => u.undo.length || u.via.some(n => resolve(u, n).undo.length)).length;
lines.push(`**${list.length} units** that write, log or record an Undo step; ${undoCount} of them record an Undo step (themselves or through a function they call).`);
lines.push('');
lines.push('| Flag | Units | Meaning |');
lines.push('|---|---|---|');
Object.keys(FLAG_TEXT).forEach(k => lines.push(`| \`${k}\` | ${flagCount[k] || 0} | ${FLAG_TEXT[k]} |`));
lines.push('');
lines.push(`Every flag is an exception allowed on purpose (\`ALLOWED\` in the script; \`--rules\`, run by npm test, fails on any other):`);
lines.push('');
lines.push('| Unit | Flags | Why |');
lines.push('|---|---|---|');
Object.entries(ALLOWED).forEach(([k, v]) => lines.push(`| \`${esc(k)}\` | ${v.flags.map(fl => '`' + fl + '`').join(' ')} | ${esc(v.why)} |`));
lines.push('');
for (const file of FILES) {
  const us = list.filter(u => u.file === file).sort((a, b) => a.line - b.line);
  if (!us.length) continue;
  lines.push(`## app/js/${file} (${us.length})`);
  lines.push('');
  lines.push('| Line | In | Trigger | Writes | Log entries (category · key) | Undo | Calls | Flags |');
  lines.push('|---|---|---|---|---|---|---|---|');
  us.forEach(u => {
    const writes = [...u.writes].map(([k, n]) => n > 1 ? `${k}×${n}` : k).join(', ');
    const logs = u.logs.map(l => `${l.category || '—'} · ${l.ak ? '`' + esc(l.ak) + '`' : '—'}`).join('<br>');
    const viaUndo = u.undo.length ? [] : u.via.filter(n => resolve(u, n).undo.length);
    const undo = u.undo.length ? [...new Set(u.undo)].join(', ') : viaUndo.length ? `via ${viaUndo.join(', ')}` : '';
    lines.push(`| ${u.line} | \`${u.name}\` | ${u.trigger ? '`' + esc(u.trigger) + '`' : ''} | ${esc(writes)} | ${logs} | ${esc(undo)} | ${esc(u.via.join(', '))} | ${flagsOf(u).map(fl => '`' + fl + '`').join(' ')} |`);
  });
  lines.push('');
}
const out = lines.join('\n') + '\n';
if (process.argv.includes('--rules')) {
  const bad = [], seen = new Set();
  for (const u of list) {
    const key = unitKey(u), allowed = ALLOWED[key]?.flags || [];
    seen.add(key);
    for (const fl of flagsOf(u)) if (fl !== 'no-key' ? !allowed.includes(fl) : true) bad.push(`${key} (line ${u.line}): ${fl} — ${FLAG_TEXT[fl]}`);
  }
  for (const k of Object.keys(ALLOWED)) if (!seen.has(k)) bad.push(`ALLOWED names a unit that no longer exists: ${k}`);
  for (const [k, v] of Object.entries(ALLOWED)) {
    const u = list.find(x => unitKey(x) === k);
    if (u) for (const fl of v.flags) if (!flagsOf(u).includes(fl)) bad.push(`ALLOWED lets ${k} do ${fl}, which it no longer does: remove it`);
  }
  if (bad.length) { console.error('Save rules (ARCHITECTURE.md §6, §12):\n' + bad.map(b => '  ' + b).join('\n')); process.exit(1); }
  console.log(`save rules kept: ${list.length} units, ${Object.keys(ALLOWED).length} allowed exceptions`);
  process.exit(0);
}
if (process.argv.includes('--check')) {
  const cur = fs.existsSync(outFile) ? fs.readFileSync(outFile, 'utf8') : '';
  if (cur !== out) { console.error('docs/operations-inventory.md is out of date: run npm run inventory'); process.exit(1); }
  console.log('docs/operations-inventory.md is up to date');
} else {
  fs.mkdirSync(path.dirname(outFile), { recursive: true });
  fs.writeFileSync(outFile, out);
  console.log(`wrote ${path.relative(root, outFile)}: ${list.length} units`, flagCount);
}
