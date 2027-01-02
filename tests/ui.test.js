// ทดสอบหน้าจอจริงกับ Firestore emulator (ไม่แตะข้อมูลจริง): cd tests && npm run ui
// เบราว์เซอร์เรียก firestore.googleapis.com ตามปกติ แล้วเทสต์สลับปลายทางไปที่ emulator
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { chromium, webkit, devices } = require('playwright');
const engine = process.env.BROWSER === 'webkit' ? webkit : chromium; // BROWSER=webkit = เอนจินเดียวกับ Safari

const ROOT = path.join(__dirname, '..'), SHOTS = process.env.SHOTS || '';
const EMU = 'http://' + (process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8080');
const PROJECT = 'demo-sendjoy', DOCS = EMU + '/v1/projects/' + PROJECT + '/databases/(default)/documents';
const A = 'owneraaaa1', B = 'ownerbbbb2';
const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url');
const token = uid => b64({ alg: 'none', typ: 'JWT' }) + '.' + b64({ sub: uid, user_id: uid, aud: PROJECT,
  iss: 'https://securetoken.google.com/' + PROJECT, iat: Math.floor(Date.now() / 1000), exp: Math.floor(Date.now() / 1000) + 3600,
  firebase: { sign_in_provider: 'password' } }) + '.';
const adminFetch = (p, opt = {}) => fetch(DOCS + p, { ...opt, headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' } });
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg' };

async function main() {
  const server = http.createServer((req, res) => {
    const file = path.join(ROOT, decodeURIComponent(req.url.split('?')[0]));
    if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' }); fs.createReadStream(file).pipe(res);
  }).listen(0, '127.0.0.1');
  await new Promise(r => server.once('listening', r));
  const base = 'http://127.0.0.1:' + server.address().port;

  await fetch(EMU + '/emulator/v1/projects/' + PROJECT + '/databases/(default)/documents', { method: 'DELETE' });
  const exp = new Date(Date.now() + 30 * 864e5).toISOString();
  for (const [id, uid, name] of [['shopaaaaaaa1', A, 'ร้านดอกไม้ทดสอบ'], ['shopbbbbbbb2', B, 'ร้านเค้กทดสอบ']]) {
    const r = await adminFetch('/shops/' + id, { method: 'PATCH', body: JSON.stringify({ fields: { name: { stringValue: name }, plan: { stringValue: 'basic' },
      quota: { integerValue: '60' }, expiresAt: { timestampValue: exp }, ownerUid: { stringValue: uid }, email: { stringValue: uid + '@example.com' } } }) });
    assert.equal(r.status, 200);
  }

  const browser = await engine.launch();
  let liveCalls = 0;
  async function session(uid, device) {
    const ctx = await browser.newContext(device ? { ...devices[device] } : { viewport: { width: 1200, height: 900 } });
    await ctx.route('https://firestore.googleapis.com/**', async route => {
      liveCalls++;
      const req = route.request(), url = req.url().replace('https://firestore.googleapis.com', EMU).replace('wishcard-af648', PROJECT);
      const body = req.postData();
      const r = await fetch(url, { method: req.method(), headers: { 'Content-Type': 'application/json', ...(req.headers().authorization ? { Authorization: req.headers().authorization } : {}) },
        body: body ? body.replaceAll('wishcard-af648', PROJECT) : undefined });
      await route.fulfill({ status: r.status, contentType: 'application/json', body: await r.text() });
    });
    if (uid) await ctx.addInitScript(([t, u]) => { sessionStorage.setItem('sj_tok', t); sessionStorage.setItem('sj_uid', u); }, [token(uid), uid]);
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('dialog', d => d.accept());
    return { ctx, page, errors };
  }
  const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, name + '.png'), fullPage: true }); };
  const kpi = page => page.$$eval('#kpi div', els => Object.fromEntries(els.map(e => [e.querySelector('span').textContent, e.querySelector('b').textContent])));
  const step = name => console.log('✔ ' + name);

  // ---------- 1. ร้าน A: สร้างสินค้า → เห็นต้นทุนและมาร์จิน ----------
  const a = await session(A, 'iPhone 13'), p = a.page;
  await p.goto(base + '/profit.html');
  await p.waitForSelector('#onboard:not(.hide)');
  assert.equal(await p.textContent('#shopName'), 'ร้านดอกไม้ทดสอบ');
  await shot(p, '01-empty');
  await p.click('#onboard [data-act=new-product]');
  await p.fill('#p-name', 'ช่อกุหลาบ 10 ดอก'); await p.fill('#p-category', 'ดอกไม้'); await p.fill('#p-price', '990');
  const row = n => p.locator('#pItems .ci').nth(n);
  await row(0).locator('[data-k=n]').fill('กุหลาบ'); await row(0).locator('[data-k=q]').fill('10');
  await row(0).locator('[data-k=u]').fill('ดอก'); await row(0).locator('[data-k=c]').fill('35');
  await p.click('[data-act=add-item]');
  await row(1).locator('[data-k=n]').fill('กระดาษห่อและริบบิ้น'); await row(1).locator('[data-k=q]').fill('1'); await row(1).locator('[data-k=c]').fill('80');
  await p.fill('#p-labor', '100'); await p.fill('#p-other', '70');
  assert.deepEqual([await p.textContent('#pCost'), await p.textContent('#pProfit'), await p.textContent('#pMargin')], ['฿600', '฿390', '39.39%']);
  assert.equal(await row(0).locator('.t').textContent(), 'รวม ฿350');
  await shot(p, '02-product-form');
  await p.fill('#p-price', '-5'); await p.click('#pSave');
  assert.match(await p.textContent('#pErr'), /ตัวเลขไม่ถูกต้อง/);
  await p.fill('#p-price', '990'); await p.click('#pSave');
  await p.waitForSelector('#productList .item');
  assert.match(await p.textContent('#productList'), /ช่อกุหลาบ 10 ดอก[\s\S]*ขาย ฿990 · ต้นทุน ฿600[\s\S]*฿390[\s\S]*มาร์จิน 39.39%/);
  step('สร้างสินค้าหลายต้นทุน เห็นกำไร ฿390 มาร์จิน 39.39%');

  // ---------- 2. บันทึกการขาย (ไม่เกี่ยวกับ QR) → แดชบอร์ดตรงกับที่คิดมือ ----------
  await p.click('#productList [data-act=sell]');
  await p.fill('#o-qty', '2'); await p.fill('#o-shipIn', '50'); await p.fill('#o-shipOut', '70');
  assert.deepEqual([await p.textContent('#oRev'), await p.textContent('#oCost'), await p.textContent('#oProfit'), await p.textContent('#oMargin')], ['฿2,030', '฿1,270', '฿760', '37.44%']);
  await shot(p, '03-order-form');
  await p.click('#oSave');
  await p.waitForSelector('#dlgO:not([open])', { state: 'attached' });
  await p.click('[data-tab=dash]');
  const expect1 = { 'กำไรขั้นต้น': '฿760', 'รายรับสุทธิ': '฿2,030', 'ต้นทุนตรง': '฿1,270', 'มาร์จินขั้นต้น': '37.44%', 'ออเดอร์สำเร็จ': '1', 'กำไรเฉลี่ยต่อออเดอร์': '฿760' };
  assert.deepEqual(await kpi(p), expect1);
  step('บันทึกการขายเอง แดชบอร์ดตรงกับที่คิดมือ');

  // ---------- 3. แก้ราคาและต้นทุนสินค้า → ออเดอร์เก่าไม่เปลี่ยน ----------
  await p.click('[data-tab=products]'); await p.click('#productList [data-act=edit]');
  await p.fill('#p-price', '1290'); await p.fill('#p-labor', '300'); await p.click('#pSave');
  await p.waitForSelector('#dlgP:not([open])', { state: 'attached' });
  assert.match(await p.textContent('#productList'), /ขาย ฿1,290 · ต้นทุน ฿800/);
  await p.reload(); await p.waitForSelector('#kpi div');
  assert.deepEqual(await kpi(p), expect1);
  const stored = (await (await adminFetch('/shops/shopaaaaaaa1/orders')).json()).documents;
  assert.equal(stored.length, 1);
  assert.equal(stored[0].fields.unitCost.integerValue, '60000');
  assert.equal(JSON.parse(stored[0].fields.snap.stringValue).unit, 60000);
  assert.ok(stored[0].fields.createdAt.timestampValue && stored[0].fields.soldAt.timestampValue);
  step('แก้สินค้าแล้ว กำไรของออเดอร์เก่าไม่เปลี่ยน (ทั้งบนจอและใน Firestore)');

  // ---------- 4. ขายอีกออเดอร์ด้วยราคาใหม่ + ปรับต้นทุนเอง, คืนเงิน, ยกเลิก ----------
  await p.click('[data-tab=sales]'); await p.click('#v-sales [data-act=new-order]');
  assert.equal(await p.inputValue('#o-price'), '1290');
  await p.check('#o-override'); await p.fill('#o-unitCost', '850'); await p.fill('#o-discount', '90'); await p.fill('#o-fee', '19.8');
  assert.deepEqual([await p.textContent('#oRev'), await p.textContent('#oCost'), await p.textContent('#oProfit')], ['฿1,200', '฿869.80', '฿330.20']);
  await p.click('#oSave'); await p.waitForSelector('#dlgO:not([open])', { state: 'attached' });
  await p.click('[data-tab=dash]');
  assert.deepEqual(await kpi(p), { 'กำไรขั้นต้น': '฿1,090.20', 'รายรับสุทธิ': '฿3,230', 'ต้นทุนตรง': '฿2,139.80', 'มาร์จินขั้นต้น': '33.75%', 'ออเดอร์สำเร็จ': '2', 'กำไรเฉลี่ยต่อออเดอร์': '฿545.10' });
  await p.click('[data-tab=sales]');
  await p.locator('#orderList .item').first().locator('[data-act=refund]').click();
  assert.equal(await p.inputValue('#s-refund'), '1200');
  await p.fill('#s-refund', '500'); await p.click('#sSave'); await p.waitForSelector('#dlgS:not([open])', { state: 'attached' });
  await p.locator('#orderList .item').nth(1).locator('[data-act=cancel]').click();
  await p.click('#sSave'); await p.waitForSelector('#dlgS:not([open])', { state: 'attached' });
  await p.click('[data-tab=dash]');
  assert.deepEqual(await kpi(p), { 'กำไรขั้นต้น': '−฿169.80', 'รายรับสุทธิ': '฿700', 'ต้นทุนตรง': '฿869.80', 'มาร์จินขั้นต้น': '-24.26%', 'ออเดอร์สำเร็จ': '0', 'กำไรเฉลี่ยต่อออเดอร์': '–' });
  assert.match(await p.textContent('#kpiNote'), /ยกเลิก 1 รายการ · คืนเงิน 1 รายการ/);
  assert.equal((await (await adminFetch('/shops/shopaaaaaaa1/orders')).json()).documents.length, 2, 'รายการเดิมยังอยู่ครบ');
  await p.click('[data-tab=sales]');
  await p.locator('#orderList .item').nth(1).locator('[data-act=restore]').click(); await p.click('#sSave'); await p.waitForSelector('#dlgS:not([open])', { state: 'attached' });
  step('คืนเงินและยกเลิกไม่ถูกนับเป็นยอดขายสำเร็จ และรายการเดิมยังอยู่');

  // ---------- 5. ค่าใช้จ่ายคงที่ + ช่วงวันที่ ----------
  await p.click('[data-tab=exp]'); await p.fill('#e-rent', '3100'); await p.click('#eSave');
  await p.waitForFunction(() => document.getElementById('eOk').textContent === 'บันทึกแล้ว');
  await p.click('[data-tab=dash]'); await p.click('[data-range="7"]');
  await p.waitForFunction(() => /–/.test(document.getElementById('rangeTxt').textContent));
  assert.match(await p.textContent('#opBox'), /ค่าใช้จ่ายคงที่ \(เฉลี่ยตามวัน\)−฿/);
  await p.click('[data-range=custom]'); await p.fill('#rFrom', '2026-01-01'); await p.fill('#rTo', '2026-01-31'); await p.dispatchEvent('#rTo', 'change');
  await p.waitForSelector('#chartEmpty:not(.hide)');
  assert.equal((await kpi(p))['รายรับสุทธิ'], '฿0');
  assert.equal((await kpi(p))['มาร์จินขั้นต้น'], '–');
  await shot(p, '04-zero-revenue');
  await p.click('[data-range="30"]'); await p.waitForSelector('#chartBox:not(.hide)');
  await shot(p, '05-dashboard-live');
  assert.deepEqual(a.errors, []);
  step('ค่าใช้จ่ายคงที่ ตัวกรองวันที่ และสถานะไม่มีรายรับ');

  // ---------- 6. ร้าน B เข้าข้อมูลร้าน A ไม่ได้ ----------
  const b = await session(B, 'iPhone 13');
  await b.page.goto(base + '/profit.html'); await b.page.waitForSelector('#onboard:not(.hide)');
  assert.equal(await b.page.textContent('#shopName'), 'ร้านเค้กทดสอบ');
  for (const pth of ['/shops/shopaaaaaaa1/products', '/shops/shopaaaaaaa1/orders', '/shops/shopaaaaaaa1/expenses']) {
    for (const auth of [{ Authorization: 'Bearer ' + token(B) }, {}]) assert.equal((await fetch(DOCS + pth, { headers: auth })).status, 403, pth);
  }
  const hack = await b.page.evaluate(async t => (await fetch('https://firestore.googleapis.com/v1/projects/wishcard-af648/databases/(default)/documents/shops/shopaaaaaaa1:runQuery',
    { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + t }, body: JSON.stringify({ structuredQuery: { from: [{ collectionId: 'orders' }] } }) })).status, token(B));
  assert.equal(hack, 403);
  step('ร้านอื่นและคนไม่ล็อกอินอ่านข้อมูลร้าน A ไม่ได้');

  // ---------- 7. ไม่ล็อกอิน → กลับไปหน้าร้าน · โหมดตัวอย่างไม่เรียก Firestore ----------
  const n = await session(null, 'iPhone 13');
  await n.page.goto(base + '/profit.html'); await n.page.waitForURL(/shop\.html$/);
  liveCalls = 0;
  await n.page.goto(base + '/profit.html?demo'); await n.page.waitForSelector('#kpi div');
  assert.ok(await n.page.isVisible('#demoBar'));
  await shot(n.page, '06-demo-dashboard-mobile');
  await n.page.click('[data-tab=products]'); await shot(n.page, '07-demo-products-mobile');
  await n.page.click('#productList [data-act=edit]'); await n.page.fill('#p-price', '1500'); await n.page.click('#pSave');
  await n.page.click('[data-tab=sales]'); await shot(n.page, '08-demo-sales-mobile');
  assert.equal(liveCalls, 0, 'โหมดตัวอย่างต้องไม่อ่านหรือเขียน Firestore');
  assert.deepEqual(n.errors, []);
  const d = await session(null);
  await d.page.goto(base + '/profit.html?demo'); await d.page.waitForSelector('#kpi div');
  await d.page.hover('#hit'); await shot(d.page, '09-demo-dashboard-desktop');
  step('โหมดตัวอย่างแยกจากข้อมูลจริง');

  // ---------- 8. ฟีเจอร์เดิมของหน้าร้านยังใช้ได้ ----------
  const s = await session(A);
  await s.page.goto(base + '/shop.html'); await s.page.waitForFunction(() => document.getElementById('sn').textContent.includes('ร้านดอกไม้ทดสอบ'));
  await s.page.fill('#cnt', '3'); await s.page.click('#mkB');
  await s.page.waitForFunction(() => document.querySelectorAll('#sheet .tag').length === 3);
  assert.equal(await s.page.textContent('#fB'), '3');
  await s.page.click('a[href="profit.html"]'); await s.page.waitForURL(/profit\.html$/); await s.page.waitForSelector('#kpi div');
  assert.deepEqual(s.errors, []);
  step('หน้าร้านเดิมสร้าง QR ได้ และมีทางเข้าไปหน้าต้นทุนและกำไร');

  // ---------- 9. แพ็กหมดอายุ: ดูได้อย่างเดียว ----------
  const setExp = async ms => assert.equal((await adminFetch('/shops/shopaaaaaaa1?updateMask.fieldPaths=expiresAt', { method: 'PATCH',
    body: JSON.stringify({ fields: { expiresAt: { timestampValue: new Date(Date.now() + ms).toISOString() } } }) })).status, 200);
  await setExp(-864e5);
  for (const dev of ['iPhone 13', null]) {
    const x = await session(A, dev), q = x.page; let writes = 0;
    q.on('request', r => { if (/firestore/.test(r.url()) && /:commit|documents\/shops\/.+\/(products|orders|expenses)\//.test(r.url()) && r.method() !== 'GET') writes++; });
    await q.goto(base + '/profit.html'); await q.waitForSelector('#kpi div');
    assert.ok(await q.isVisible('#roBar'), 'ต้องแจ้งว่าแพ็กหมดอายุ');
    assert.ok(Object.keys(await kpi(q)).length > 0, 'ตัวเลขเดิมยังต้องเห็น');
    for (const t of ['dash', 'sales', 'products', 'exp']) {
      await q.click('[data-tab=' + t + ']');
      const shown = await q.evaluate(() => [...document.querySelectorAll('[data-act=new-product],[data-act=new-order],[data-act=edit],[data-act=dup],[data-act=archive],[data-act=unarchive],[data-act=sell],[data-act=refund],[data-act=cancel],[data-act=restore],#eSave')]
        .filter(e => e.offsetParent !== null && !e.closest('dialog')).map(e => e.dataset.act || e.id));
      assert.deepEqual(shown, [], 'แท็บ ' + t + ' ต้องไม่มีปุ่มเพิ่มหรือแก้');
    }
    await q.click('[data-tab=products]'); assert.ok(await q.locator('#productList').textContent().then(t => t.includes('ช่อกุหลาบ')), 'สินค้าเดิมยังเห็น');
    assert.ok(await q.isVisible('[data-act=csv-products]'), 'ยังดาวน์โหลด CSV ได้');
    await q.click('[data-tab=exp]'); await q.focus('#e-rent'); await q.keyboard.press('Enter'); await q.waitForTimeout(300);
    assert.equal(await q.evaluate(() => document.getElementById('e-rent').readOnly), true);
    assert.equal(writes, 0, 'ต้องไม่มีคำขอเขียน');
    assert.equal(await q.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), true, 'ต้องไม่ล้นจอ');
    await shot(q, '10-expired-readonly-' + (dev ? 'mobile' : 'desktop'));
    assert.deepEqual(x.errors, []);
    await x.ctx.close();
  }
  // หมดอายุระหว่างเปิดหน้าอยู่: กดบันทึกแล้วต้องบอกว่าแพ็กหมดอายุ ไม่ใช่ให้ตรวจอินเทอร์เน็ต และสลับเป็นดูอย่างเดียว
  await setExp(30 * 864e5);
  const z = await session(A, 'iPhone 13'), zp = z.page;
  await zp.goto(base + '/profit.html'); await zp.waitForSelector('#kpi div'); assert.equal(await zp.isVisible('#roBar'), false);
  await zp.click('[data-tab=products]'); await zp.click('#v-products [data-act=new-product] >> visible=true');
  await zp.fill('#p-name', 'สินค้าหลังหมดอายุ'); await zp.fill('#p-price', '100');
  await setExp(-864e5);
  await zp.click('#pSave'); await zp.waitForFunction(() => document.getElementById('pErr').textContent.length > 0);
  assert.match(await zp.textContent('#pErr'), /แพ็กหมดอายุแล้ว/);
  assert.ok(await zp.isVisible('#roBar'));
  await zp.click('#dlgP [data-act=close] >> visible=true').catch(() => zp.keyboard.press('Escape'));
  assert.equal((await adminFetch('/shops/shopaaaaaaa1/products?pageSize=300').then(r => r.json())).documents.some(d => d.fields.name.stringValue === 'สินค้าหลังหมดอายุ'), false);
  assert.deepEqual(z.errors, []);
  // นาฬิกาเครื่องเร็วไป 2 วัน แต่แพ็กยังเหลือ 1 วัน: ต้องยังใช้ได้ (เทียบเวลาเซิร์ฟเวอร์)
  await setExp(864e5);
  const c = await session(A); await c.ctx.addInitScript(() => { const N = Date.now; Date.now = () => N() + 2 * 864e5; });
  await c.page.goto(base + '/profit.html'); await c.page.waitForSelector('#kpi div'); assert.equal(await c.page.isVisible('#roBar'), false, 'นาฬิกาเครื่องเพี้ยนต้องไม่ล็อกร้านที่ยังไม่หมดอายุ');
  step('หมดอายุระหว่างใช้งาน: แจ้งว่าแพ็กหมดอายุและไม่บันทึก · นาฬิกาเครื่องเพี้ยนไม่ล็อกร้านที่ยังใช้ได้');

  await setExp(30 * 864e5);
  const y = await session(A); await y.page.goto(base + '/profit.html'); await y.page.waitForSelector('#kpi div');
  assert.equal(await y.page.isVisible('#roBar'), false); await y.page.click('[data-tab=products]'); assert.ok(await y.page.evaluate(() => [...document.querySelectorAll('[data-act=new-product],[data-act=edit]')].filter(e => e.offsetParent !== null).length >= 2));
  step('แพ็กหมดอายุ: ดูข้อมูลและดาวน์โหลดได้ เพิ่มหรือแก้ไม่ได้ · ต่ออายุแล้วกลับมาใช้ได้');

  await browser.close(); server.close();
  console.log('ผ่านทั้งหมด');
}
main().catch(e => { console.error(e); process.exit(1); });
