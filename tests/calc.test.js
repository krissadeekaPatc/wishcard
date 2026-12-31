// ทดสอบสูตรต้นทุนและกำไร: node --test tests/calc.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const PC = require('../profit-calc.js');

const bouquet = {
  name: 'ช่อกุหลาบ', price: 99000,
  items: JSON.stringify([{ n: 'กุหลาบ', q: 10000, u: 'ดอก', c: 3500 }, { n: 'กระดาษห่อและริบบิ้น', q: 1000, u: 'ชุด', c: 8000 }]),
  labor: 10000, packaging: 0, other: 7000, card: 0,
};
const at = key => PC.dayStart(key) + 12 * 36e5;
const order = (over = {}) => ({ productId: 'p1', name: 'ช่อกุหลาบ', qty: 1, price: 99000, discount: 0, shipIn: 0, shipOut: 0,
  fee: 0, other: 0, unitCost: 60000, snap: PC.snapshot(bouquet), override: false, status: 'done', refund: 0, soldAt: at('2026-12-15'), ...over });

test('แปลงข้อความเป็นสตางค์โดยไม่มีเศษเพี้ยน', () => {
  assert.equal(PC.toSatang('990'), 99000);
  assert.equal(PC.toSatang('1,234.5'), 123450);
  assert.equal(PC.toSatang('0.07'), 7);
  assert.equal(PC.toSatang('19.99'), 1999);
  assert.equal(PC.toSatang(''), 0);
  assert.equal(PC.toSatang('.5'), 50);
  for (const bad of ['-5', '1.234', 'abc', '1e3', '.', '12..3', '9999999999999']) assert.equal(PC.toSatang(bad), null, bad);
  assert.equal(PC.toMilli('0.125'), 125);
  assert.equal(PC.toMilli('2.5'), 2500);
  assert.equal(PC.toMilli('1.2345'), null);
});

test('ตัวอย่างในสเปก: ช่อกุหลาบ ต้นทุน 600 กำไร 390 มาร์จิน 39.39%', () => {
  const s = PC.productSummary(bouquet);
  assert.equal(s.parts.items, 43000);
  assert.equal(s.cost, 60000);
  assert.equal(s.profit, 39000);
  assert.equal(PC.pct(s.margin), '39.39%');
  assert.equal(PC.baht(s.cost), '฿600');
});

test('จำนวนเป็นทศนิยมได้ และปัดเป็นสตางค์ต่อบรรทัด', () => {
  assert.equal(PC.lineCost(1500, 3333), 5000); // 1.5 × 33.33 = 49.995 → 50.00
  assert.equal(PC.lineCost(333, 1000), 333);
  const p = { price: 0, items: [{ n: 'แป้ง', q: 250, u: 'กก.', c: 4500 }], labor: 0, packaging: 0, other: 0, card: 0 };
  assert.equal(PC.productParts(p).unit, 1125);
});

test('ต้นทุนแต่ละช่องนับครั้งเดียว และเตือนเมื่อเสี่ยงนับซ้ำ', () => {
  const p = { price: 50000, items: [{ n: 'กล่อง', q: 1000, u: 'ใบ', c: 2000 }, { n: 'กล่อง', q: 1000, u: 'ใบ', c: 2000 }, { n: 'ค่าแรงจัดช่อ', q: 1000, u: '', c: 5000 }],
    labor: 5000, packaging: 2000, other: 0, card: 1000 };
  const parts = PC.productParts(p);
  assert.equal(parts.unit, parts.items + parts.labor + parts.packaging + parts.card + parts.other);
  assert.equal(parts.unit, 9000 + 5000 + 2000 + 1000);
  assert.deepEqual(PC.duplicateWarnings(p).sort(), ['dup:กล่อง', 'labor', 'packaging']);
  assert.deepEqual(PC.duplicateWarnings(bouquet), []);
});

test('ราคาขายเป็นศูนย์: มาร์จินไม่หารด้วยศูนย์', () => {
  const s = PC.productSummary({ ...bouquet, price: 0 });
  assert.equal(s.margin, null);
  assert.equal(PC.pct(s.margin), '–');
  assert.equal(PC.margin(0, 0), null);
  assert.equal(PC.margin(-100, -50), null);
});

test('สูตรออเดอร์: รายรับสุทธิ ต้นทุนตรง กำไรขั้นต้น', () => {
  const c = PC.orderCalc(order({ qty: 3, discount: 10000, shipIn: 5000, shipOut: 12000, fee: 4500, other: 1500 }));
  assert.equal(c.revenue, 99000 * 3 - 10000 + 5000);          // 292,000 สตางค์
  assert.equal(c.direct, 60000 * 3 + 12000 + 4500 + 1500);    // 198,000
  assert.equal(c.profit, 94000);
  assert.equal(PC.pct(c.margin), '32.19%');
  const sum = Object.values(c.cats).reduce((a, b) => a + b, 0);
  assert.equal(sum, c.direct, 'หมวดต้นทุนรวมกันต้องเท่าต้นทุนตรง');
  assert.equal(c.cats.items, 43000 * 3);
  assert.equal(c.cats.labor, 30000);
});

