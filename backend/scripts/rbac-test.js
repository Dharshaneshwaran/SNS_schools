/** Who may call what: a pupil, a teacher and the office against the routes that matter. */
const fs = require('fs');
const path = require('path');
const BASE = process.env.API_BASE || 'http://localhost:5000';
const results = [];
async function http(token, method, url, body) {
  const res = await fetch(BASE + url, { method, headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return res.status;
}
const check = (name, ok, detail = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : '  -> ' + detail}`); };
const pwFile = path.join(__dirname, '..', '..', '.school-data', 'teacher-credentials.csv');

(async () => {
  const login = async (e, p) => (await (await fetch(BASE + '/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: e, password: p }) })).json()).accessToken;
  const tpw = fs.readFileSync(pwFile, 'utf8').split('\n').find((l) => l.includes('saraswathy@')).trim().split(',')[2];
  const tok = { admin: await login('admin@sns-erp.local', 'ChangeMe123!'), teacher: await login('saraswathy@sns-erp.local', tpw), pupil: await login('sneha.nair@sns-erp.local', 'ChangeMe123!'), none: null };

  // [method, url, body, who -> expected status class]; 'ok' means 2xx, 'no' means 401/403
  const matrix = [
    ['GET', '/users', null, { admin: 'ok', teacher: 'no', pupil: 'no', none: 'no' }],
    ['GET', '/users/directory', null, { admin: 'ok', teacher: 'ok', pupil: 'no', none: 'no' }],
    ['GET', '/users/classes', null, { admin: 'ok', teacher: 'ok', pupil: 'no', none: 'no' }],
    ['GET', '/audit-logs', null, { admin: 'ok', teacher: 'no', pupil: 'no', none: 'no' }],
    ['GET', '/settings/data/summary', null, { admin: 'ok', teacher: 'no', pupil: 'no', none: 'no' }],
    ['GET', '/excel/students', null, { admin: 'ok', teacher: 'ok', pupil: 'no', none: 'no' }],
    ['GET', '/excel/template/students', null, { admin: 'ok', teacher: 'no', pupil: 'no', none: 'no' }],
    ['GET', '/exams/pending', null, { admin: 'ok', teacher: 'no', pupil: 'no', none: 'no' }],
    ['GET', '/exams/sheet?class=10&section=A&term=Term%201', null, { admin: 'ok', teacher: 'ok', pupil: 'no', none: 'no' }],
    ['POST', '/exams/publish', { class: '10', section: 'A', term: 'ZZ none' }, { admin: 'ok', teacher: 'no', pupil: 'no', none: 'no' }],
    ['POST', '/attendance/mark', { date: '2000-01-01', class: '10', section: 'A', records: [] }, { admin: 'ok', teacher: 'ok', pupil: 'no', none: 'no' }],
    ['POST', '/homework', {}, { admin: 'no2', teacher: 'no2', pupil: 'no', none: 'no' }],
    ['GET', '/leaves', null, { admin: 'ok', teacher: 'ok', pupil: 'no', none: 'no' }],
    ['GET', '/leaves/mine', null, { admin: 'ok', teacher: 'ok', pupil: 'ok', none: 'no' }],
    ['GET', '/timetable/mine', null, { admin: 'ok', teacher: 'ok', pupil: 'ok', none: 'no' }],
    ['POST', '/timetable', {}, { admin: 'no2', teacher: 'no2', pupil: 'no', none: 'no' }],
    ['GET', '/academics/overview', null, { admin: 'ok', teacher: 'ok', pupil: 'ok', none: 'no' }],
    ['POST', '/academics/wings', {}, { admin: 'no2', teacher: 'no', pupil: 'no', none: 'no' }],
    ['GET', '/messaging/groups', null, { admin: 'ok', teacher: 'ok', pupil: 'ok', none: 'no' }],
    ['POST', '/messaging/groups', {}, { admin: 'no2', teacher: 'no', pupil: 'no', none: 'no' }],
    ['GET', '/dashboard/overview', null, { admin: 'ok', teacher: 'no', pupil: 'no', none: 'no' }],
    ['GET', '/dashboard/teacher', null, { admin: 'ok', teacher: 'ok', pupil: 'no', none: 'no' }],
    ['GET', '/notifications', null, { admin: 'ok', teacher: 'ok', pupil: 'ok', none: 'no' }],
  ];
  for (const [method, url, body, want] of matrix) {
    for (const who of Object.keys(want)) {
      const s = await http(tok[who], method, url, body);
      const exp = want[who];
      const good = exp === 'ok' ? s >= 200 && s < 300 : exp === 'no' ? s === 401 || s === 403 : s !== 401 && s !== 403; // no2: allowed to try, the body is invalid
      check(`${who.padEnd(7)} ${method} ${url.split('?')[0]} -> ${exp === 'ok' ? 'allowed' : exp === 'no' ? 'refused' : 'allowed to try'}`, good, `got ${s}`);
    }
  }
  const failed = results.filter((r) => !r).length;
  console.log(`\n${results.length - failed}/${results.length} access checks passed`);
  process.exit(failed ? 1 : 0);
})();
