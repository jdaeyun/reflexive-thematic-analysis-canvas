# Architecture of Reflexive Thematic Analysis Canvas

A map of how the app is built: what each file owns, what the data looks like, how a change travels from a click to
IndexedDB and the analysis record, where the code does not yet follow the rules it is moving towards, and the plan for
getting there. For the short form of the rules see `CLAUDE.md`; §12 here states each rule in full. For the list of every
place that writes, logs or records an Undo step see [`docs/operations-inventory.md`](docs/operations-inventory.md),
generated from the code by `npm run inventory`.

Modelled on the ARCHITECTURE.md of Meta-Ethnography Canvas (ME), from which this app was derived. Where ME has settled a
convention (one save path, pure operations, `data-action`, integrity checks, a project format), the plan in §9 ports it
rather than inventing a second one. Written for v0.10.0 and updated at each stage of §9; numbers come from `npm run inventory`.

---

## 1. The app in one paragraph

A single page (`ta_canvas.html`) with four tabs: **1 Familiarise & Code** (documents, speakers, coding, full-text search,
extract details), **2 Themes** (code pool, theme board with review and definition, thematic map), **3 Record & Journal**
(the analysis record and the reflexive journal) and **4 Writing up** (analytic narrative first, then supporting tables;
copy, Markdown, CSV, .docx, REFI-QDA). A journal drawer (Ctrl/⌘+J) opens over any tab. Project setup, CSV columns, code
editing, splitting a code, participants, structure snapshots, reconnecting texts and replacing a document with a corrected
version are dialogs. Everything runs in the browser: IndexedDB is the only storage, there is no server and no build step,
and it works from `file://`.

## 2. Layers

Today:

```
 ┌────────────────────────────────────────────────────────────────────────────────────────────┐
 │ ta_canvas.html   markup of the 4 tabs, the journal drawer and the dialogs                   │
 └────────────────────────────────────────────────────────────────────────────────────────────┘
 ┌──────────── feature files: views that only draw, and the actions their buttons run ─────────┐
 │ coding.js  revise.js  themes.js  thematic-map.js  audit.js  journal.js  export.js (reads)   │
 │ importers.js  refi-qda.js  app.js                                                            │
 │   render…()  builds HTML from `state`; buttons carry data-action="…" (no handlers attached)  │
 │   actions    one listener per view root (delegateActions) → THEME_ACTIONS, CODING_ACTIONS …  │
 │   handler    builds changed copies → saveChange(ops, entries) (one transaction) → re-render  │
 └───────────────▲────────────────────────────────────────────────────────────────────────────┘
                 │ uses
 ┌───────────────┴──────────────────────────────┐  ┌──────────────────────────────────────────┐
 │ core.js                                       │  │ logic.js  (pure, tested in Node)          │
 │ `state`, saveChange → dbCommit (one tx),      │  │ no DOM, no `state`, no IndexedDB, no tr() │
 │ dbReplaceProject, logEntry / recordLog,       │  │ checkInvariants, applyOps, undoOps,       │
 │ undo (pushUndo / commitUndo / performUndo),   │  │ referenceRepairOps, structureSnapshot,    │
 │ bindPendingCommit / saveSoon, lookups,        │  │ theme membership, text diff + offset /    │
 │ repairReferences                              │  │ speaker mapping, textToDoc, sanitising    │
 └───────────────┬──────────────────────────────┘  └──────────────────────────────────────────┘
                 │                                   prefs.js · messages-en/ja.js · i18n.js
 ┌───────────────┴────────────────────────────────────────────────────────────────────────────┐
 │ IndexedDB  ReflexiveThematicAnalysisCanvasDB                                                 │
 │ docs · segments · ptags · codes · themes · participants · logs · meta ('project')            │
 └────────────────────────────────────────────────────────────────────────────────────────────┘
```

Logic that can be decided without the page lives in the pure `logic.js` (stage 2); every change goes through one save path,
`saveChange(ops, entries)` (core.js, stage 3: the records and their log entries in one transaction, `state` follows only
once stored). Views only draw (stage 4): buttons and selects that do something carry `data-action`, run by one listener
per view; questions and notices use the app's own dialog (`askConfirm` / `showNotice`).

All files are classic `<script>`s sharing one global scope (so `file://` works). Load order (ta_canvas.html): `version.js`,
`prefs.js`, `messages-en.js`, `messages-ja.js`, `i18n.js`, `logic.js`, `core.js`, `importers.js`, `coding.js`, `revise.js`,
`themes.js`, `thematic-map.js`, `audit.js`, `journal.js`, `export.js`, `refi-qda.js`, `app.js`. Any file may call any
function at run time; top-level code only calls files loaded before it.

## 3. Files

