// Loads app/js/logic.js in Node as it is (a classic script: its top-level names become the returned object).
// logic.js uses nothing of the page, `state` or IndexedDB, so it runs here unchanged.
const fs = require('node:fs');
const path = require('node:path');
const src = fs.readFileSync(path.join(__dirname, '..', 'app', 'js', 'logic.js'), 'utf8');
const names = [...src.matchAll(/^(?:async\s+)?function\s+([A-Za-z_$][\w$]*)|^const\s+([A-Za-z_$][\w$]*)/gm)].map(m => m[1] || m[2]);
module.exports = new Function(`${src}\nreturn { ${names.join(', ')} };`)();
