// The type check (tsc over the app's classic scripts as one global scope, tsconfig.json + types/globals.d.ts):
// names that do not exist, wrong numbers of arguments, misspelt properties. Nothing is built from it.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const path = require('node:path');
const root = path.join(__dirname, '..');

test('the app type-checks (npm run typecheck)', () => {
  const r = spawnSync(process.execPath, [require.resolve('typescript/bin/tsc'), '-p', path.join(root, 'tsconfig.json')], { encoding: 'utf8', cwd: root });
  assert.equal(r.status, 0, r.stdout || r.stderr);
});