| File | Size | Owns | Main entry points |
|---|---|---|---|
| `prefs.js` | <1 KB | per-browser display preferences (never throws when storage is blocked) | `lsGet`, `lsSet`, `lsRemove` |
| `messages-en.js` / `messages-ja.js` | 44 / 55 KB | every interface string, same keys in both (test) | `I18N.en`, `I18N.ja` |
| `i18n.js` | 3 KB | language choice and lookup | `tr`, `applyI18n`, `setLanguage`, `LANG`, `localeOf` |
| `logic.js` | 21 KB | everything that can be decided without the page (unit- and scenario-tested in Node) | `checkInvariants`, `segmentsForThemeOf` / `codesForThemeOf` / `themeOwnSegmentIdsOf` / `setAsideSegmentsForThemeOf`, `textEditScript`, `offsetMapper`, `mapSpeakerRanges`, `changedFragments`, `textToDoc`, `textFingerprint`, `undoMergeItem`, `sanitizeProjectData`, `defaultMeta`, `THEME_STATUS_IDS`, `SAFE_ID`, `HEX_COLOR` |
| `core.js` | 28 KB | IndexedDB, `state`, lookups and indexes, the record, undo, text-field commits, repair | `initDB`, `saveChange` / `dbCommit` / `logEntry`, `dbPut` (drafts), `dbReplaceProject`, `recordLog`, `pushUndo` / `commitUndo` / `performUndo`, `bindPendingCommit`, `saveSoon`, `flushAllPendingSaves`, `segmentsForTheme` (= `…Of(state, …)`), `coverage`, `participantsForRange`, `repairReferences` |
| `importers.js` | 16 KB | reading files into fixed text and blocks | `readPlainText`, `importFiles`, `addDocument`, `openCsvImportDialog` (`buildOnly`), `parseDocBinary` |
| `coding.js` | 61 KB | Tab 1: documents, participants and speaker tags, viewer, selection, code list, extract panel, search, extract ranges, splitting codes, extract filter | `renderViewer`, `applyCodeToRange`, `deleteSegment`, `resizeSegment`, `tagParticipant`, `openCodeEditor`, `openSplitDialog`, `setExtractFilter` |
| `revise.js` | 23 KB | correcting a document's text: find and replace (one or every document), editing it, or a corrected file; one review for all; downloading the text (the diff and mapping are in logic.js) | `planRevision`, `applyRevisions` (several documents as one change), `startRevision`, `openTextEdit`, `planEdits`, `blocksAfterEdit`, `openRevisionDialog(plans)`, `downloadDocText` |
| `themes.js` | 27 KB | Tab 2 board: pool, theme cards, status / review / definition, leaving extracts out | `renderThemesView`, `renderThemeBoard`, `createTheme`, `addCodeToTheme`, `setAsideExtract`, `putBackExtract`, `deleteTheme`, `moveTheme` |
| `thematic-map.js` | 15 KB | Tab 2 map: positions, named links, SVG / PNG | `renderThemeMap`, `buildMapSvg`, `openLinkEditor` |
| `audit.js` | 9 KB | Tab 3: the record and the journal list | `renderAuditView`, `logAction`, `logDetail`, `addJournalEntry` |
| `journal.js` | 18 KB | the journal drawer, decision prompts, context capture, structure snapshots | `openJournal`, `promptNote`, `takeSnapshot`, `openSnapshot` |
| `export.js` | 32 KB | Tab 4: narrative editor, table specs, renderers (HTML, Markdown, CSV, .docx) | `getTableSpec`, `renderExportView`, `renderNarrativeEditor`, `downloadDocx` |
| `refi-qda.js` | 29 KB | REFI-QDA .qdpx export / import (own zip writer / reader) | `buildQdpx`, `downloadQdpx`, `importQdpx`, `zipEntries` |
| `app.js` | 30 KB | start-up, tabs, project setup, backup / restore / reset, backup without texts, the integrity check, dialogs, other-tab warning | `DOMContentLoaded` (→ `window.taReady`), `switchTab`, `renderAll`, `checkProjectIntegrity`, `backupProject`, `backupWithoutTexts`, `restoreProject`, `reconnectTexts`, `resetProject` |

## 4. Data

### 4.1 Stores and records

| Store | Key | One record is | Notes |
|---|---|---|---|
| `docs` | `id` | an imported document | `text` fixed at import (only `applyRevision` changes it), `blocks` (lines / answers), `defaultParticipantId`, `note` |
| `segments` | `id` | a coded extract | `docId`, `s`, `e` (offsets in `doc.text`), `text` (copy of that slice), `codeIds[]`, `memo`, `key` |
| `ptags` | `id` | a speaker range | `docId`, `s`, `e`, `participantId`; one participant per character |
| `codes` | `id` | a code | `name`, `description`, `color`, `themeIds[]` |
| `themes` | `id` | a theme or subtheme | `parentId`, `status`, `definition`, `reviewNote`, `narrative`, `excludedSegIds[]`, `mapX` / `mapY` |
| `participants` | `id` | a participant or interviewer | `label`, `role`, `attributes` |
| `logs` | `id` | an entry of the analysis record or the journal | message keys (`ak` / `ap`, `dk` / `dp`), `from`, `to`, `reason`, `ctx`, `snapshot`, `linkedLogId` |
| `meta` | `'project'` | the project-wide record | setup fields, `storyline`, `conclusions`, `mapLinks[]`, `lastBackupAt` |

### 4.2 How the records point at each other

```
 docs ◄──── segments.docId ──── segments.codeIds[] ──► codes ──── codes.themeIds[] ──► themes ◄── themes.parentId
  ▲  ▲          (s, e) are offsets in docs.text                                          │
  │  └──── ptags.docId ── ptags.participantId ──► participants                           ├── excludedSegIds[] ──► segments
  └──────── docs.defaultParticipantId ──────────► participants                           │
 meta.mapLinks[{from, to}] ──► themes                                                     │
 logs.linkedLogId ──► logs      logs.ctx (doc / extract / theme ids, kept as history)     │
```

Offsets are the backbone: every extract and speaker range points into the fixed text of its document. Text is NFC from
import on and never normalised afterwards; `.qdpx` positions are code points (converted at the boundary).
`repairReferences()` (core.js) removes what points at something gone (after undo, restore, a correction).
`checkInvariants(project)` (logic.js) checks the project's rules and returns the problems: offsets inside the fixed text,
an extract's text equal to its slice, one extract per exact range, an extract has codes and they exist, speaker ranges of a
document do not overlap and name existing participants, codes name existing themes, a subtheme's parent is a top-level
theme, statuses are known, `excludedSegIds` and map links name existing records. Logs keep ids as history and are not
checked.

