// โลโก้โหลดไม่สำเร็จต้องไม่ทำให้ร้านพิมพ์ QR ทั้งชุดโดยไม่มีโลโก้โดยไม่รู้ตัว · cd tests && npm run logoguard  (BROWSER=webkit ได้)
const fs = require('node:fs'), path = require('node:path'), os = require('node:os'), { execFileSync } = require('node:child_process');
const { engine, devices, token, adminFetch, serve, wipe, seedShop, session, step, assert } = require('./lib.js');
const SHOTS = process.env.SHOTS || fs.mkdtempSync(path.join(os.tmpdir(), 'sj-logoguard-'));
const A = 'owneraaaa1', B = 'ownerbbbb2', SA = 'shopaaaaaaa1', SB = 'shopbbbbbbb2';
const WARN = 'โหลดโลโก้ร้านไม่สำเร็จ กรุณาลองใหม่ก่อนพิมพ์ QR';
let zbar = true; try { execFileSync('zbarimg', ['--version'], { stdio: 'ignore' }); } catch (e) { zbar = false; }
const scan = file => { try { return execFileSync('zbarimg', ['-q', '--raw', file], { encoding: 'utf8' }).trim().split('\n').filter(Boolean); } catch (e) { return []; } };
const isLogoGet = r => r.method() === 'GET' && r.url().includes('/shopLogos/');
// โลโก้สังเคราะห์ 64x64 (JPEG จริง วาดในเบราว์เซอร์)
async function makeLogo(browser) {
  const p = await (await browser.newContext()).newPage();
  const d = await p.evaluate(() => { const c = document.createElement('canvas'); c.width = c.height = 256; const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, 256, 256);
    x.fillStyle = '#4a1d3d'; x.beginPath(); x.arc(128, 128, 100, 0, 7); x.fill(); return c.toDataURL('image/jpeg', .8); });
  await p.context().close(); return d;
}

