// การบันทึกเมื่อเน็ตมีปัญหา: คำตอบหาย กดซ้ำ ข้อมูลชนกัน · cd tests && npm run retry
// ตรวจว่าไม่มีรายการซ้ำ ไม่เขียนทับ และตัวเลขบนจอตรงกับ Firestore (emulator) เสมอ
const path = require('node:path');
const PC = require('../profit-calc.js');
const { engine, adminFetch, serve, wipe, seedShop, session, docs, plain, step, assert } = require('./lib.js');

const SHOP = 'shopaaaaaaa1', A = 'owneraaaa1';
const isCommit = r => r.method() === 'POST' && r.url().endsWith(':commit');
const isGet = (r, col) => r.method() === 'GET' && r.url().includes('/' + col + '/');
const kpi = page => page.$$eval('#kpi div', els => Object.fromEntries(els.map(e => [e.querySelector('span').textContent, e.querySelector('b').textContent])));
const closed = (p, id) => p.waitForSelector('#' + id + ':not([open])', { state: 'attached' });
const orders = async () => (await docs('/shops/' + SHOP + '/orders')).map(plain);
const products = async () => (await docs('/shops/' + SHOP + '/products')).map(plain);
// ตัวเลขบนจอต้องเท่ากับที่คิดจากเอกสารใน Firestore ตรงๆ
async function totalsMatch(p, label) {
  await p.click('[data-tab=dash]');
  const t = PC.summarize(await orders(), PC.lastDays(30, Date.now())).total, k = await kpi(p);
  assert.deepEqual([k['รายรับสุทธิ'], k['ต้นทุนตรง'], k['กำไรขั้นต้น'], k['ออเดอร์สำเร็จ']], [PC.baht(t.revenue), PC.baht(t.direct), PC.baht(t.profit), String(t.completed)], label);
}
async function openOrder(p) { await p.click('[data-tab=sales]'); await p.click('#v-sales [data-act=new-order]'); await p.waitForSelector('#dlgO[open]'); }