### 4.3 Derived, not stored

- A theme's extracts: `segmentsForTheme()` (its codes' extracts minus `excludedSegIds`, plus its subthemes').
- Which participants a theme or code draws on: `coverage()`; prevalence is shown only when asked for.
- Who said an extract: `participantsForRange()` (speaker ranges, else the document's default participant).
- Write-up tables: `getTableSpec(id)`; the same spec feeds HTML, Markdown, CSV and Word.

### 4.4 In memory

`state` (core.js) holds the whole project (`docs`, `segments`, `ptags`, `codes`, `themes`, `participants`, `logs`, `meta`)
plus view state (`activeTab`, `activeDocId`, `pendingSel`, filters, `undoStack` …). Views read `state` directly. Cached
indexes (`byId`, the speaker-range index of `participantsForRange()`) are checked on use.

### 4.5 Format and compatibility

Backups carry `app: 'reflexive-thematic-analysis-canvas'` and `format: PROJECT_FORMAT` (logic.js; currently 1). Backups
made before the field existed (v0.10.x and earlier) say `schema: 1`, which is format 1; those from before the rename
(`thematic-analysis-canvas`) are accepted too. Restore first runs `upgradeProjectData()` (logic.js, pure): it refuses a
file that is not a backup and one made by a newer version (a later format), and brings an older format up step by step
(`FORMAT_STEPS`). Then the data go through `sanitizeProjectData()` (safe ids, colours, offsets).

**Changing the format.** When the shape of a stored record changes: raise `PROJECT_FORMAT`, add the step from the previous
format to `FORMAT_STEPS`, and add a fixture made by the release before the change to `tests/fixtures/` (`project-format-N.json`,
made with that release's own code, never by hand). The unit and browser tests restore every fixture and check the
project's rules. `tests/fixtures/project-format-1.json` was made with v0.10.0.

### 4.6 The demo (`?demo`)

`ta_canvas.html?demo` (or `demo.html`, for the offline edition where a query cannot be typed) opens the demo: a
fictional analysis of the practice data in `samples/tutorial`. `DEMO_MODE` (prefs.js) gives it its own IndexedDB
(`…DB_demo`, core.js) and prefixes every preference key (`demo:`), so the researcher's own project and settings are
never touched. On the first visit, and with *Start the demo again*, `startDemo()` (app.js) installs the demo backup in
the interface language (`app/demo/demo-{ja,en}.js`, loaded by a `<script>` only in demo mode) through
`upgradeProjectData` → `sanitizeProjectData` → `installProject`, like a restore. The demo files are generated by
`npm run demo` (tools/make-demo.cjs), which builds the analysis in the app from tools/demo-project.cjs (the same plan the
website's screenshots use): re-run it after changing that plan or the project format, never edit the files by hand.

## 5. Lifecycle

**Start-up** (`DOMContentLoaded`, app.js): apply the language → set up every view's events → `loadAll()` (all stores, meta)
→ ask for persistent storage → open the last tab → **check the project's rules** (`checkProjectIntegrity({ repair: true })`,
app.js: links to records that are gone and extract copies that no longer match their text are repaired, written in one
transaction and logged as `log.integrityRepaired`; anything else is reported) → open Project setup if the project is empty
→ `window.taReady = true` (the tests wait for it). The same check (report only, never blocking) runs before a backup.

**Drawing.** `switchTab(tab)` flushes pending text (`flushAllPendingSaves`) and calls the tab's render. After a change,
each handler re-renders the views it knows it changed (`renderViewer`, `renderCodebook`, `renderThemeBoard` …);
`renderAll()` redraws the open tab. A render that rebuilds editable fields flushes their pending commits first. The
viewer replaces only the lines whose HTML changed; long lists go through `setHtml()`.

## 6. How a change is stored

One save path. A handler builds **copies** of the records it changes and calls `saveChange(ops, entries)` (core.js):

```js
pushUndo(['undo.deleteTheme', { theme: t.name }], ['themes', 'codes', 'meta']);   // before a change Undo can reverse
const ops = [
  ...putOps('codes', changed.map(c => ({ ...c, themeIds: c.themeIds.filter(x => x !== t.id) }))),
  { store: 'themes', del: t.id }
];
const [entry] = await saveChange(ops, { category: 'themes', ak: 'log.themeDeleted', ap: { theme: t.name }, snapshot: takeSnapshot(ops) });
commitUndo();                                                                        // the Undo diff, taken after the change
renderThemesView();
```

- **Ops** are `{ store, put: record }` or `{ store, del: id }`; the project record is `{ store: 'meta', put: meta }`.
  `putOps(store, records)` / `delOps(store, ids)` build lists of them.
- `saveChange` builds the entries (`logEntry()`: id, time, researcher), writes the ops and the entries in **one IndexedDB
  transaction** (`dbCommit`), and only then applies them to `state` (`applyOps`, logic.js: a record already in memory keeps
  its object, its content is replaced). If the browser refuses the write, nothing changes, in memory or stored, and no Undo
  step is left (`commitUndo` drops a step that changed nothing). It returns the entries (for `promptNote`).
- An entry that describes the state **after** its own change (a structure snapshot) reads the projection:
  `takeSnapshot(ops)` = `structureSnapshot(projectAfter(state, ops))` (logic.js).
- `recordLog(entry)` is `saveChange([], entry)`: an entry with no records (exports, journal notes).
- Participants made by one batch (a CSV import, detected speakers) are built in memory (`participantBatch()`) and stored
  with the batch's own `saveChange`.
- Repair (`referenceRepairOps`) also merges two extracts on the same range, cuts overlapping speaker tags (the later one
  keeps its range) and clears a theme's parent that is gone, itself, a subtheme or part of a cycle: what Undo or a
  damaged backup can leave behind.
- **Exceptions, each listed with its reason in the inventory (§8)**: text fields set the typed text in memory first so a
  re-render right after shows it, then store it with `saveChange`; drafts written while typing (`saveSoon`, `dbPut` /
  `saveMeta`); map drags move boxes in memory as they go; the REFI-QDA import builds inside `state` and is stored in one
  `saveChange`, memory put back if that fails; whole-project writes (Restore, Reset, a correction, the start-up repair)
  build the new project in memory and write it with `dbReplaceProject()` (one transaction over every store), their entry
  included, putting memory back if it fails.
- **Text fields** commit through `bindPendingCommit(el, commitFn)`: the commit (save + entry) also runs on tab switch,
  re-render, undo, backup and page hide. Long texts write drafts while typing with `saveSoon(key, fn)`.

### Undo

`pushUndo(label, collections)` takes a snapshot of the named collections; `commitUndo()` turns it into a per-item diff once
the change is stored (`commitUndo({ keep: ids })` leaves records the step added in place on Undo: the entry that a journal
note was deleted). `performUndo()` works out on a copy the ops that put back only the items the change touched and are
still as it left them (`undoOps`, merging arrays of ids and keeping later work), adds `referenceRepairOps` for whatever
then points at something gone, and stores all of it with its `log.undid` entry in one `saveChange`. A correction for a
missed pseudonym clears the stack.

## 7. The analysis record

Entries are the `entries` of `saveChange` (or `recordLog` for an entry alone): `{ category, ak, ap, dk, dp, from, to, reason,
ctx, snapshot, linkedLogId }`. Text is
stored as message keys so the record shows in the chosen language. `category` groups entries in Tab 3 (`coding` = single
coding actions, hidden from the default view and Appendix A). The journal is the same store (`category: 'journal'`); a
deleted journal entry leaves `log.journalDeleted`. Log keys that quote data are listed in `QUOTING_LOGS` (stripped from a
backup without texts, corrected for a missed pseudonym).

## 8. Operations inventory

`docs/operations-inventory.md` is generated by `npm run inventory` (tools/dev/list-operations.mjs; `-- --check` reports
whether it is out of date). It parses `app/js/*.js` with the TypeScript parser and lists every **unit** (the innermost event
handler, or else the named function) that writes (`saveChange`, `dbCommit`; directly `dbPut`, `saveMeta`,
`dbReplaceProject`), logs (`recordLog`, or an entry `{ category, ak }` it builds) or records an Undo step (`pushUndo`).
Columns: line, the named function it is in, the trigger, what it writes (with the stores its ops name), its log entries
(category · key), its Undo label, the units it calls, and flags:

| Flag | Meaning |
|---|---|
| `split-write` | more than one write in the unit: records and their entry can end up stored apart |
| `mutate-first` | `state` (or a record it then stores) changed before the write |
| `direct-write` | a write outside `saveChange` (`dbPut` / `saveMeta`) |
| `no-log` | project data written with no entry here or in what it calls |
| `no-key` | an entry without a message key |

**Rules mode.** `node tools/dev/list-operations.mjs --rules` fails when a unit has a flag that is not in `ALLOWED` (in the
script, each with its reason), or when `ALLOWED` names a unit or a flag that is no longer there; `no-key` is never allowed.
`npm test` runs it, and `--check` (tests/inventory.test.cjs). The allowed exceptions (18 at stage 3) and their reasons are
printed at the top of the inventory: text fields, drafts, layout (theme order, map positions), speaker bookkeeping,
memos, the REFI-QDA import, whole-project writes. A new exception is a decision: add it with its reason, or change the code.

## 9. Refactoring plan

Four stages, each a pull request that keeps every test passing and can be released on its own.

| Stage | What | Behaviour | Status |
|---|---|---|---|
| 1 | This document, the operations inventory, `CLAUDE.md` as the short form; messages split into `messages-en.js` / `messages-ja.js`; design principles and "what it does not do" on the site | unchanged | done (v0.10.x) |
| 2 | `logic.js`: pure functions moved out of the views (text diff and offset mapping from revise.js, theme membership and coverage, the undo diff / merge, sanitising, `textToDoc`, `textFingerprint`), plus `checkInvariants(project)`: offsets inside the text, extract text equal to its slice, no overlapping speaker ranges, every id pointing at something that exists, `excludedSegIds` only on the theme's own extracts. Node unit tests and scenario tests (chains of steps with `checkInvariants` after each); the app runs the check at start-up and before a backup | unchanged (adds checks) | done: also fixed overlapping speaker ranges after a correction that spans two speakers (`mapSpeakerRanges`) and coding a range outside the text |
| 3 | One save path: `saveChange(ops, entries)` (core.js) writes copies and their entries in one transaction, then applies them to `state` (`applyOps`); Undo computed as ops on a copy (`undoOps`, `referenceRepairOps`) and stored the same way; structure snapshots read the state after the change (`projectAfter`); `npm test` runs the inventory in rules mode (flags only where listed with a reason) | same for the user; a refused write changes nothing and leaves no Undo step | done. Ops are built in the handlers (copies), not by separate `op…()` functions in logic.js: a handler's ops are short, and moving them would add a layer without a test that needs it |
| 4 | Views only draw: `data-action` and one listener per view (coding panel, theme board, map, record, write-up); browser dialogs (`alert` / `confirm` / `prompt`, 33 calls) replaced by the app's own dialog (`askConfirm`, `showNotice`; a deletion that Undo can reverse does not ask first but offers Undo in its message); `PROJECT_FORMAT` with `upgradeProjectData()` and a compatibility fixture; type check (`tsc` over JSDoc); tests in Chromium, Firefox and WebKit in CI | small visible changes (dialogs, Undo in the message after a deletion) | done (v0.11.0). Removing a document still asks: Undo lasts only until the page is closed |

## 10. Tests and what they guard

| Command | What it checks |
|---|---|
| `npm test` | all of the below (`node --test tests/*.test.cjs`) |
| tests/unit.test.cjs | logic.js function by function in Node: text import, fingerprint, diff and offset mapping, speaker ranges, merged changes, undo merge, `applyOps` / `undoOps` / `referenceRepairOps` / `projectAfter` / `structureSnapshot`, sanitising, theme membership, every rule of `checkInvariants`, and that logic.js uses nothing of the page |
| tests/scenario.test.cjs | 300 seeded random corrections of a coded document (replacements, insertions, deletions; Latin, Japanese, emoji): extracts and speaker ranges carried over, `checkInvariants` after each, unchanged extracts keep their text, order kept |
| tests/app.test.cjs | the app in Chromium over file:// (Playwright; `TA_BROWSER=firefox` / `webkit` and `TA_HTTP=1` for other engines over http): the app's own dialogs (no browser dialog may appear: the tests answer `#askModal`), buttons through data-action, the v0.10 fixture, undo, a change that cannot be stored (memory unchanged, no Undo step), the structure snapshot after a status change, restore (including a failed one), exports, text commits without blur, other tabs, dialogs, header widths, wording (small q), version text, message keys in both languages, theme membership, backups without texts, corrected versions (real .docx pairs in samples/revision), REFI-QDA, the start-up repair. **Every test ends with `checkInvariants(state)` = []** |
| tests/inventory.test.cjs | the save rules (`list-operations.mjs --rules`, §8) and that the inventory is up to date (`--check`: re-run `npm run inventory` after changing code that writes) |
| tests/typecheck.test.cjs | `npm run typecheck`: `tsc` over the app's scripts as one global scope (tsconfig.json, types/globals.d.ts). Not strict: it catches names that do not exist, wrong numbers of arguments and misspelt properties. Save-path types (`Op`, `EntryInput`) are in types/globals.d.ts |
| CI (.github/workflows/test.yml) | `npm test` (Chromium over file://), then tests/app.test.cjs in Firefox and in WebKit over http |

## 11. Known gaps (after stage 4)

- The allowed exceptions of §6 / §8 (text fields memory first, drafts, drags, the REFI-QDA import built inside `state`).
- Text fields and the theme cards' drop targets are still bound per render (they hold state of their own).
- The type check is not strict (no `null` checks, DOM elements typed loosely in types/globals.d.ts).
- Undo lasts until the page is closed (it is kept in memory only).

## 12. Working rules in full

The rules for changing the code, with their reasons. `CLAUDE.md` holds the short form of each and points here; when the two
seem to differ, this section is the full statement and `CLAUDE.md` should be corrected to match it.

### 12.1 Data model (IndexedDB `ReflexiveThematicAnalysisCanvasDB`)

Renamed from Thematic Analysis Canvas in the v0.1 beta: Restore still accepts backups whose `app` is
`thematic-analysis-canvas`. The old IndexedDB (`ThematicAnalysisCanvasDB`) is not migrated.

- `docs`: `{ id, name, kind, encoding, text, blocks: [{ s, e, label }], defaultParticipantId, note }`.
  `text` is fixed at import: everything else points at character offsets in it. The only way it changes is
  `applyRevision()` (revise.js, "Correct the text": find and replace, edit, or a corrected file, all through the same
  plan and review): it aligns old and new text (exact diff, lines then
  characters, `mergeNearbyChanges`), moves extracts and speaker tags with `offsetMapper()`, removes extracts whose text
  was deleted, records the reason (`log.docRevised`), and writes everything with `dbReplaceProject()`. Reason
  "pseudonym": the old wording is scrubbed from `QUOTING_LOGS` / journal context (and the researcher's own texts if
  chosen), never logged, and undo is cleared. Never edit `text` any other way.
- `segments` (coded extracts): `{ docId, s, e, text, codeIds[], memo, key }`. Segments may overlap.
  One segment per exact range; applying another code to the same range adds to `codeIds`.
- `ptags` (speaker layer): `{ docId, s, e, participantId }`. One participant per character: tagging cuts
  overlapping ranges. Untagged text falls back to `doc.defaultParticipantId`.
- `participants`: `{ label, role: 'participant'|'interviewer', attributes }`. Interviewers are excluded from
  counts (`countedParticipants()`, `coverage()`).
- `codes`: `{ name, description, color, themeIds[] }` (a code may sit in several themes).
- `themes`: `{ name, parentId, status: candidate|reviewed|defined|discarded, definition, reviewNote, order, narrative, excludedSegIds[] }`
  (`checkedExtracts` / `checkedDataset` may exist in older data; no longer shown or used).
  `excludedSegIds` = extracts the researcher left out of this theme although they carry its codes (a theme is not a box of
  codes): `segmentsForTheme()` / `themeOwnSegmentIds()` apply it, so every list, count and export follows. Not representable in .qdpx.
  `narrative` = the phase 6 analytic write-up for the theme; `mapX`/`mapY` = position on the thematic map (layout only).
- `meta` (project setup): `{ name, question, approach: 'reflexive', theory, orientInductive, orientLatent, orientNote, dataPrep,
  storyline (overview), conclusions (general discussion), mapLinks: [{ id, from, to, label }], lastBackupAt }`.
- `logs`: the analysis record (formerly "audit trail"; internal names keep `audit`) and the journal `{ ts, category, action, detail, from, to, by, reason?, ctx?, snapshot?, linkedLogId? }`.
  `reason` = optional "why" for a decision; `ctx` = what was on screen (doc / extract / quote / theme);
  `snapshot` = theme tree + code names and counts (no extract text), taken on journal notes and theme status
  changes / deletes; `linkedLogId` = a note written about another entry.
- localStorage holds display preferences only (`ta_*` keys: tab, language, left width, marker style, counts toggle,
  theme view, researcher initials), always through `lsGet / lsSet / lsRemove`. Project data never goes there.

### 12.2 Rules

#### Code

- Classic `<script>` files sharing one global scope (not ES modules, so `file://` works). Keep the load order
  in `ta_canvas.html` (version → prefs → messages-en → messages-ja → i18n → logic → core → importers → coding → revise → themes → thematic-map → audit → journal → export → refi-qda → app).
  Top-level code may only call functions from earlier files; anything else runs inside handlers or DOMContentLoaded.
- Never call `localStorage` directly: use `lsGet / lsSet / lsRemove` (prefs.js). Reading it throws when storage is
  blocked, and the app must still start (test "starts when localStorage is blocked").
- Store every change with `saveChange(ops, entries)` (§6): build copies of the records (never change `state` first), put
  the change's log entry in the same call, re-render after it returns. A change with no records but an entry uses
  `recordLog(entry)`. An entry that describes the structure after the change takes `takeSnapshot(ops)`. Anything else
  (a text field, a draft, layout, a whole-project write) is an exception listed with its reason in `ALLOWED`
  (tools/dev/list-operations.mjs); `npm test` fails on an unlisted one.
- Log every interpretive change: an entry `{ category, ak, ap, dk, dp, from, to }` with message keys. Single coding
  actions use category `coding` (omitted from the appendix by default).
- Text fields: a field that writes an audit entry, or whose text the user expects to be kept (memos, notes,
  definitions, narratives), uses `bindPendingCommit(el, commitFn)`, not a bare `onchange`. The commit then also runs on
  tab switch, re-render, undo, backup and when the page is hidden, so a saved text never lacks its log entry and text
  typed just before closing the tab is not lost. `commitFn` updates `state` before its first `await` (then stores a copy
  with `saveChange`) and does nothing when the value did not change, or when its record is no longer in the project
  (`isLive(store, item)`: deleted, or the project replaced, since the field was drawn; saving would bring it back).
  Long texts also write while typing with `saveSoon(key, fn)` (the same check before writing).
  `flushAllPendingSaves()` returns a promise: `await` it before reading the project for a backup, an export, Undo or a
  correction, since log entries arrive only once stored. Restore flushes and then waits for every save already running
  (`settleSaves()`) before replacing `state`; Reset drops what was typed (`discardPendingSaves()`) and waits the same way.
  A render function that rebuilds editable fields calls `flushAllPendingSaves()` first (see `renderThemeBoard`,
  `renderNarrativeEditor`, `renderSegmentPanel`, `openDocument`). A commit that belongs to one item captures that
  item (e.g. `docNote.dataset.doc`), never "whatever is active now".
- Before destructive changes call `pushUndo(label, [collections])`, then `await saveChange(…)`, then `commitUndo()`
  (the diff is taken once the change is stored and in `state`). Undo keeps only the items that change touched and puts back just those, merging with
  later edits, and drops dangling ids (`referenceRepairOps`) — so work done after the change is never rolled back.
  `'meta'` can be listed as a collection (compared field by field, e.g. `mapLinks`).
- Large projects (a survey with thousands of answers and respondents) must stay fast: no scan of all segments / ptags
  per line, code or participant inside a render. `byId` and `participantsForRange()` use cached indexes (checked on
  use, ptag index dropped at the next microtask); the viewer sorts items into lines once and replaces only lines whose
  HTML changed; long lists and selects are written with `setHtml()` (skips unchanged markup — every write to such an
  element must go through it); `.ta-block` has `content-visibility: auto`.
- Imported text is Unicode NFC (`textToDoc`, CSV) — never normalise afterwards (offsets); `.qdpx` text is kept as is.
- Restore and Reset replace the whole project with `dbReplaceProject()` (one IndexedDB transaction over every store):
  if writing fails, nothing changes in the browser and the project in memory is put back (test "a restore that fails").
- Backup without document texts (gear menu, `backupWithoutTexts()`): `…_analysis.json` (`textless: true`; docs carry
  `textFingerprint` instead of `text`; segment texts and the quotes in `QUOTING_LOGS` / journal context are emptied) +
  `…_texts.json`. Restore asks for the texts file or the original .txt/.docx/.doc (`reconnectTexts()`, matched by
  `textFingerprint()`); unmatched documents are left out only after the user confirms. Add a log key that quotes data to `QUOTING_LOGS`.
- Deleting a journal entry removes its text but records `log.journalDeleted` (type and date only), which cannot be deleted.
- Clear a pending text selection before awaiting the save (see `applyCodeToRange`): a render that lands after the user
  has started a new text selection would wipe it.
- Escape every user value interpolated into HTML with `escapeHtml()`. Data from outside (Restore) goes through
  `sanitizeProjectData()` first: ids must match `SAFE_ID`, colours `HEX_COLOR`; meta is built from `defaultMeta()`.
- Exports are built from `getTableSpec(id)`; change the spec, not the renderers separately.
- The extract filter (`state.extractFilter`, `filterSegments()`) only narrows what is read: never apply it to counts,
  the theme structure or exports.
- `.qdpx` export must keep validating against the REFI-QDA Project 1.0 schema (element order matters: in a Set,
  Description? MemberCode* MemberSource* MemberNote*). It is for moving coded data, not the analysis: it asks first (full
  texts inside), themes are sets of codes, and extracts left out of a theme go into a MemberNote. Import always
  adds to the current project, behind one `pushUndo`.
- Write class names in full (no string concatenation such as `'bg-' + color`) so the Tailwind scanner can see them.

#### Interface

- Every UI string goes through `tr(key, params)` with the message in BOTH `I18N.en` (app/js/messages-en.js) and `I18N.ja` (app/js/messages-ja.js);
  static HTML uses data-i18n / data-i18n-html / data-i18n-ph / data-i18n-title. Do not name a local variable `tr`.
  Audit log entries store message keys (`ak`/`ap`, `dk`/`dp`, `ft: 'status'`) and are rendered with logAction() /
  logDetail() / logFromTo() in the chosen language; user-written text stays as typed. Undo labels are
  `[key, params]`. Write-up tables take their own language (`optTableLang`, default = interface language).
- Layout: every tab is [left column `.left-col` (shared, resizable width `--left-w`, saved as `ta_left_w`)]
  [centre column: phase strip on top, content in `.center-col` (centred, one max width)] [+ right column `.right-col` in
  tab 1, resizable from its left edge: `--right-w`, saved as `ta_right_w`]. Both use `COLS` / `applyColWidth` (app.js).
  Keep new tabs and views to this shape so switching tabs does not move the page.
- The app must fit laptop widths: no overflow or overlap in the header from 1024 px up, in English and Japanese
  (test "header fits laptop widths"). Long labels shorten below `xl` / `2xl` and keep the full text in `title`;
  toolbars wrap (`flex-wrap`, `gap-*`).
- Dialogs are `.ta-modal`: they get role="dialog", focus moves in when one opens and back when it closes, Tab stays
  inside, Esc closes only the top one and asks before discarding typed text. Icon-only buttons are named from `title`.
- Never `alert()` / `confirm()` / `prompt()` (the tests fail on any browser dialog): ask with `await askConfirm(message,
  { ok, danger })` (true / false; Esc = false) and tell with `await showNotice(message, { kind })`, both in core.js, one
  shared dialog (#askModal) that queues questions. A deletion that Undo can reverse does not ask: it calls `undoToast(msg)`
  (a message with an Undo button). Removing a document and resetting the project ask, with `danger: true`.
- Views only draw. A button or select that does something carries `data-action="name"` (and `data-…` for its
  arguments); the view's actions table (`THEME_ACTIONS`, `CODING_ACTIONS`, `AUDIT_ACTIONS` …) holds what it does, and
  one listener per view root, set up once in the view's `setup…Events` with `delegateActions(root, actions, idOf)`, runs
  it (buttons on click, fields on change). Do not attach click handlers inside a render. Text fields keep
  `bindPendingCommit`; drag and drop of codes and participants is delegated on the list (dragstart), theme cards keep
  their drop targets; map boxes are dragged through listeners on `#themeMapWrap` with the pointer captured there (the SVG
  is redrawn during a drag). Events dispatched by code
  must bubble (`new Event('change', { bubbles: true })`).
- Textareas grow with their text up to 60% of the window (`textarea.auto-grow`); after setting a value by code, call
  `growTextarea(el)`.
- The same project open in two tabs is warned about in both (`#multiTabBanner`, BroadcastChannel); nothing is blocked.
- Journal drawer: docked beside the workspace on wide screens; at ≤1100px it overlays and closes on an outside
  click (light dismiss). In tab 1 below 1700px it covers the right column instead of pushing the page (the
  viewer would be squeezed); `#viewerScroll` is a size container that compacts `.ta-block` when it is narrow.
  Closing never discards the draft (dot on the Journal button + edge handle).
- Coding highlights follow `markerStyle()` (MARKER_STYLES in core.js; gear menu, `ta_marker_style`): never hard-code
  highlight opacities in renderers.
- A section of a theme card the user opened or closed by hand stays that way across re-renders (`themeDetailsState`).
- A theme card starts from its central organising concept (`themeConceptHtml`: the definition, or a question); its codes
  are labelled as what informs the theme.

#### Stance (reflexive TA)

- Reflexive notes are never required: no blocking dialogs asking for a note. Use `promptNote()` (small,
  self-dismissing) after significant decisions only, never after single coding actions.
- Prevalence counts are hidden by default (`state.showCounts`, counts toggle) and left out of exports unless `optCounts`;
  the code list is a record, not a codebook (`optCodeList`, off by default); phase 6 is the analytic narrative first,
  tables second; the participant table summarises the group unless `optParticipantRows` (RTARG: no line-by-line
  demographics); every count in a table follows `optCounts`. Illustrative extracts are only the key extracts the
  researcher marked (★), never filled in automatically. Statuses are not a sequence (no phase numbers on them; moving
  back is normal; the phase strip and theme-card sections name the phases without numbers, so the screen does not read as
  a sequence of steps). No numerical rules of thumb (how many themes / subthemes, name length) and no tick-box review:
  ask questions instead. Hints are gentle and never block (no `alert` gates). Do not add features that treat frequency,
  agreement or a fixed codebook as markers of quality.
- Wording (Big Q, reflexive TA), in UI text (both languages), logs, exports, samples, the site (including rtarg.html) and the README.
  Read new text for these before committing; the test "no small-q wording" blocks some of them, but most need judgement:

  | Avoid | Write instead |
  |---|---|
  | themes emerged / were found / identified / discovered; 浮かび上がった・見つかった・発見・テーマを抽出 | generated, developed, constructed (by the researcher); 生成した・作り上げた・展開した |
  | saturation; 飽和 | information power, richness of the data, the researcher's rationale |
  | inter-coder agreement / reliability, kappa, consensus coding; 一致率・信頼性・合意 | discussion, critical friend, reflexive conversation; 話し合い・批判的な友人 |
  | accurate / correct / valid coding, verify, validate (an interpretation); 正確・妥当・検証 | interpretation grounded in the data, coherent, well-evidenced; データに根ざした解釈 |
  | bias (subjectivity as something to remove); バイアス・偏り | subjectivity as a resource, positionality; 主観は分析の資源・ポジショナリティ |
  | codebook (for the code list) | code list (analytic record); コード一覧（分析を終えた時点） |
  | frequency / "most participants" as evidence of importance | meaning and significance for the question; counts only on request |
  | member checking, triangulation (as validation) | member reflections, critical friends |
  | Results / Findings (write-up heading) | Analysis; 分析 |
  | audit trail (a confirmability / verification notion); 監査証跡 | analysis record; 分析の記録 (tab: Record & Journal / 分析の記録・ジャーナル) |
  | extract filter as a way to compare groups | reading accounts in their context (it never shows or tests group differences) |

  Legitimate uses stay: saying what the app does NOT do and why (scope notes, FAQ, the project-setup note), the RTARG
  mapping quoting the guidelines, "validates against the REFI-QDA schema", "store it like raw data" (data protection),
  見出し (headings), 出現頻度 where counts are discussed as optional.
- Japanese wording: コーディング (not コード化), フェーズ for phases, ステータス for a theme's status.

### 12.3 Tests

`npm test` runs the Node tests, the save rules, the type check and the browser tests (tests/app.test.cjs, Playwright +
Chromium over file://; `TA_BROWSER=firefox` or `webkit`, with `TA_HTTP=1`, for the other engines). First time: `npm install`,
then `npx playwright install chromium`; with a Chromium already on the machine, `CHROMIUM_PATH=/path/to/chromium npm test`.
Tests wait for `window.taReady` (start-up finished) before touching the page. Add a test when fixing a bug or
changing behaviour; run the whole suite more than once when a test depends on timing. Also try both http
(`npm run serve`, http://localhost:8080/ta_canvas.html) and double-clicking ta_canvas.html (file://) after changes.

### 12.4 Building app/vendor (only when libraries or Tailwind classes change)

Node.js LTS required. `npm install`, then `npm run build` (= `npm run vendor`: copy libraries + licences into
app/vendor and write THIRD_PARTY_NOTICES.md; `npm run css`: Tailwind CLI scans ta_canvas.html + app/js/**/*.js).
Re-run `npm run css` after using a Tailwind class that appears nowhere else. `npm run serve` serves http://localhost:8080.

### 12.5 Website (site/)

`.github/workflows/pages.yml` publishes site/ together with the app (ta_canvas.html, app/, samples/) and one practice-data
zip per language on every push to main; pages link to the app as `../ta_canvas.html`. When a change is visible in the
UI or changes how something works, update BOTH languages of the guide, and re-run
`node tools/site-screenshots.cjs` if screenshots are affected. UI labels quoted on the site must match `I18N` exactly
(`<span class="ui">`). The site never presents the app as a way to learn reflexive TA or as suited to someone who has not
studied it: the guide is about the app ("not an introduction to the method"), and pages point to Braun & Clarke's papers
and book (`index.html#read`) for the method. The guide starts with "Try it with practice data" (`#start`, about 15
minutes, steps only), then describes every feature; the screenshots sit in the sections they show. There is no separate
tutorial: until v0.11 there was one (`tutorial.html`, before that "101" / 入門 at `101.html`); both addresses now only
redirect to `guide.html#start`. Do not call anything on the site "101" or 入門: both read as an introduction to the
method. Every page has the same nav and footer: Home / Guide / RTARG. The app's gear menu links to `{ja,en}/guide.html`
(TA_SITE_URL in app.js).
Version text on the site sits in elements marked `data-ta="version"` / `data-ta="year"`, written by tools/sync-version.mjs:
mark new occurrences the same way instead of typing a version number.

### 12.6 Releases

Edit ONLY `app/version.js` (version, released) and push to main (usually by merging a pull request). The
`Sync version and publish release` workflow (.github/workflows/sync-version.yml) then (1) runs `tools/sync-version.mjs`, which
copies the version into CITATION.cff, README.md and the site, and commits it; (2) creates the GitHub release tagged exactly
`v` + version (a hyphen, e.g. `1.0.0-beta.1`, makes it a pre-release; notes are generated from the merged pull requests);
(3) starts `offline-zip.yml`, which checks that the versions agree and attaches `reflexive-thematic-analysis-canvas-offline.zip`
(app + samples + README) to the release. Nothing happens if that release already exists, so bump the version only when
you want a release: one version per group of merged pull requests, not one per merge (patch = fixes, minor = new features).
