// ทดสอบโลโก้ร้านบนหน้าจอจริงกับ Firestore emulator: cd tests && npm run logo  (BROWSER=webkit ได้)
// ถ้าเครื่องมี zbarimg จะสแกน QR ที่มีโลโก้ทับจริงด้วย
const http = require('node:http'), fs = require('node:fs'), path = require('node:path'), os = require('node:os');
const assert = require('node:assert/strict'), { execFileSync } = require('node:child_process');
const { chromium, webkit, devices } = require('playwright');
const ROOT = path.join(__dirname, '..'), SHOTS = process.env.SHOTS || fs.mkdtempSync(path.join(os.tmpdir(), 'sj-logo-'));
const EMU = 'http://' + (process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8080'), PJ = 'demo-sendjoy', DOCS = EMU + '/v1/projects/' + PJ + '/databases/(default)/documents';
const A = 'owneraaaa1', B = 'ownerbbbb2', SA = 'shopaaaaaaa1', SB = 'shopbbbbbbb2';
const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url');
const token = uid => b64({ alg: 'none', typ: 'JWT' }) + '.' + b64({ sub: uid, user_id: uid, aud: PJ, iss: 'https://securetoken.google.com/' + PJ,
  iat: Math.floor(Date.now() / 1000), exp: Math.floor(Date.now() / 1000) + 3600, firebase: { sign_in_provider: 'password' } }) + '.';
const adminFetch = (p, opt = {}) => fetch(DOCS + p, { ...opt, headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' } });
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png' };
let zbar = true; try { execFileSync('zbarimg', ['--version'], { stdio: 'ignore' }); } catch (e) { zbar = false; }
const scan = file => execFileSync('zbarimg', ['-q', '--raw', file], { encoding: 'utf8' }).trim().split('\n');
const step = n => console.log('✔ ' + n);

async function main() {
  const server = http.createServer((req, res) => {
    const file = path.join(ROOT, decodeURIComponent(req.url.split('?')[0]));
    if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' }); fs.createReadStream(file).pipe(res);
  }).listen(0, '127.0.0.1');
  await new Promise(r => server.once('listening', r));
  const base = 'http://127.0.0.1:' + server.address().port;
  await fetch(EMU + '/emulator/v1/projects/' + PJ + '/databases/(default)/documents', { method: 'DELETE' });
  const exp = new Date(Date.now() + 30 * 864e5).toISOString();
  for (const [id, uid, name] of [[SA, A, 'ร้านดอกไม้มีโลโก้'], [SB, B, 'ร้านเค้กไม่มีโลโก้']])
    await adminFetch('/shops/' + id, { method: 'PATCH', body: JSON.stringify({ fields: { name: { stringValue: name }, plan: { stringValue: 'basic' }, quota: { integerValue: '60' },
      expiresAt: { timestampValue: exp }, ownerUid: { stringValue: uid }, email: { stringValue: uid + '@example.com' } } }) });

  const browser = await (process.env.BROWSER === 'webkit' ? webkit : chromium).launch();
  async function session(uid, opt) {
    const ctx = await browser.newContext(opt || { viewport: { width: 1100, height: 900 } });
    await ctx.route('https://firestore.googleapis.com/**', async route => {
      const req = route.request(), body = req.postData();
      const r = await fetch(req.url().replace('https://firestore.googleapis.com', EMU).replace('wishcard-af648', PJ), { method: req.method(),
        headers: { 'Content-Type': 'application/json', ...(req.headers().authorization ? { Authorization: req.headers().authorization } : {}) }, body: body ? body.replaceAll('wishcard-af648', PJ) : undefined });
      await route.fulfill({ status: r.status, contentType: 'application/json', body: await r.text() });
    });
    if (uid) await ctx.addInitScript(([t, u]) => { sessionStorage.setItem('sj_tok', t); sessionStorage.setItem('sj_uid', u); }, [token(uid), uid]);
    const page = await ctx.newPage(); page.errors = [];
    page.on('pageerror', e => page.errors.push(e.message)); page.on('dialog', d => d.accept());
    return page;
  }
  const openShop = async (p, name) => { await p.goto(base + '/shop.html'); await p.waitForFunction(n => document.getElementById('sn').textContent.includes(n), name); await p.waitForTimeout(500); };
  const fillCard = async (code, name) => { const c = await session(); await c.goto(base + '/create.html?c=' + code); await c.waitForSelector('#codeBox:not(.hide)');
    await c.fill('#n', name); await c.click('button[onclick="toPreview()"]'); await c.click('#save'); await c.waitForSelector('#p3:not(.hide)'); await c.context().close(); };
  const tab = async (p, v) => { await p.evaluate(h => { location.hash = h; }, v); await p.waitForFunction(h => document.getElementById('main').dataset.view === h, v); }; // โลโก้อยู่ในแท็บ "โลโก้และแพ็กเกจ"
  const codes = p => p.$$eval('#list tr', t => t.slice(1).map(r => r.innerText.match(/[a-z0-9]{10}/)[0]));

  // โลโก้ทดสอบ: วาดในเบราว์เซอร์แล้วบันทึกเป็นไฟล์ (แนวนอน เพื่อดูว่าไม่ถูกตัด)
  const mk = await session();
  await mk.setContent('<body style="margin:0"><div id="l" style="width:600px;height:260px;background:#4a1d3d;color:#fff;font:700 110px sans-serif;display:flex;align-items:center;justify-content:center">ABC</div>');
  const logoFile = path.join(SHOTS, 'logo-src.png'); await (await mk.$('#l')).screenshot({ path: logoFile }); await mk.context().close();

  // ---------- 1. ยังไม่มีโลโก้: QR และหน้าร้านเหมือนเดิม ----------
  const a = await session(A);
  await openShop(a, 'ร้านดอกไม้มีโลโก้');
  await a.fill('#cnt', '3'); await a.click('#mkB'); await a.waitForFunction(() => document.querySelectorAll('#sheet .tag').length === 3);
  assert.equal(await a.locator('#sheet .qlg').count(), 0);
  assert.equal(await a.locator('#lgPv').innerHTML(), '');
  assert.equal(await a.isVisible('#lgDel'), false);
  const codeList = await codes(a);
  if (zbar) { const f = path.join(SHOTS, 'qr-plain.png'); await a.locator('#sheet .tag img').first().screenshot({ path: f }); assert.match(scan(f)[0], /^https:\/\/sendjoy\.store\/q\/[a-z0-9]{10}$/); }
  step('ไม่มีโลโก้: QR เป็นแบบเดิม ไม่มีรูปซ้อน');

  // ---------- 2. อัปโหลดโลโก้ → ตัวอย่าง → บันทึก ----------
  await tab(a, 'settings');
  await a.setInputFiles('#lgF', { name: 'bad.txt', mimeType: 'text/plain', buffer: Buffer.from('x') });
  await a.waitForFunction(() => document.getElementById('lgErr').textContent);
  assert.match(await a.textContent('#lgErr'), /PNG, JPG หรือ WebP/);
  await a.setInputFiles('#lgF', logoFile);
  await a.waitForSelector('#lgSave:not(.hide)');
  assert.equal(await a.locator('#lgPv .qlg').count(), 1);
  assert.equal(await a.locator('#sheet .qlg').count(), 0, 'ยังไม่บันทึก ต้องยังไม่ขึ้นในหน้าพิมพ์');
  assert.equal((await (await adminFetch('/shopLogos/' + SA)).status), 404);
  await a.click('#lgSave'); await a.waitForFunction(() => document.getElementById('lgOk').textContent.includes('บันทึกโลโก้แล้ว'));
  const saved = (await (await adminFetch('/shopLogos/' + SA)).json()).fields;
  assert.match(saved.data.stringValue, /^data:image\/jpeg;base64,/); assert.ok(saved.data.stringValue.length <= 60000); assert.ok(saved.updatedAt.timestampValue);
  assert.equal(await a.locator('#sheet .qlg').count(), 3);
  if (zbar) { const f = path.join(SHOTS, 'qr-preview.png'); await a.locator('#lgPv .qrw').screenshot({ path: f }); assert.equal(scan(f)[0], 'https://sendjoy.store/'); }
  await tab(a, 'qr');
  await a.screenshot({ path: path.join(SHOTS, 'L1-shop-logo.png'), fullPage: true });
  step('อัปโหลด ดูตัวอย่าง และบันทึกโลโก้ (ไฟล์ผิดชนิดถูกปฏิเสธ)');

  // ---------- 3. QR ที่มีโลโก้ยังสแกนได้ทุกขนาด และโลโก้อยู่กลาง ----------
  const geo = await a.$eval('#sheet .tag', t => { const q = t.querySelector('.qrw > img:first-child').getBoundingClientRect(), l = t.querySelector('.qlg').getBoundingClientRect();
    return { ratio: l.width / q.width, dx: (l.x + l.width / 2) - (q.x + q.width / 2), dy: (l.y + l.height / 2) - (q.y + q.height / 2), sq: Math.abs(l.width - l.height) }; });
  assert.ok(geo.ratio > 0.2 && geo.ratio < 0.27, 'โลโก้ ~24% ของ QR: ' + geo.ratio); assert.ok(Math.abs(geo.dx) < 1 && Math.abs(geo.dy) < 1 && geo.sq < 1, JSON.stringify(geo));
  if (zbar) {
    const f1 = path.join(SHOTS, 'qr-logo-screen.png'); await a.locator('#sheet .tag .qrw').first().screenshot({ path: f1 });
    assert.equal(scan(f1)[0], 'https://sendjoy.store/q/' + (await a.$eval('#sheet .tag small', e => e.textContent.split(' · ').pop())));
    await a.emulateMedia({ media: 'print' }); const f2 = path.join(SHOTS, 'qr-logo-print.png'); await a.screenshot({ path: f2, fullPage: true });
    const found = scan(f2).filter(u => u.includes('/q/')); assert.equal(found.length, 3, 'หน้าพิมพ์ต้องสแกนได้ครบ 3 ใบ: ' + found.length); assert.equal(new Set(found).size, 3);
    await a.emulateMedia({ media: 'screen' });
    const m = await session(A, { ...devices['iPhone 13'] }); await openShop(m, 'ร้านดอกไม้มีโลโก้'); const f3 = path.join(SHOTS, 'qr-logo-mobile.png');
    await m.locator('#sheetWrap').screenshot({ path: f3 }); assert.equal(scan(f3).filter(u => u.includes('/q/')).length, 3, 'จอมือถือต้องสแกนได้ครบ'); await m.context().close();
  }
  // จอแคบ 320–390px ที่มี QR เต็มแถว 5 ใบ: ต้องไม่ล้นจอ
  await a.fill('#cnt', '5'); await a.click('#mkB'); await a.waitForFunction(() => document.querySelectorAll('#sheet .tag').length === 8);
  for (const w of [320, 360, 390]) { const n = await session(A, { viewport: { width: w, height: 700 } }); await openShop(n, 'ร้านดอกไม้มีโลโก้');
    const o = await n.evaluate(() => ({ page: document.documentElement.scrollWidth - innerWidth, tag: Math.max(...[...document.querySelectorAll('#sheet .tag')].map(t => t.getBoundingClientRect().right)) - document.getElementById('sheet').getBoundingClientRect().right }));
    assert.ok(o.page <= 0 && o.tag <= 1, 'ล้นจอที่ ' + w + 'px ' + JSON.stringify(o)); await n.context().close(); }
  step('QR ที่มีโลโก้สแกนได้ทั้งบนจอ หน้าพิมพ์ และจอมือถือ' + (zbar ? '' : ' (ข้ามการสแกน: ไม่มี zbarimg)'));

  // ---------- 4. การ์ด: ร้านที่มีโลโก้มีแถบล่าง ร้านที่ไม่มีไม่มีแถบ ----------
  await fillCard(codeList[0], 'คุณแม่');
  const v = await session(null, { ...devices['iPhone 13'] });
  await v.goto(base + '/card.html?c=' + codeList[0]); await v.waitForSelector('#shopBar');
  assert.equal(await v.textContent('#shopBar span'), 'ร้านดอกไม้มีโลโก้');
  const box = await v.evaluate(() => { const b = document.getElementById('shopBar').getBoundingClientRect(), h = document.getElementById('hint').getBoundingClientRect(), a = document.getElementById('app').getBoundingClientRect();
    return { barTop: b.top, barBottom: b.bottom, hintBottom: h.bottom, appBottom: a.bottom, left: b.left, right: b.right, w: innerWidth }; });
  assert.ok(box.hintBottom <= box.barTop, 'แถบโลโก้ต้องไม่ทับข้อความ "แตะเพื่อไปต่อ" ' + JSON.stringify(box));
  assert.ok(box.barBottom <= box.appBottom && box.left >= 0 && box.right <= box.w, JSON.stringify(box));
  await v.screenshot({ path: path.join(SHOTS, 'L2-card-bar.png') });
  await v.mouse.click(box.w - 20, box.barTop + 8); await v.waitForTimeout(700); // แตะแนวเดียวกับแถบต้องยังเปลี่ยนหน้าได้
  assert.equal(await v.evaluate(() => [...document.querySelectorAll('.slide')].findIndex(s => s.classList.contains('on'))), 1);
  assert.equal(await v.evaluate(() => getComputedStyle(document.getElementById('shopBar')).opacity), '0', 'หน้าคำอวยพรต้องไม่มีแถบทับ');
  assert.deepEqual(v.errors, []);
  const b = await session(B); await openShop(b, 'ร้านเค้กไม่มีโลโก้'); await b.fill('#cnt', '1'); await b.click('#mkB'); await b.waitForFunction(() => document.querySelectorAll('#sheet .tag').length === 1);
  const codeB = (await codes(b))[0]; await fillCard(codeB, 'คุณพ่อ');
  const v2 = await session(null, { ...devices['iPhone 13'] }); await v2.goto(base + '/card.html?c=' + codeB); await v2.waitForFunction(() => document.querySelector('.nm').textContent === 'คุณพ่อ'); await v2.waitForTimeout(800);
  assert.equal(await v2.locator('#shopBar').count(), 0); assert.equal(await v2.evaluate(() => document.getElementById('app').classList.contains('has-shop')), false);
  step('การ์ดร้านที่มีโลโก้มีแถบล่าง ไม่ทับข้อความ แตะผ่านได้ · ร้านที่ไม่มีโลโก้การ์ดเหมือนเดิม');

  // ---------- 5. ร้านอื่นและคนนอกแก้โลโก้ร้าน A ไม่ได้ ----------
  const logoDoc = { writes: [{ update: { name: 'projects/' + PJ + '/databases/(default)/documents/shopLogos/' + SA, fields: { data: { stringValue: 'data:image/png;base64,AAAA' } } }, updateTransforms: [{ fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' }] }] };
  for (const h of [{ Authorization: 'Bearer ' + token(B) }, {}]) {
    assert.equal((await fetch(DOCS + ':commit', { method: 'POST', headers: { 'Content-Type': 'application/json', ...h }, body: JSON.stringify(logoDoc) })).status, 403);
    assert.equal((await fetch(DOCS + '/shopLogos/' + SA, { method: 'DELETE', headers: h })).status, 403);
  }
  step('ร้านอื่นและคนไม่ล็อกอินตั้งหรือลบโลโก้ร้าน A ไม่ได้');

  // ---------- แพ็กหมดอายุ: การ์ดที่กรอกไว้แล้วยังมีโลโก้ แต่สร้าง QR ใหม่ไม่ได้ ----------
  const setExp = async ms => assert.equal((await adminFetch('/shops/' + SA + '?updateMask.fieldPaths=expiresAt', { method: 'PATCH',
    body: JSON.stringify({ fields: { expiresAt: { timestampValue: new Date(Date.now() + ms).toISOString() } } }) })).status, 200);
  await setExp(-864e5);
  await v.goto(base + '/card.html?c=' + codeList[0]); await v.waitForSelector('#shopBar');
  assert.equal(await v.textContent('#shopBar span'), 'ร้านดอกไม้มีโลโก้');
  await openShop(a, 'ร้านดอกไม้มีโลโก้'); await tab(a, 'qr');
  assert.equal(await a.isDisabled('#mkB'), true, 'ร้านหมดอายุต้องสร้าง QR ใหม่ไม่ได้');
  assert.equal(await a.locator('#sheet .tag').count(), 0, 'ร้านหมดอายุต้องไม่มี QR ให้พิมพ์');
  await setExp(30 * 864e5);
  step('แพ็กหมดอายุ: การ์ดที่กรอกแล้วยังมีโลโก้ สร้างหรือพิมพ์ QR ใหม่ไม่ได้');

  // ---------- 6. ลบโลโก้ → กลับเป็นแบบเดิม ----------
  await openShop(a, 'ร้านดอกไม้มีโลโก้'); await tab(a, 'settings'); assert.equal(await a.isVisible('#lgDel'), true);
  await a.click('#lgDel'); await a.waitForFunction(() => document.getElementById('lgOk').textContent.includes('ลบโลโก้แล้ว'));
  assert.equal(await a.locator('#sheet .qlg').count(), 0); assert.equal((await adminFetch('/shopLogos/' + SA)).status, 404);
  await v.goto(base + '/card.html?c=' + codeList[0]); await v.waitForFunction(() => document.querySelector('.nm').textContent === 'คุณแม่'); await v.waitForTimeout(800);
  assert.equal(await v.locator('#shopBar').count(), 0);
  assert.deepEqual(a.errors, []);
  step('ลบโลโก้แล้ว QR และการ์ดกลับเป็นแบบไม่มีโลโก้');

  await browser.close(); server.close();
  console.log('ผ่านทั้งหมด · ภาพอยู่ที่ ' + SHOTS);
}
main().catch(e => { console.error(e); process.exit(1); });
