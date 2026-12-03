# 🏷️ Reflexive Thematic Analysis Canvas

**Version 0.12.0 (beta)**

A browser-only workspace for **reflexive thematic analysis** (Braun & Clarke) of qualitative text data: coding, theme
development, an analysis record with a reflexive journal, and a write-up exported to Word, Markdown or CSV. No server,
no account, no AI.

🌐 **Website (English / 日本語):** https://jdaeyun.github.io/reflexive-thematic-analysis-canvas/ — what the app is for,
its design principles and what it does not do, the guide (a short round with practice data, then every feature), and the
RTARG mapping. You can open the app there without downloading anything.

> The app supports reflexive TA only, and it does not teach the method: it assumes you have studied it (see
> [What to read first](https://jdaeyun.github.io/reflexive-thematic-analysis-canvas/en/index.html#read)).
> An independent project, not affiliated with or endorsed by Virginia Braun or Victoria Clarke.

> 📌 **Status:** beta. Bug reports and feedback are welcome in
> [Issues](https://github.com/jdaeyun/reflexive-thematic-analysis-canvas/issues). Keep a JSON backup of real projects.

## Features

* **Four tabs:** Familiarise & Code · Themes (board and thematic map) · Record & Journal · Writing up.
* **Coding:** overlapping codes, in-vivo codes, key extracts (★), memos, search across documents, adjustable extract
  ranges, merging and splitting codes, speaker tags kept as a separate layer, participant attributes.
* **Corrected transcripts:** correct a coded document in the app (find and replace across documents, or edit the text)
  or with a corrected file; the texts are aligned exactly and coding and speaker tags are carried over. The corrected
  text can be downloaded (.txt / .docx, or .csv for survey answers) to replace the source file.
* **Analysis record:** every interpretive change is logged with time and researcher, next to a reflexive journal; Undo
  (Ctrl/⌘+Z) reverts one change and keeps later work.
* **Write-up:** analytic narrative per theme, supporting tables, the thematic map as a figure; rich copy, Markdown,
  Word (`.docx`) and CSV.
* **REFI-QDA** (`.qdpx`) export and import, for moving coded data between QDA programs (see below).
* **English and Japanese** interface; write-up tables in either language.

## Files it reads

| Format | Notes |
|---|---|
| `.txt` | UTF-8, UTF-16 (BOM) and Shift_JIS are detected automatically |
| `.csv` | Choose the participant ID column, the free-text column(s) to code and the attribute columns |
| `.docx` | Text extracted with mammoth.js |
| `.doc` | Word 97–2003, read by a small built-in reader (no password-protected files, no Word 95 or older) |
| `.qdpx` | REFI-QDA project; text sources only (PDF, audio, video and image sources are skipped) |

Every file becomes fixed plain text, one block per line or answer; codes point at character positions in that text.
Audio, video, images and PDF are not read, and the app does not transcribe.

## Your data

* Projects are stored only in this browser (IndexedDB). Nothing is uploaded: the app sends nothing over the network.
* Clearing the browser's site data deletes the project. Use **Backup** (`.json`, the full project including document
  texts) regularly; **Restore backup** opens it again, also backups made by earlier versions.
* *Backup without document texts* (gear menu) writes the analysis and the texts as two files, so the texts can stay on
  approved storage: see [Sensitive data](https://jdaeyun.github.io/reflexive-thematic-analysis-canvas/en/guide.html#sensitive).
* The app does not pseudonymise data. A missed name can be corrected later (Find and replace, reason *a missed
  pseudonym*): it is removed from the project, including the analysis record.

## Running it

* **Online:** open the app from the website, or [the demo](https://jdaeyun.github.io/reflexive-thematic-analysis-canvas/ta_canvas.html?demo):
  the practice data already analysed (fictional, kept apart from your own project; `demo.html` in the offline edition).
* **Offline:** download `reflexive-thematic-analysis-canvas-offline.zip` from the
  [latest release](https://github.com/jdaeyun/reflexive-thematic-analysis-canvas/releases/latest), unzip it and
  double-click `ta_canvas.html` (a desktop browser: Chrome, Edge, Firefox or Safari).
* **From the repository:** clone it and double-click `ta_canvas.html`, or `npm install` then `npm run serve` and open
  http://localhost:8080/ta_canvas.html.
* Practice and sample data: [`samples/`](samples/) (fictional). [`samples/tutorial/`](samples/tutorial/) holds the
  dataset for [Try it with practice data](https://jdaeyun.github.io/reflexive-thematic-analysis-canvas/en/guide.html#start).

## REFI-QDA (.qdpx)

The app reads and writes the [REFI-QDA](https://www.qdasoftware.org) project exchange format; exported files validate
against the REFI-QDA Project 1.0 schema.

* **Export** moves the coded data, not the analysis: documents in full, codes, coded extracts and memos, participants
  (cases) with attributes, themes as sets of codes (definition as description, narrative as a note), familiarisation
  notes and journal entries as notes. The app asks before saving, since the file contains every document.
* **Import** adds everything to the current project. Codes and participants with the same name are joined; code folders
  and sets of codes become candidate themes. One Undo removes the whole import.
* **Not included:** the analysis record, theme status and review notes, and the thematic map. Use **Backup** for a
  complete copy.

> ⚠️ Not yet tested with ATLAS.ti, MAXQDA or NVivo. Check the result after moving a project, keep a backup, and report
> what works in [Issues](https://github.com/jdaeyun/reflexive-thematic-analysis-canvas/issues) (program and version).

## Development

* Classic `<script>` files in one global scope (so `file://` works), no build step to run the app. How the code is
  organised, how a change is stored, and the rules for changing it: [`ARCHITECTURE.md`](ARCHITECTURE.md) (short form
  for AI assistants: [`CLAUDE.md`](CLAUDE.md)).
* `npm install`, then `npm test`: unit and scenario tests in Node, the save rules, the type check and the browser tests
  (Playwright; `npx playwright install chromium` once). CI also runs the browser tests in Firefox and WebKit.
* Bundled libraries in `app/vendor/` (no CDN): Tailwind CSS 3.4.17 (prebuilt), Phosphor Icons 2.1.1, docx 8.5.0,
  mammoth.js 1.13.0, Papa Parse 5.7.0 — see [`app/vendor/THIRD_PARTY_NOTICES.md`](app/vendor/THIRD_PARTY_NOTICES.md).
  `npm run build` after changing libraries or using a new Tailwind class.
* Releases: edit `app/version.js` and merge to main; a workflow syncs the version text, publishes the release and
  attaches the offline ZIP. The website (`site/`) is published to GitHub Pages with the app.

## Citation

See [`CITATION.cff`](CITATION.cff) (GitHub: *Cite this repository*). The website gives a ready-made reference.

## Related

Derived from [Meta-Ethnography Canvas](https://github.com/jdaeyun/meta-ethnography-canvas)
([DOI 10.5281/zenodo.24200375](https://doi.org/10.5281/zenodo.24200375)), a workspace for meta-ethnography.

## License

[MIT License](LICENSE). Copyright © 2026 Jeong, Dae Yun.