test('ส่วนลดมากกว่ายอดขาย: รายรับติดลบ มาร์จินเป็นค่าว่าง ไม่พัง', () => {
  const c = PC.orderCalc(order({ discount: 200000 }));
  assert.equal(c.revenue, -101000);
  assert.equal(c.margin, null);
  assert.equal(c.profit, -161000);
});

test('ปรับต้นทุนจริงเอง: ใช้ค่าที่ปรับ และไม่แตกหมวดจากสูตรเดิม', () => {
  const c = PC.orderCalc(order({ unitCost: 65000, override: true }));
  assert.equal(c.direct, 65000);
  assert.equal(c.cats.custom, 65000);
  assert.equal(c.cats.items, 0);
});

test('แก้สินค้าทีหลัง ไม่เปลี่ยนกำไรของออเดอร์เก่า', () => {
  const o = order();
  const before = PC.orderCalc(o);
  bouquet.price = 129000; bouquet.labor = 30000;
  bouquet.items = JSON.stringify([{ n: 'กุหลาบ', q: 10000, u: 'ดอก', c: 9900 }]);
  assert.deepEqual(PC.orderCalc(o), before);
  assert.equal(PC.orderCalc(o).profit, 39000);
  bouquet.price = 99000; bouquet.labor = 10000;
  bouquet.items = JSON.stringify([{ n: 'กุหลาบ', q: 10000, u: 'ดอก', c: 3500 }, { n: 'กระดาษห่อและริบบิ้น', q: 1000, u: 'ชุด', c: 8000 }]);
});

test('ยกเลิก ไม่นับรายรับและต้นทุน · คืนเงิน หักรายรับ ต้นทุนยังนับ', () => {
  const cancelled = PC.orderCalc(order({ status: 'cancelled' }));
  assert.deepEqual([cancelled.revenue, cancelled.direct, cancelled.profit, cancelled.counted], [0, 0, 0, false]);
  const full = PC.orderCalc(order({ status: 'refunded', refund: 99000 }));
  assert.deepEqual([full.revenue, full.direct, full.profit, full.completed], [0, 60000, -60000, false]);
  const part = PC.orderCalc(order({ status: 'refunded', refund: 30000 }));
  assert.equal(part.revenue, 69000);
  assert.equal(part.profit, 9000);
  assert.equal(PC.orderCalc(order({ status: 'refunded', refund: 999999 })).revenue, 0, 'คืนเกินยอดไม่ได้');
  assert.equal(PC.orderCalc(order({ status: 'done', refund: 30000 })).revenue, 99000, 'ยอดคืนไม่มีผลถ้ายังไม่ได้ตั้งสถานะคืนเงิน');
});

test('สรุปแดชบอร์ดตรงกับที่คิดมือ และกรองตามช่วงวัน', () => {
  const orders = [
    order({ soldAt: at('2026-12-01') }),                                  // นอกช่วง 7 วัน
    order({ soldAt: at('2026-12-10'), qty: 2 }),                           // รายรับ 1,980 ต้นทุน 1,200 กำไร 780
    order({ soldAt: at('2026-12-12'), shipIn: 5000, shipOut: 7000 }),      // 1,040 / 670 / 370
    order({ soldAt: at('2026-12-13'), status: 'cancelled' }),
    order({ soldAt: at('2026-12-14'), status: 'refunded', refund: 99000 }), // 0 / 600 / −600
    order({ soldAt: at('2026-12-15'), productId: 'p2', name: 'เค้ก', price: 50000, unitCost: 20000, override: true }), // 500/200/300
  ];
  const now = at('2026-12-15');
  const week = PC.summarize(orders, PC.lastDays(7, now));
  assert.equal(PC.dayKey(PC.lastDays(7, now).from), '2026-12-09');
  assert.equal(week.total.revenue, 198000 + 104000 + 0 + 50000);
  assert.equal(week.total.direct, 120000 + 67000 + 60000 + 20000);
  assert.equal(week.total.profit, 78000 + 37000 - 60000 + 30000);
  assert.equal(week.total.completed, 3);
  assert.equal(week.total.cancelled, 1);
  assert.equal(week.total.refunded, 1);
  assert.equal(week.total.avgProfit, Math.round((78000 + 37000 + 30000) / 3));
  assert.equal(PC.pct(week.total.margin), '24.15%');
  assert.equal(week.series.length, 7);
  assert.equal(week.series.reduce((s, b) => s + b.revenue, 0), week.total.revenue);
  assert.equal(week.series.reduce((s, b) => s + b.profit, 0), week.total.profit);
  assert.equal(Object.values(week.cats).reduce((a, b) => a + b, 0), week.total.direct);
  assert.deepEqual(week.products.map(p => [p.name, p.profit]), [['ช่อกุหลาบ', 55000], ['เค้ก', 30000]]);
  const month = PC.summarize(orders, PC.lastDays(30, now));
  assert.equal(month.total.completed, 4);
  assert.equal(month.total.revenue, week.total.revenue + 99000);
  const custom = PC.summarize(orders, PC.customRange('2026-12-10', '2026-12-12'));
  assert.equal(custom.total.completed, 2);
  assert.equal(custom.total.profit, 115000);
  assert.equal(PC.customRange('2026-12-12', '2026-12-10'), null);
});