async function main() {
  const { server, base } = await serve();
  await wipe(); await seedShop(SHOP, A, 'ร้านดอกไม้ทดสอบ');
  const browser = await engine.launch();
  const s = await session(browser, A, { device: 'iPhone 13' }), p = s.page;
  await p.goto(base + '/profit.html'); await p.waitForSelector('#onboard:not(.hide)');

  // ---------- 1. สินค้าใหม่: commit สำเร็จแต่คำตอบหาย → ยืนยันจากเอกสารจริง ไม่มีสินค้าซ้ำ ----------
  await p.click('#onboard [data-act=new-product]');
  await p.fill('#p-name', 'ช่อกุหลาบ'); await p.fill('#p-price', '990'); await p.fill('#p-labor', '600');
  let once = true; s.fault = r => isCommit(r) && once ? (once = false, 'lost') : null;
  await p.click('#pSave'); await closed(p, 'dlgP');
  assert.equal((await products()).length, 1);
  assert.equal(await p.locator('#productList .item').count(), 1);
  assert.match(await p.textContent('#productList'), /ขาย ฿990 · ต้นทุน ฿600/);
  step('สินค้าใหม่: คำตอบหายหลัง commit สำเร็จ ระบบยืนยันจาก Firestore และไม่สร้างซ้ำ');

  // ---------- 2. ออเดอร์: commit สำเร็จ คำตอบหาย และอ่านยืนยันก็ไม่ได้ → บอกว่ายังไม่แน่ใจ แล้วกดซ้ำด้วยข้อมูลเดิม ----------
  await openOrder(p); await p.fill('#o-qty', '2');
  s.fault = r => isCommit(r) ? 'lost' : isGet(r, 'orders') ? 'drop' : null;
  await p.click('#oSave');
  await p.waitForFunction(() => /ยังยืนยันไม่ได้/.test(document.getElementById('oErr').textContent));
  assert.ok(await p.isVisible('#dlgO[open]'), 'หน้าต่างต้องยังเปิดอยู่');
  assert.equal((await orders()).length, 1, 'commit ถึง Firestore แล้ว 1 รายการ');
  s.fault = null;
  await p.click('#oSave'); await closed(p, 'dlgO');
  assert.equal((await orders()).length, 1, 'กดซ้ำด้วยข้อมูลเดิมต้องไม่เกิดรายการที่ 2');
  await p.waitForFunction(() => document.querySelectorAll('#orderList .item').length === 1);
  await totalsMatch(p, 'หลังกู้คืนด้วยข้อมูลเดิม');
  assert.deepEqual(await kpi(p), { 'กำไรขั้นต้น': '฿780', 'รายรับสุทธิ': '฿1,980', 'ต้นทุนตรง': '฿1,200', 'มาร์จินขั้นต้น': '39.39%', 'ออเดอร์สำเร็จ': '1', 'กำไรเฉลี่ยต่อออเดอร์': '฿780' });
  step('ออเดอร์: กดบันทึกซ้ำด้วยข้อมูลเดิมหลังเน็ตหลุด ได้ 1 รายการ ยอดตรงกับ Firestore');

  // ---------- 3. กดซ้ำหลังแก้ ราคา / จำนวน / ต้นทุน → แจ้งข้อมูลชนกัน ไม่เขียนทับ ----------
  for (const [label, change] of [['ราคา', async () => p.fill('#o-price', '1500')], ['จำนวน', async () => p.fill('#o-qty', '5')],
    ['ต้นทุน', async () => { await p.check('#o-override'); await p.fill('#o-unitCost', '10'); }]]) {
    const before = (await orders()).length;
    await openOrder(p);
    s.fault = r => isCommit(r) ? 'lost' : isGet(r, 'orders') ? 'drop' : null;
    await p.click('#oSave');
    await p.waitForFunction(() => /ยังยืนยันไม่ได้/.test(document.getElementById('oErr').textContent));
    s.fault = null;
    await change();
    await p.click('#oSave');
    await p.waitForFunction(() => /ไม่ตรงกับที่กรอกตอนนี้/.test(document.getElementById('oErr').textContent));
    assert.ok(await p.isVisible('#dlgO[open]'));
    // ข้อความต้องอยู่ในส่วนที่มองเห็นจริงบนจอมือถือ ไม่ใช่ซ่อนอยู่ท้ายฟอร์มที่ต้องเลื่อนหา
    assert.ok(await p.evaluate(() => { const e = document.getElementById('oErr'), r = e.getBoundingClientRect(), t = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return r.height > 0 && (t === e || e.contains(t)); }), label + ': ร้านต้องเห็นข้อความแจ้งข้อมูลชนกันโดยไม่ต้องเลื่อน');
    if (process.env.SHOTS && label === 'ราคา') await p.screenshot({ path: path.join(process.env.SHOTS, 'R1-conflict-390.png') });
    const now = await orders();
    assert.equal(now.length, before + 1, label + ': ต้องมีเพิ่มแค่รายการแรก');
    assert.ok(now.every(o => o.price === 99000 && o.qty <= 2 && o.unitCost === 60000), label + ': ของเดิมต้องไม่ถูกเขียนทับ');
    await p.click('#dlgO [data-act=close]');
    await p.waitForFunction(n => document.querySelectorAll('#orderList .item').length === n, before + 1);
    await totalsMatch(p, 'หลังข้อมูลชนกัน (' + label + ')');
  }
  step('ออเดอร์: กดซ้ำหลังแก้ราคา จำนวน หรือต้นทุน แจ้งข้อมูลชนกันเป็นภาษาไทย ไม่เขียนทับ ยอดตรงกับ Firestore');

  // ---------- 4. มีเอกสาร id เดียวกันอยู่แล้วด้วยข้อมูลอื่น (สินค้าและออเดอร์) ----------
  const idOf = (body, col) => new RegExp('/' + col + '/([a-z0-9]+)"').exec(body)[1];
  await openOrder(p);
  let taken = '';
  s.fault = async r => {
    if (!isCommit(r) || taken) return null;
    taken = idOf(r.postData(), 'orders');
    const put = await adminFetch('/shops/' + SHOP + '/orders/' + taken, { method: 'PATCH', body: JSON.stringify({ fields: { name: { stringValue: 'รายการของคนอื่น' }, qty: { integerValue: '1' },
      price: { integerValue: '12300' }, discount: { integerValue: '0' }, shipIn: { integerValue: '0' }, shipOut: { integerValue: '0' }, fee: { integerValue: '0' }, other: { integerValue: '0' },
      unitCost: { integerValue: '100' }, status: { stringValue: 'done' }, refund: { integerValue: '0' }, soldAt: { timestampValue: new Date().toISOString() } } }) });
    assert.equal(put.status, 200);
    return null; // ปล่อย commit ไปชนของที่มีอยู่ (exists:false → 409)
  };
  await p.click('#oSave');
  await p.waitForFunction(() => /ไม่ตรงกับที่กรอกตอนนี้/.test(document.getElementById('oErr').textContent));
  s.fault = null;
  const kept = (await orders()).filter(o => o.name === 'รายการของคนอื่น');
  assert.equal(kept.length, 1); assert.equal(kept[0].price, 12300, 'เอกสารที่มีอยู่ต้องไม่ถูกเขียนทับ');
  await p.click('#dlgO [data-act=close]');
  await p.waitForFunction(() => /รายการของคนอื่น/.test(document.getElementById('orderList').textContent));
  await totalsMatch(p, 'หลังชนกับเอกสารที่มีอยู่');

  await p.click('[data-tab=products]'); await p.click('#v-products [data-act=new-product]');
  await p.fill('#p-name', 'เค้ก'); await p.fill('#p-price', '500');
  s.fault = r => isCommit(r) ? 'lost' : isGet(r, 'products') ? 'drop' : null;
  await p.click('#pSave');
  await p.waitForFunction(() => /ยังยืนยันไม่ได้/.test(document.getElementById('pErr').textContent));
  s.fault = null;
  await p.fill('#p-price', '650'); await p.click('#pSave');
  await p.waitForFunction(() => /ไม่ตรงกับที่กรอกตอนนี้/.test(document.getElementById('pErr').textContent));
  const ps = await products();
  assert.equal(ps.length, 2); assert.equal(ps.find(x => x.name === 'เค้ก').price, 50000, 'ราคาสินค้าที่เก็บไว้ต้องเป็นค่าที่บันทึกครั้งแรก');
  await p.click('#dlgP [data-act=close]');
  assert.match(await p.textContent('#productList'), /เค้ก[\s\S]*ขาย ฿500/, 'จอต้องแสดงค่าที่เก็บจริง');
  step('เอกสารที่มีอยู่แล้วด้วยข้อมูลอื่น: ไม่ยอมรับเงียบๆ ไม่เขียนทับ ทั้งสินค้าและออเดอร์');

  // ---------- 5. กดบันทึกรัวๆ / ดับเบิลคลิก ----------
  const n0 = (await orders()).length;
  await openOrder(p);
  s.fault = r => isCommit(r) ? { delay: 400 } : null;
  const commitsBefore = s.calls.filter(c => c.url.endsWith(':commit')).length;
  await p.dblclick('#oSave');
  await p.evaluate(() => { const f = document.getElementById('oForm'); for (let i = 0; i < 3; i++) f.dispatchEvent(new Event('submit', { cancelable: true })); });
  await closed(p, 'dlgO'); s.fault = null;
  assert.equal(s.calls.filter(c => c.url.endsWith(':commit')).length - commitsBefore, 1, 'ต้องส่ง commit ครั้งเดียว');
  assert.equal((await orders()).length, n0 + 1);
  await totalsMatch(p, 'หลังดับเบิลคลิก');
  step('ดับเบิลคลิกและกดส่งรัวๆ ได้ออเดอร์เดียว');

  // ---------- 6. เปลี่ยนสถานะ (คืนเงิน): คำตอบหาย → จอตรงกับที่เก็บจริง · เขียนไม่ถึง → จอไม่เปลี่ยน ----------
  await p.click('[data-tab=sales]');
  const firstDone = p.locator('#orderList .item:has([data-act=refund])').first();
  await firstDone.locator('[data-act=refund]').click(); await p.fill('#s-refund', '100');
  once = true; s.fault = r => isCommit(r) && once ? (once = false, 'lost') : null;
  await p.click('#sSave'); await closed(p, 'dlgS'); s.fault = null;
  assert.equal((await orders()).filter(o => o.status === 'refunded' && o.refund === 10000).length, 1);
  await totalsMatch(p, 'หลังคืนเงินแบบคำตอบหาย');
  await p.click('[data-tab=sales]');
  await p.locator('#orderList .item:has([data-act=cancel])').first().locator('[data-act=cancel]').click();
  s.fault = r => isCommit(r) ? 'drop' : null;
  await p.click('#sSave');
  await p.waitForFunction(() => /บันทึกไม่สำเร็จ/.test(document.getElementById('sErr').textContent));
  s.fault = null;
  assert.equal((await orders()).filter(o => o.status === 'cancelled').length, 0, 'ยังไม่ได้เขียน ต้องไม่มีรายการยกเลิก');
  await p.click('#dlgS [data-act=close]');
  await totalsMatch(p, 'หลังยกเลิกที่เขียนไม่ถึง');
  step('คืนเงินและยกเลิก: จอแสดงตามที่เก็บจริงทั้งกรณีคำตอบหายและเขียนไม่ถึง');

  // ---------- 7. โหลดหน้าใหม่: ยอดจาก Firestore ต้องเท่ากับที่จอแสดงก่อนโหลด ----------
  const beforeReload = await kpi(p);
  await p.reload(); await p.waitForSelector('#kpi div');
  assert.deepEqual(await kpi(p), beforeReload);
  await totalsMatch(p, 'หลังโหลดหน้าใหม่');
  assert.deepEqual(s.errors, []);
  step('โหลดหน้าใหม่แล้วยอดบนแดชบอร์ดเท่าเดิมและตรงกับ Firestore');

  await browser.close(); server.close();
  console.log('ผ่านทั้งหมด');
}
main().catch(e => { console.error(e); process.exit(1); });
