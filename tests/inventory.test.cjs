// The save rules (ARCHITECTURE.md §6, §12) read from the code, and the generated inventory being up to date.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const path = require('node:path');
const tool = path.join(__dirname, '..', 'tools', 'dev', 'list-operations.mjs');
const run = (...args) => spawnSync(process.execPath, [tool, ...args], { encoding: 'utf8' });

test('every unit that writes keeps the save rules, or is an allowed exception with its reason', () => {
  const r = run('--rules');
  assert.equal(r.status, 0, r.stderr || r.stdout);
});

test('docs/operations-inventory.md is up to date (npm run inventory)', () => {
  const r = run('--check');
  assert.equal(r.status, 0, r.stderr || r.stdout);
});
