// การ์ดตัวอย่างบนหน้าแรก: กดได้ทุกครั้ง ไม่สร้าง iframe ซ้อน มีทางสำรองเมื่อโหลดไม่ได้ · cd tests && npm run preview  (BROWSER=webkit ได้)
// ไม่แตะ Firestore จริง: ทุกคำขอไป firestore.googleapis.com ถูกตอบด้วยการ์ดสังเคราะห์ในเทสต์นี้
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
const { engine, devices, serve, step, assert } = require('./lib.js');
const SHOTS = process.env.SHOTS || fs.mkdtempSync(path.join(os.tmpdir(), 'sj-preview-'));
const CARD = { name: 'projects/wishcard-af648/databases/(default)/documents/cards/nfubc529', fields: { name: { stringValue: 'คุณตัวอย่าง' }, wish: { stringValue: 'สุขสันต์วันเกิด\nขอให้มีความสุขมากๆ' },
  theme: { stringValue: 'pink' }, title: { stringValue: 'สุขสันต์วันเกิด' }, from: { stringValue: 'ร้านตัวอย่าง' } } };

async function main() {
  const { server, base } = await serve();
  const browser = await engine.launch();
  let external = [];
  async function open(opt, cardFault) {
    const ctx = await browser.newContext(opt);
    const state = { cardFault: cardFault || null, cardLoads: 0 };
    await ctx.route(u => !u.href.startsWith(base), route => {
      const u = route.request().url();
      if (u.includes('firestore.googleapis.com')) { if (route.request().method() === 'GET' && u.includes('/cards/nfubc529')) return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(CARD) });
        return route.fulfill({ status: 200, contentType: 'application/json', body: '{}' }); }
      external.push(u); return route.abort();
    });
    await ctx.route(base + '/card.html*', route => { state.cardLoads++;
      if (state.cardFault === 'drop') return route.abort('internetdisconnected');
      if (state.cardFault === 500) return route.fulfill({ status: 500, contentType: 'text/html', body: '<h1>error</h1>' });
      return route.continue(); });
    const page = await ctx.newPage(); page.errors = []; page.on('pageerror', e => page.errors.push(e.message));
    await page.goto(base + '/index.html'); await page.waitForSelector('#play');
    return { page, state, ctx };
  }
  const frames = p => p.locator('#screen iframe').count();
  const playing = p => p.waitForFunction(() => { const f = document.querySelector('#screen iframe'); return f && f.contentDocument && f.contentDocument.getElementById('app') && !document.getElementById('screen').hasAttribute('aria-busy'); });
  const slide = p => p.evaluate(() => [...document.querySelector('#screen iframe').contentDocument.querySelectorAll('.slide')].findIndex(s => s.classList.contains('on')));
  const inView = p => p.evaluate(() => { const r = document.getElementById('screen').getBoundingClientRect(); return r.top < innerHeight && r.bottom > 0 && r.top > -r.height / 2; });
  const settle = p => p.waitForTimeout(650); // เกินช่วงกันกดรัว 500ms

  for (const [label, opt] of [['desktop', { viewport: { width: 1440, height: 900 } }], ['mobile', { ...devices['iPhone 13'] }]]) {
    const { page: p, state, ctx } = await open(opt);
    // ---------- กดครั้งแรก ----------
    assert.equal(await frames(p), 0, 'ก่อนกดต้องยังไม่โหลดการ์ด');
    assert.equal(await p.getAttribute('#try', 'href'), '/c/nfubc529');
    await p.click('#try'); await playing(p);
    assert.equal(await frames(p), 1); assert.ok(await inView(p), label + ': ต้องเลื่อนมาที่การ์ด');
    assert.equal(await p.getAttribute('#screen iframe', 'src'), 'card.html?id=nfubc529');
    assert.equal(await p.getAttribute('#screen iframe', 'title'), 'การ์ดอวยพรตัวอย่าง');
    assert.equal(await p.evaluate(() => document.activeElement.tagName), 'IFRAME', 'โฟกัสต้องอยู่ที่การ์ด');
    assert.ok(await p.isVisible('#replay') && await p.isVisible('#demoOpen')); assert.equal(await p.isVisible('#play'), false);
    assert.equal(await p.getAttribute('#demoOpen', 'href'), '/c/nfubc529');
    assert.equal(await slide(p), 0);
    step(label + ': กดครั้งแรก การ์ดเล่นในหน้า เลื่อนมาให้เห็น โฟกัสอยู่ที่การ์ด');

    // ---------- กดครั้งที่ 2 และ 3: เล่นใหม่ทุกครั้ง ไม่มี iframe ซ้อน ----------
    for (const [n, sel] of [[2, '#try'], [3, '#replay']]) {
      await settle(p);
      // ไปหน้าถัดไปของการ์ดก่อน เพื่อดูว่ากดแล้วกลับไปเริ่มต้นจริง
      const box = await p.locator('#screen').boundingBox(); await p.mouse.click(box.x + box.width - 20, box.y + box.height - 40); await p.waitForTimeout(700);
      const moved = await slide(p);
      await p.evaluate(() => scrollTo(0, document.body.scrollHeight));
      const before = state.cardLoads;
      await p.evaluate(s => document.querySelector(s).click(), sel);
      await p.waitForFunction(() => document.getElementById('screen').hasAttribute('aria-busy') === false); await playing(p);
      assert.equal(state.cardLoads, before + 1, label + ' ครั้งที่ ' + n + ': ต้องโหลดการ์ดใหม่ 1 ครั้ง');
      assert.equal(await frames(p), 1, 'ต้องมี iframe เดียว');
      assert.equal(await slide(p), 0, label + ' ครั้งที่ ' + n + ': ต้องเริ่มที่หน้าแรก (ก่อนกดอยู่หน้า ' + moved + ')');
      await p.waitForFunction(() => { const r = document.getElementById('screen').getBoundingClientRect(); return r.top < innerHeight && r.bottom > 0; });
    }
    step(label + ': กดครั้งที่ 2 และ 3 เล่นใหม่ตั้งแต่ต้นทุกครั้ง มี iframe เดียว');

    // ---------- เล่นจนจบแล้วเล่นใหม่ ----------
    await settle(p);
    const total = await p.evaluate(() => document.querySelector('#screen iframe').contentDocument.querySelectorAll('.slide').length);
    // เล่นการ์ดจริงจนถึงหน้าสุดท้าย: แตะไปต่อ เป่าเทียนเมื่อถึงหน้าเค้ก หน้าขูดใช้ตัวแปรของการ์ดบอกว่าขูดเสร็จแล้ว
    const fr = p.frameLocator('#screen iframe');
    for (let k = 0; k < 14; k++) {
      const cur = await p.evaluate(() => { const d = document.querySelector('#screen iframe').contentDocument, s = d.querySelector('.slide.on'); return { end: s.hasAttribute('data-end'), id: s.id, sc: !!s.querySelector('#scWrap') }; });
      if (cur.end) break;
      if (cur.id === 'cakeS') { await fr.locator('#cake').click({ force: true }); await p.waitForTimeout(2200); continue; }
      if (cur.sc) await p.evaluate(() => { document.querySelector('#screen iframe').contentWindow.scDone = true; });
      const bx = await p.locator('#screen').boundingBox(); await p.mouse.click(bx.x + bx.width - 20, bx.y + 60); await p.waitForTimeout(500);
    }
    assert.ok(await p.evaluate(() => document.querySelector('#screen iframe').contentDocument.querySelector('.slide.on').hasAttribute('data-end')), label + ': ต้องเล่นถึงหน้าสุดท้ายของการ์ด (อยู่หน้า ' + (await slide(p) + 1) + '/' + total + ')');
    await p.focus('#replay'); await p.keyboard.press('Enter'); await playing(p);
    assert.equal(await slide(p), 0); assert.equal(await frames(p), 1);
    step(label + ': การ์ดจบแล้ว (หน้าสุดท้าย ' + total + '/' + total + ') กด Enter ที่ "เล่นใหม่ตั้งแต่ต้น" กลับไปหน้าแรก');

    // ---------- กดรัวๆ ----------
    await settle(p);
    const b2 = state.cardLoads;
    await p.evaluate(() => { for (let i = 0; i < 8; i++) { document.getElementById('try').click(); document.getElementById('replay').click(); } });
    await playing(p); await p.waitForTimeout(400);
    assert.equal(state.cardLoads, b2 + 1, label + ': กด 16 ครั้งติดกันต้องเริ่มเล่นใหม่ครั้งเดียว'); assert.equal(await frames(p), 1);
    assert.deepEqual(p.errors, []);
    step(label + ': กดรัว 16 ครั้ง เล่นใหม่ครั้งเดียว ไม่มี iframe ซ้อน');
    if (label === 'desktop') await p.screenshot({ path: path.join(SHOTS, 'P1-preview-desktop.png') }); else await p.screenshot({ path: path.join(SHOTS, 'P1-preview-mobile.png') });
    await ctx.close();

    // ---------- โหลดการ์ดในหน้าไม่ได้: มีข้อความและลิงก์สำรอง แล้วลองใหม่ได้ ----------
    for (const fault of [500, 'drop']) {
      const x = await open(opt, fault), q = x.page;
      await q.click('#play');
      await q.waitForFunction(() => /เล่นการ์ดตัวอย่างในหน้านี้ไม่ได้/.test(document.getElementById('demoMsg').textContent));
      assert.equal(await frames(q), 0, 'iframe ที่เสียต้องถูกเอาออก');
      assert.ok(await q.isVisible('#play') && await q.isVisible('#demoOpen')); assert.equal(await q.isVisible('#replay'), false);
      assert.equal(await q.getAttribute('#demoOpen', 'href'), '/c/nfubc529'); assert.equal(await q.getAttribute('#demoOpen', 'target'), '_blank');
      assert.ok(await q.isVisible('#screen img'), 'ภาพการ์ดตัวอย่างต้องยังอยู่');
      if (fault === 500 && label === 'mobile') await q.screenshot({ path: path.join(SHOTS, 'P2-preview-fallback-mobile.png') });
      x.state.cardFault = null; await settle(q);
      await q.click('#play'); await playing(q);
      assert.equal(await frames(q), 1); assert.equal(await q.textContent('#demoMsg'), ''); assert.equal(await slide(q), 0);
      assert.deepEqual(q.errors, []);
      await x.ctx.close();
    }
    step(label + ': โหลดการ์ดไม่ได้ (500 และเน็ตหลุด) มีข้อความและลิงก์สำรอง กดลองใหม่แล้วเล่นได้');
  }

  // ---------- ลดการเคลื่อนไหว + คีย์บอร์ด ----------
  const r = await open({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' });
  await r.page.evaluate(() => { window.__sv = []; const o = Element.prototype.scrollIntoView; Element.prototype.scrollIntoView = function (a) { window.__sv.push(a && a.behavior); return o.call(this, a); }; });
  await r.page.focus('#try'); await r.page.keyboard.press('Enter'); await playing(r.page);
  assert.deepEqual(await r.page.evaluate(() => window.__sv), ['auto'], 'ตั้งค่าลดการเคลื่อนไหว: ต้องไม่เลื่อนแบบ smooth');
  assert.equal(await frames(r.page), 1);
  await r.ctx.close();
  const k = await open({ viewport: { width: 1280, height: 800 } });
  await k.page.evaluate(() => { window.__sv = []; const o = Element.prototype.scrollIntoView; Element.prototype.scrollIntoView = function (a) { window.__sv.push(a && a.behavior); return o.call(this, a); }; });
  await k.page.focus('#play'); await k.page.keyboard.press('Space'); await playing(k.page);
  assert.deepEqual(await k.page.evaluate(() => window.__sv), ['smooth']);
  await k.ctx.close();
  step('คีย์บอร์ด (Enter, Space) ใช้ได้ และเคารพการตั้งค่าลดการเคลื่อนไหว');

  // ---------- ไม่มีสคริปต์: ลิงก์ยังพาไปการ์ดตัวอย่าง ----------
  const nj = await browser.newContext({ javaScriptEnabled: false }); const np = await nj.newPage();
  await np.goto(base + '/index.html');
  assert.equal(await np.getAttribute('#try', 'href'), '/c/nfubc529');
  await nj.close();
  step('ปิดสคริปต์: ปุ่ม "เปิดการ์ดตัวอย่าง" ยังเป็นลิงก์ไป /c/nfubc529');

  await browser.close(); server.close();
  console.log('ผ่านทั้งหมด · ภาพอยู่ที่ ' + SHOTS);
}
main().catch(e => { console.error(e); process.exit(1); });