async function main() {
  const { server, base } = await serve();
  await wipe(); await seedShop(SA, A, 'ร้านดอกไม้มีโลโก้'); await seedShop(SB, B, 'ร้านเค้กไม่มีโลโก้');
  const browser = await engine.launch();
  const LOGO = await makeLogo(browser);
  const open = async (uid, opt) => {
    const s = await session(browser, uid, opt);
    await s.ctx.route('https://identitytoolkit.googleapis.com/**', route => { const em = JSON.parse(route.request().postData()).email, u = em.startsWith('b') ? B : A;
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ idToken: token(u), localId: u }) }); });
    // นับการเรียก window.print และจดสภาพหน้าตอนนั้น (ไม่เปิดหน้าต่างพิมพ์จริง)
    await s.page.addInitScript(() => { window.__prints = []; window.print = () => window.__prints.push({ blocked: document.body.classList.contains('printstop'),
      tags: document.querySelectorAll('#sheet .tag').length, logos: document.querySelectorAll('#sheet .qlg').length,
      ready: [...document.querySelectorAll('#sheet img')].every(i => i.complete && i.naturalWidth > 0) }); });
    return s;
  };
  const ready = (p, name) => p.waitForFunction(n => document.getElementById('sn').textContent.includes(n) && document.querySelectorAll('#list tr').length > 0 && !document.getElementById('prB').disabled, name);
  const prints = p => p.evaluate(() => window.__prints.length);
  const state = p => p.evaluate(() => ({ st: logoState, warn: document.getElementById('lgWarn').innerText.trim(), warnShown: !document.getElementById('lgWarn').classList.contains('hide'),
    stop: document.body.classList.contains('printstop'), logos: document.querySelectorAll('#sheet .qlg').length, tags: document.querySelectorAll('#sheet .tag').length,
    load: document.getElementById('lgLoad').textContent, prDisabled: document.getElementById('prB').disabled }));
  // หน้าพิมพ์จริง (สื่อ print): ดูว่าแผ่น QR ถูกซ่อนและมีข้อความเตือนแทนหรือไม่
  const printView = async p => { await p.emulateMedia({ media: 'print' });
    const v = await p.evaluate(() => ({ sheet: getComputedStyle(document.getElementById('sheetWrap')).display !== 'none', stop: getComputedStyle(document.getElementById('printStop')).display !== 'none' }));
    await p.emulateMedia({ media: 'screen' }); return v; };
  const nativePrintKey = async p => { for (const k of ['Control+p', 'Meta+p']) await p.keyboard.press(k); };

  // ---------- 1. ร้านไม่ได้ตั้งโลโก้ (404): ไม่มีคำเตือน พิมพ์ได้ตามปกติ QR แบบเดิม ----------
  const a = await open(A), p = a.page;
  await p.goto(base + '/shop.html'); await ready(p, 'ร้านดอกไม้มีโลโก้');
  await p.fill('#cnt', '3'); await p.click('#mkB'); await p.waitForFunction(() => document.querySelectorAll('#sheet .tag').length === 3 && !document.getElementById('prB').disabled);
  let st = await state(p);
  assert.deepEqual([st.st, st.warnShown, st.stop, st.logos, st.load], ['none', false, false, 0, '']);
  const plainModules = await p.evaluate(() => { const u = 'https://sendjoy.store/q/' + document.querySelector('#sheet .tag small').textContent.split(' · ').pop();
    const q = qrcode(0, 'M'); q.addData(u); q.make(); return [q.getModuleCount() * 4, document.querySelector('#sheet .tag img').naturalWidth]; });
  assert.equal(plainModules[0], plainModules[1], 'ไม่มีโลโก้: QR ต้องเป็นระดับ M แบบเดิม');
  await p.click('#prB'); await p.waitForFunction(() => window.__prints.length === 1);
  assert.deepEqual(await p.evaluate(() => window.__prints[0]), { blocked: false, tags: 3, logos: 0, ready: true });
  assert.deepEqual(await printView(p), { sheet: true, stop: false });
  step('404 ไม่มีโลโก้: ไม่เตือน พิมพ์ได้ QR ระดับ M แบบเดิม');

  // ---------- 2. HTTP 500 และเน็ตหลุด: เตือนข้างปุ่มพิมพ์ กดพิมพ์และ Ctrl/Cmd+P ไม่ได้แผ่น QR ----------
  const put = await adminFetch('/shopLogos/' + SA, { method: 'PATCH', body: JSON.stringify({ fields: { data: { stringValue: LOGO } } }) }); assert.equal(put.status, 200);
  for (const [label, f] of [['HTTP 500', 500], ['เน็ตหลุด', 'drop']]) {
    a.fault = r => isLogoGet(r) ? f : null;
    await p.click('button[onclick="load()"]'); await p.waitForFunction(() => logoState === 'error');
    st = await state(p);
    assert.ok(st.warnShown && st.warn.startsWith(WARN), label + ': ' + st.warn);
    assert.deepEqual([st.stop, st.logos, st.load, st.prDisabled], [true, 0, WARN, false], label);
    assert.ok(await p.isVisible('#lgRetry') && await p.isVisible('#lgSkip'));
    assert.deepEqual([await p.textContent('#lgRetry'), await p.textContent('#lgSkip')], ['ลองโหลดอีกครั้ง', 'พิมพ์โดยไม่มีโลโก้']);
    const near = await p.evaluate(() => { const w = document.getElementById('lgWarn').getBoundingClientRect(), b = document.getElementById('prB').getBoundingClientRect(); return w.top - b.bottom; });
    assert.ok(near >= 0 && near < 40, 'คำเตือนต้องอยู่ติดปุ่มพิมพ์: ' + near);
    const n = await prints(p);
    await p.click('#prB'); await nativePrintKey(p); await p.waitForTimeout(300);
    assert.equal(await prints(p), n, label + ': ต้องไม่เปิดหน้าพิมพ์');
    assert.deepEqual(await printView(p), { sheet: false, stop: true }, label + ': ถ้าสั่งพิมพ์จากเมนูเบราว์เซอร์ ต้องได้ข้อความเตือน ไม่ใช่แผ่น QR');
  }
  await p.screenshot({ path: path.join(SHOTS, 'G1-logo-failed.png'), fullPage: true });
  // หน้าร้านแบบแท็บ: คำเตือนอยู่ในแท็บ QR (แท็บแรก) ร้านไม่ต้องเปิดแท็บโลโก้เพื่อรู้ว่าพิมพ์ไม่ได้ และสั่งพิมพ์จากแท็บอื่นจะพากลับมาที่คำเตือน
  assert.equal(await p.evaluate(() => document.getElementById('main').dataset.view), 'qr');
  assert.ok(await p.evaluate(() => !!document.getElementById('lgWarn').closest('#v-qr')), 'คำเตือนต้องอยู่ในแท็บ QR');
  assert.ok(await p.isVisible('#lgWarn'));
  for (const w of [320, 390, 768, 1024, 1440]) { await p.setViewportSize({ width: w, height: 900 });
    const o = await p.evaluate(() => ({ over: document.documentElement.scrollWidth - innerWidth, r: document.getElementById('lgWarn').getBoundingClientRect().right - innerWidth }));
    assert.ok(o.over <= 0 && o.r <= 0 && await p.isVisible('#lgRetry') && await p.isVisible('#lgSkip'), 'คำเตือนล้นจอที่ ' + w + 'px ' + JSON.stringify(o));
    if (w === 390) await p.screenshot({ path: path.join(SHOTS, 'G1-logo-failed-390.png') }); }
  await p.setViewportSize({ width: 1200, height: 900 });
  await p.evaluate(() => { location.hash = '#settings'; }); await p.waitForFunction(() => document.getElementById('main').dataset.view === 'settings');
  assert.equal(await p.textContent('#lgLoad'), WARN);
  const nTab = await prints(p); await p.keyboard.press('Control+p'); await p.waitForFunction(() => document.getElementById('main').dataset.view === 'qr');
  assert.ok(await p.isVisible('#lgWarn')); assert.equal(await prints(p), nTab);
  assert.equal(await p.evaluate(() => document.activeElement.id), 'lgWarn', 'โฟกัสต้องไปที่คำเตือน');
  step('HTTP 500 และเน็ตหลุด: เตือนข้างปุ่มพิมพ์ พิมพ์ไม่ได้ทั้งจากปุ่มและ Ctrl/Cmd+P');

  // ---------- 3. ยืนยันพิมพ์โดยไม่มีโลโก้: พิมพ์ได้ครั้งนั้นครั้งเดียว ----------
  let n = await prints(p);
  await p.click('#lgSkip'); await p.waitForFunction(k => window.__prints.length === k + 1, n);
  assert.deepEqual(await p.evaluate(() => window.__prints.at(-1)), { blocked: false, tags: 3, logos: 0, ready: true });
  await p.evaluate(() => dispatchEvent(new Event('afterprint')));
  st = await state(p); assert.deepEqual([st.stop, st.warnShown], [true, true], 'หลังพิมพ์เสร็จต้องกลับมากันพิมพ์เหมือนเดิม');
  await p.click('#prB'); await p.waitForTimeout(200); assert.equal(await prints(p), n + 1);
  step('กด "พิมพ์โดยไม่มีโลโก้" แล้วพิมพ์ได้ 1 ครั้ง จากนั้นกลับมาเตือนเหมือนเดิม');

  // ---------- 4. ลองโหลดอีกครั้งสำเร็จ: คำเตือนหาย โลโก้ขึ้น พิมพ์ได้ QR ระดับ H ----------
  a.fault = null;
  await p.click('#lgRetry'); await p.waitForFunction(() => logoState === 'ok');
  st = await state(p);
  assert.deepEqual([st.warnShown, st.warn, st.stop, st.logos, st.load], [false, '', false, 3, '']);
  assert.equal(await p.textContent('#lgErr'), '');
  const hModules = await p.evaluate(() => { const u = 'https://sendjoy.store/q/' + document.querySelector('#sheet .tag small').textContent.split(' · ').pop();
    const q = qrcode(0, 'H'); q.addData(u); q.make(); return [q.getModuleCount() * 4, document.querySelector('#sheet .tag .qrw > img').naturalWidth]; });
  assert.equal(hModules[0], hModules[1], 'มีโลโก้: QR ต้องเป็นระดับ H');
  n = await prints(p); await p.click('#prB'); await p.waitForFunction(k => window.__prints.length === k + 1, n);
  assert.deepEqual(await p.evaluate(() => window.__prints.at(-1)), { blocked: false, tags: 3, logos: 3, ready: true });
  // รีเฟรชทั้งหน้าหลังเคยล้มเหลวก็ต้องไม่เหลือคำเตือนค้าง
  a.fault = r => isLogoGet(r) ? 500 : null; await p.click('button[onclick="load()"]'); await p.waitForFunction(() => logoState === 'error');
  a.fault = null; await p.click('button[onclick="load()"]'); await p.waitForFunction(() => logoState === 'ok');
  st = await state(p); assert.deepEqual([st.warnShown, st.stop, st.load, st.logos], [false, false, '', 3]);
  await p.screenshot({ path: path.join(SHOTS, 'G2-logo-ok.png'), fullPage: true });
  step('ลองโหลดอีกครั้งหรือรีเฟรชสำเร็จ: คำเตือนเก่าหายหมด QR ระดับ H มีโลโก้ พิมพ์ได้');

  // ---------- 5. กำลังโหลดโลโก้: ปุ่มพิมพ์ถูกปิด Ctrl/Cmd+P ไม่ได้แผ่น QR ----------
  a.fault = r => isLogoGet(r) ? { delay: 1500 } : null;
  n = await prints(p);
  await p.click('button[onclick="load()"]'); await p.waitForFunction(() => logoState === 'loading');
  st = await state(p); assert.deepEqual([st.prDisabled, st.stop, st.warnShown], [true, true, true]); assert.match(st.warn, /กำลังโหลดโลโก้ร้าน/);
  await p.evaluate(() => printQR()); await nativePrintKey(p);
  assert.deepEqual(await printView(p), { sheet: false, stop: true });
  assert.equal(await prints(p), n, 'ระหว่างโหลดต้องไม่พิมพ์');
  await p.waitForFunction(() => logoState === 'ok' && !document.getElementById('prB').disabled); a.fault = null;
  await p.click('#prB'); await p.waitForFunction(k => window.__prints.length === k + 1, n);
  step('ระหว่างโหลดโลโก้พิมพ์ไม่ได้ โหลดเสร็จแล้วพิมพ์ได้');

  // ---------- 6. สแกน QR จริง: มีและไม่มีโลโก้ บนเดสก์ท็อป มือถือ และหน้าพิมพ์ ----------
  if (zbar) {
    const b0 = await open(B); await b0.page.goto(base + '/shop.html'); await ready(b0.page, 'ร้านเค้กไม่มีโลโก้');
    await b0.page.fill('#cnt', '2'); await b0.page.click('#mkB'); await b0.page.waitForFunction(() => document.querySelectorAll('#sheet .tag').length === 2); await b0.ctx.close();
    for (const [uid, name, count, logos] of [[A, 'ร้านดอกไม้มีโลโก้', 3, 3], [B, 'ร้านเค้กไม่มีโลโก้', 2, 0]]) {
      for (const [label, opt] of [['desktop', { viewport: { width: 1280, height: 900 } }], ['mobile', { device: 'iPhone 13' }]]) {
        const v = await open(uid, opt); await v.page.goto(base + '/shop.html'); await ready(v.page, name);
        await v.page.waitForFunction(k => document.querySelectorAll('#sheet .tag').length === k, count);
        assert.equal(await v.page.locator('#sheet .qlg').count(), logos);
        const f = path.join(SHOTS, 'scan-' + uid + '-' + label + '.png'); await v.page.locator('#sheetWrap').screenshot({ path: f });
        const found = new Set(scan(f).filter(u => /^https:\/\/sendjoy\.store\/q\/[a-z0-9]{10}$/.test(u)));
        assert.equal(found.size, count, name + ' ' + label + ': สแกนได้ ' + found.size + '/' + count);
        if (label === 'desktop') { await v.page.emulateMedia({ media: 'print' }); const f2 = path.join(SHOTS, 'scan-' + uid + '-print.png'); await v.page.screenshot({ path: f2, fullPage: true });
          const fp = new Set(scan(f2).filter(u => u.includes('/q/'))); assert.equal(fp.size, count, name + ' หน้าพิมพ์: สแกนได้ ' + fp.size + '/' + count); }
        await v.ctx.close();
      }
    }
  }
  step('สแกน QR ได้ครบทั้งมีและไม่มีโลโก้ บนเดสก์ท็อป มือถือ และหน้าพิมพ์' + (zbar ? '' : ' (ข้าม: ไม่มี zbarimg)'));

  // ---------- 7. ออกจากระบบและสลับร้าน: โลโก้ร้านเดิมต้องไม่ตามไปร้านใหม่ แม้คำตอบเก่ามาถึงทีหลัง ----------
  await p.click('button[onclick="logout()"]');
  assert.deepEqual(await p.evaluate(() => [logo, logoState, document.getElementById('sheet').innerHTML, document.getElementById('lgPv').innerHTML, document.body.classList.contains('printstop')]), ['', 'idle', '', '', false]);
  await p.fill('#em', 'b@example.com'); await p.fill('#pw', 'x'); await p.click('#login button'); await ready(p, 'ร้านเค้กไม่มีโลโก้');
  await p.waitForFunction(() => document.querySelectorAll('#sheet .tag').length === 2);
  st = await state(p); assert.deepEqual([st.st, st.logos, st.warnShown, st.stop], ['none', 0, false, false]);
  assert.equal(await p.locator('#lgPv img').count(), 0);
  // กลับไปร้าน A โดยให้คำตอบโลโก้ของ A ช้า แล้วสลับไปร้าน B ก่อนคำตอบมาถึง
  await p.click('button[onclick="logout()"]');
  a.fault = r => isLogoGet(r) && r.url().includes(SA) ? { delay: 2000 } : null;
  await p.fill('#em', 'a@example.com'); await p.click('#login button'); await p.waitForFunction(() => logoState === 'loading' && shop && shop.id === 'shopaaaaaaa1');
  await p.click('button[onclick="logout()"]');
  await p.fill('#em', 'b@example.com'); await p.click('#login button'); await ready(p, 'ร้านเค้กไม่มีโลโก้');
  await p.waitForTimeout(2600); // รอให้คำตอบเก่าของร้าน A มาถึง
  st = await state(p); assert.deepEqual([st.st, st.logos, st.tags, st.stop], ['none', 0, 2, false], 'คำตอบเก่าของร้าน A ต้องถูกทิ้ง');
  assert.equal(await p.evaluate(() => logo), ''); assert.equal(await p.locator('#lgPv img').count(), 0);
  assert.ok((await p.textContent('#sheet')).includes('ร้านเค้กไม่มีโลโก้') && !(await p.textContent('#sheet')).includes('ร้านดอกไม้'));
  n = await prints(p); await p.click('#prB'); await p.waitForFunction(k => window.__prints.length === k + 1, n);
  assert.deepEqual(await p.evaluate(() => window.__prints.at(-1)), { blocked: false, tags: 2, logos: 0, ready: true });
  a.fault = null;
  assert.deepEqual(a.errors, []);
  step('ออกจากระบบและสลับร้าน: ไม่มีโลโก้ร้านเดิมค้าง และคำตอบเก่าถูกทิ้ง');

  // ---------- 8. ร้านอื่นและคนไม่ล็อกอินยังแก้โลโก้ร้าน A ไม่ได้ ----------
  for (const h of [{ Authorization: 'Bearer ' + token(B) }, {}]) {
    const r = await fetch('http://' + (process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8080') + '/v1/projects/demo-sendjoy/databases/(default)/documents/shopLogos/' + SA, { method: 'DELETE', headers: h });
    assert.equal(r.status, 403);
  }
  assert.equal((await adminFetch('/shopLogos/' + SA)).status, 200);
  step('ร้านอื่นและคนไม่ล็อกอินลบโลโก้ร้าน A ไม่ได้');

  await browser.close(); server.close();
  console.log('ผ่านทั้งหมด · ภาพอยู่ที่ ' + SHOTS);
}
main().catch(e => { console.error(e); process.exit(1); });
