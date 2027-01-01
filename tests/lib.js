// ตัวช่วยร่วมของเทสต์หน้าจอ: เสิร์ฟไฟล์ในเครื่อง + สลับ firestore.googleapis.com ไป emulator + จำลองเน็ตมีปัญหา
// ใช้กับ Firestore emulator (โปรเจกต์ demo-sendjoy) และข้อมูลสังเคราะห์เท่านั้น
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { chromium, webkit, devices } = require('playwright');

const ROOT = path.join(__dirname, '..');
const EMU = 'http://' + (process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8080');
const PROJECT = 'demo-sendjoy', DOCS = EMU + '/v1/projects/' + PROJECT + '/databases/(default)/documents';
const engine = process.env.BROWSER === 'webkit' ? webkit : chromium;
const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url');
const token = uid => b64({ alg: 'none', typ: 'JWT' }) + '.' + b64({ sub: uid, user_id: uid, aud: PROJECT,
  iss: 'https://securetoken.google.com/' + PROJECT, iat: Math.floor(Date.now() / 1000), exp: Math.floor(Date.now() / 1000) + 3600,
  firebase: { sign_in_provider: 'password' } }) + '.';
const adminFetch = (p, opt = {}) => fetch(DOCS + p, { ...opt, headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' } });
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg' };

async function serve() {
  const server = http.createServer((req, res) => {
    const file = path.join(ROOT, decodeURIComponent(req.url.split('?')[0]));
    if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' }); fs.createReadStream(file).pipe(res);
  }).listen(0, '127.0.0.1');
  await new Promise(r => server.once('listening', r));
  return { server, base: 'http://127.0.0.1:' + server.address().port };
}
const wipe = () => fetch(EMU + '/emulator/v1/projects/' + PROJECT + '/databases/(default)/documents', { method: 'DELETE' });
async function seedShop(id, uid, name, extra = {}) {
  const r = await adminFetch('/shops/' + id, { method: 'PATCH', body: JSON.stringify({ fields: { name: { stringValue: name }, plan: { stringValue: 'basic' },
    quota: { integerValue: '60' }, expiresAt: { timestampValue: new Date(Date.now() + 30 * 864e5).toISOString() }, ownerUid: { stringValue: uid },
    email: { stringValue: uid + '@example.com' }, ...extra } }) });
  assert.equal(r.status, 200);
}
// fault(req) คืน: 'lost' = ส่งถึง emulator แล้วตัดคำตอบทิ้ง · 'drop' = ไม่ส่งเลย · ตัวเลข = ตอบสถานะนั้น · {delay} = หน่วงแล้วตอบปกติ · อื่นๆ = ปกติ
async function session(browser, uid, opt = {}) {
  const ctx = await browser.newContext(opt.device ? { ...devices[opt.device] } : { viewport: opt.viewport || { width: 1200, height: 900 } });
  const s = { ctx, errors: [], calls: [], fault: null };
  await ctx.route('https://firestore.googleapis.com/**', async route => {
    const req = route.request(), url = req.url().replace('https://firestore.googleapis.com', EMU).replace('wishcard-af648', PROJECT);
    const body = req.postData();
    s.calls.push({ method: req.method(), url: req.url(), body });
    const f = s.fault ? await s.fault(req) : null;
    if (f === 'drop') return route.abort('internetdisconnected');
    if (typeof f === 'number') return route.fulfill({ status: f, contentType: 'application/json', body: '{"error":{"code":' + f + '}}' });
    if (f && f.delay) await new Promise(r => setTimeout(r, f.delay));
    const r = await fetch(url, { method: req.method(), headers: { 'Content-Type': 'application/json', ...(req.headers().authorization ? { Authorization: req.headers().authorization } : {}) },
      body: body ? body.replaceAll('wishcard-af648', PROJECT) : undefined });
    const text = await r.text();
    if (f === 'lost') return route.abort('internetdisconnected');
    await route.fulfill({ status: r.status, contentType: 'application/json', body: text });
  });
  if (uid) await ctx.addInitScript(([t, u]) => { sessionStorage.setItem('sj_tok', t); sessionStorage.setItem('sj_uid', u); }, [token(uid), uid]);
  s.page = await ctx.newPage();
  s.page.on('pageerror', e => s.errors.push(e.message));
  s.page.on('dialog', d => d.accept());
  return s;
}
const docs = async p => ((await (await adminFetch(p + '?pageSize=300')).json()).documents || []);
const plain = d => Object.fromEntries(Object.entries(d.fields || {}).map(([k, v]) => [k, 'integerValue' in v ? Number(v.integerValue) : 'booleanValue' in v ? v.booleanValue : 'timestampValue' in v ? Date.parse(v.timestampValue) : v.stringValue || '']));
const step = name => console.log('✔ ' + name);

module.exports = { ROOT, EMU, PROJECT, DOCS, engine, devices, token, adminFetch, serve, wipe, seedShop, session, docs, plain, step, assert };