test('ไม่มีออเดอร์: ทุกค่าเป็นศูนย์และไม่มีค่า NaN', () => {
  const s = PC.summarize([], PC.lastDays(30, at('2026-12-15')));
  assert.equal(s.total.revenue, 0);
  assert.equal(s.total.margin, null);
  assert.equal(s.total.avgProfit, null);
  assert.equal(s.products.length, 0);
});

test('ขอบวันใช้เวลาไทย (UTC+7)', () => {
  assert.equal(PC.dayKey(Date.parse('2026-12-14T17:00:00Z')), '2026-12-15');
  assert.equal(PC.dayKey(Date.parse('2026-12-14T16:59:59Z')), '2026-12-14');
  const r = PC.lastDays(1, Date.parse('2026-12-14T18:00:00Z'));
  assert.equal(new Date(r.from).toISOString(), '2026-12-14T17:00:00.000Z');
});

test('ช่วงยาวรวมเป็นรายสัปดาห์หรือรายเดือน และยอดรวมยังเท่าเดิม', () => {
  const now = at('2026-12-15');
  assert.equal(PC.bucketSize(PC.lastDays(30, now)), 1);
  assert.equal(PC.bucketSize(PC.lastDays(90, now)), 7);
  assert.equal(PC.bucketSize(PC.customRange('2026-01-01', '2026-12-31')), 30);
  const s = PC.summarize([order({ soldAt: at('2026-10-01') }), order({ soldAt: at('2026-12-15') })], PC.lastDays(90, now));
  assert.equal(s.series.reduce((a, b) => a + b.revenue, 0), 198000);
});

test('ค่าใช้จ่ายคงที่เฉลี่ยตามจำนวนวันในช่วง', () => {
  const exp = { '202612': { rent: 3100000, salary: 0, subscription: 0, utilities: 0, ads: 0, other: 0 }, '202611': { rent: 3000000 } };
  assert.equal(PC.proratedExpenses(exp, PC.customRange('2026-12-01', '2026-12-31')).total, 3100000);
  assert.equal(PC.proratedExpenses(exp, PC.customRange('2026-12-01', '2026-12-07')).total, 700000);
  const both = PC.proratedExpenses(exp, PC.customRange('2026-11-21', '2026-12-10'));
  assert.equal(both.total, 1000000 + 1000000);
  assert.deepEqual(both.months.map(m => m.days), [10, 10]);
  assert.equal(PC.proratedExpenses({}, PC.customRange('2026-12-01', '2026-12-31')).total, 0);
  assert.equal(PC.proratedExpenses(exp, PC.customRange('2026-12-15', '2027-01-15')).months.length, 2);
});

test('แสดงผลเงินและ CSV', () => {
  assert.equal(PC.baht(123456), '฿1,234.56');
  assert.equal(PC.baht(-60000), '−฿600');
  assert.equal(PC.baht(0), '฿0');
  assert.equal(PC.plain(99000), '990.00');
  assert.equal(PC.inputMoney(3550), '35.50');
  assert.equal(PC.inputQty(2500), '2.5');
  const out = PC.csv([['ชื่อ', 'ราคา'], ['ช่อ "พิเศษ", ใหญ่', '990.00'], ['=SUM(A1)', '-5.00']]);
  assert.equal(out, '\ufeffชื่อ,ราคา\r\n"ช่อ ""พิเศษ"", ใหญ่",990.00\r\n\'=SUM(A1),-5.00');
});

test('แก้ตามผลตรวจ: ชื่อล่าสุด ช่วงยาว และสูตรใน CSV', () => {
  const now = Date.parse('2026-12-31T05:00:00Z'), d = k => Date.parse(k + 'T05:00:00Z');
  const mk = (name, day) => ({ productId: 'p1', name, qty: 1, price: 10000, unitCost: 4000, status: 'done', soldAt: d(day) });
  const range = PC.lastDays(30, now);
  for (const list of [[mk('ชื่อใหม่', '2026-12-20'), mk('ชื่อเก่า', '2026-12-05')], [mk('ชื่อเก่า', '2026-12-05'), mk('ชื่อใหม่', '2026-12-20')]]) {
    const s = PC.summarize(list, range);
    assert.equal(s.products.length, 1);
    assert.equal(s.products[0].name, 'ชื่อใหม่');
  }
  const exp = { '202612': { rent: 3100000 } };
  assert.equal(PC.proratedExpenses(exp, PC.customRange('2000-01-01', '2026-12-31')).total, 3100000);
  assert.equal(PC.csv([[' =1+1', '＝SUM(A1)', '\n@x']]), '\ufeff\' =1+1,\'＝SUM(A1),"\'\n@x"');
});
