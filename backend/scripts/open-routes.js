// Calls every GET route of the backend with no sign-in and reports which ones answer with data.
// A school ERP should answer 401 to all of them except the login-related ones.
const fs = require('fs');
const path = require('path');
const base = 'http://localhost:5000';
const root = path.join(__dirname, '..', 'src');
const files = [];
(function walk(d) { for (const f of fs.readdirSync(d)) { const p = path.join(d, f); fs.statSync(p).isDirectory() ? walk(p) : p.endsWith('.controller.ts') && files.push(p); } })(root);

const routes = [];
for (const f of files) {
  const t = fs.readFileSync(f, 'utf8');
  const prefix = (/@Controller\(\s*'([^']*)'/.exec(t) || [, ''])[1];
  for (const m of t.matchAll(/@Get\(\s*(?:'([^']*)')?\s*\)/g)) {
    const sub = m[1] || '';
    const url = ('/' + [prefix, sub].filter(Boolean).join('/')).replace(/:[A-Za-z]+/g, 'x');
    routes.push({ file: path.basename(f), url });
  }
}
(async () => {
  const open = [];
  for (const r of routes) {
    try {
      const res = await fetch(base + r.url);
      if (res.status !== 401 && res.status !== 403 && res.status !== 404) {
        const body = (await res.text()).slice(0, 80).replace(/\s+/g, ' ');
        open.push(`${res.status} ${r.url}  (${r.file})  ${body}`);
      }
    } catch (e) { open.push(`ERR ${r.url} ${e.message}`); }
  }
  console.log(`${routes.length} GET routes checked without a token`);
  console.log(open.length ? 'ANSWERED WITHOUT SIGN-IN:\n' + open.join('\n') : 'every route requires sign-in');
})();
