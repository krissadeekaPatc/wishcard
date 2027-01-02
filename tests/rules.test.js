// ทดสอบ firestore.rules กับ emulator (ไม่แตะข้อมูลจริง): cd tests && npm run rules
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { initializeTestEnvironment, assertFails, assertSucceeds } = require('@firebase/rules-unit-testing');
const { doc, getDoc, getDocs, setDoc, updateDoc, deleteDoc, collection, collectionGroup, query, where,
  serverTimestamp, Timestamp } = require('firebase/firestore');

let env;
const A = 'owneraaaa1', B = 'ownerbbbb2', ADMIN = 'Z1GukQ1L6SdMyzp2PfbWUb5OFKA3';
const db = uid => env.authenticatedContext(uid).firestore();
const anon = () => env.unauthenticatedContext().firestore();
const admin = () => env.authenticatedContext(ADMIN, { email: 'krissadeeka@sendjoy.store', firebase: { sign_in_provider: 'password' } }).firestore();

const product = (over = {}) => ({ name: 'ช่อกุหลาบ', category: 'ดอกไม้', sku: '', price: 99000,
  items: '[{"n":"กุหลาบ","q":10000,"u":"ดอก","c":3500}]', labor: 10000, packaging: 8000, other: 7000, card: 0,
  unitCost: 60000, archived: false, createdAt: serverTimestamp(), updatedAt: serverTimestamp(), ...over });
const order = (over = {}) => ({ productId: 'prod000001', name: 'ช่อกุหลาบ', category: 'ดอกไม้', qty: 1, price: 99000,
  discount: 0, shipIn: 0, shipOut: 0, fee: 0, other: 0, unitCost: 60000, snap: '{"unit":60000}', override: false,
  code: '', note: '', status: 'done', refund: 0, soldAt: Timestamp.now(), createdAt: serverTimestamp(),
  updatedAt: serverTimestamp(), ...over });
const expense = (over = {}) => ({ rent: 800000, salary: 0, subscription: 39000, utilities: 0, ads: 0, other: 0,
  updatedAt: serverTimestamp(), ...over });

test.before(async () => {
  env = await initializeTestEnvironment({ projectId: 'demo-sendjoy',
    firestore: { rules: fs.readFileSync(path.join(__dirname, '../firestore.rules'), 'utf8') } });
});
test.after(() => env.cleanup());
test.beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async ctx => {
    const d = ctx.firestore(), exp = Timestamp.fromMillis(Date.now() + 30 * 864e5);
    await setDoc(doc(d, 'shops/shopaaaaaaa1'), { name: 'ร้าน A', plan: 'basic', quota: 60, expiresAt: exp, ownerUid: A, email: 'a@example.com' });
    await setDoc(doc(d, 'shops/shopbbbbbbb2'), { name: 'ร้าน B', plan: 'pro', quota: 250, expiresAt: exp, ownerUid: B, email: 'b@example.com' });
    await setDoc(doc(d, 'shops/shopaaaaaaa1/products/prod000001'), { ...product(), createdAt: Timestamp.now(), updatedAt: Timestamp.now() });
    await setDoc(doc(d, 'shops/shopaaaaaaa1/orders/order00001'), { ...order(), createdAt: Timestamp.now(), updatedAt: Timestamp.now() });
    await setDoc(doc(d, 'shops/shopaaaaaaa1/expenses/202612'), { ...expense(), updatedAt: Timestamp.now() });
  });
});

const P = 'shops/shopaaaaaaa1/products/', O = 'shops/shopaaaaaaa1/orders/', E = 'shops/shopaaaaaaa1/expenses/';

test('เจ้าของร้านอ่านและเขียนข้อมูลของร้านตัวเองได้', async () => {
  await assertSucceeds(setDoc(doc(db(A), P + 'prodnew0001'), product()));
  await assertSucceeds(getDoc(doc(db(A), P + 'prod000001')));
  await assertSucceeds(getDocs(collection(db(A), 'shops/shopaaaaaaa1/products')));
  await assertSucceeds(setDoc(doc(db(A), O + 'ordernew001'), order()));
  await assertSucceeds(getDocs(query(collection(db(A), 'shops/shopaaaaaaa1/orders'), where('soldAt', '>=', Timestamp.fromMillis(0)))));
  await assertSucceeds(setDoc(doc(db(A), E + '202701'), expense()));
  await assertSucceeds(setDoc(doc(db(A), E + '202612'), expense({ rent: 900000 })));
});

test('ร้านอื่น คนไม่ล็อกอิน และแอดมิน เข้าข้อมูลร้าน A ไม่ได้', async () => {
  for (const d of [db(B), anon(), admin()]) {
    await assertFails(getDoc(doc(d, P + 'prod000001')));
    await assertFails(getDocs(collection(d, 'shops/shopaaaaaaa1/products')));
    await assertFails(getDoc(doc(d, O + 'order00001')));
    await assertFails(getDocs(collection(d, 'shops/shopaaaaaaa1/orders')));
    await assertFails(getDoc(doc(d, E + '202612')));
    await assertFails(setDoc(doc(d, P + 'prodhack001'), product()));
    await assertFails(setDoc(doc(d, O + 'orderhack01'), order()));
    await assertFails(updateDoc(doc(d, O + 'order00001'), { status: 'cancelled', updatedAt: serverTimestamp() }));
    await assertFails(updateDoc(doc(d, P + 'prod000001'), { price: 1, updatedAt: serverTimestamp() }));
    await assertFails(setDoc(doc(d, E + '202612'), expense()));
  }
  await assertFails(getDocs(collectionGroup(db(B), 'orders')));
  await assertFails(getDocs(collectionGroup(db(A), 'orders')));
  await assertFails(setDoc(doc(db(A), 'shops/shopbbbbbbb2/products/prodhack001'), product()));
  await assertFails(setDoc(doc(db(A), 'shops/noshop000000/products/prodhack001'), product()));
});

test('สินค้า: ตรวจรูปแบบข้อมูล', async () => {
  const bad = { 'ราคาติดลบ': { price: -1 }, 'ราคาเป็นทศนิยม': { price: 990.5 }, 'ราคาเป็นข้อความ': { price: '990' },
    'ชื่อว่าง': { name: '' }, 'ชื่อยาวเกิน': { name: 'ก'.repeat(61) }, 'ฟิลด์แปลกปลอม': { ownerUid: A },
    'ต้นทุนรวมน้อยกว่าส่วนประกอบ': { unitCost: 100 }, 'เวลาจากเครื่องลูกค้า': { updatedAt: Timestamp.fromMillis(0) },
    'createdAt จากเครื่องลูกค้า': { createdAt: Timestamp.fromMillis(0) }, 'เงินเกินเพดาน': { price: 100000000001 },
    'archived ไม่ใช่ boolean': { archived: 'yes' }, 'สูตรยาวเกิน': { items: 'x'.repeat(6001) } };
  for (const [why, over] of Object.entries(bad)) await assertFails(setDoc(doc(db(A), P + 'prodbad0001'), product(over)), why);
  const missing = product(); delete missing.card;
  await assertFails(setDoc(doc(db(A), P + 'prodbad0001'), missing));
  await assertFails(setDoc(doc(db(A), P + 'BAD ID'), product()));
});

test('สินค้า: แก้ไขและเก็บเข้าคลังได้ แต่ลบไม่ได้ และ createdAt ต้องคงเดิม', async () => {
  await assertSucceeds(updateDoc(doc(db(A), P + 'prod000001'), { price: 129000, archived: true, updatedAt: serverTimestamp() }));
  await assertFails(updateDoc(doc(db(A), P + 'prod000001'), { createdAt: serverTimestamp(), updatedAt: serverTimestamp() }));
  await assertFails(updateDoc(doc(db(A), P + 'prod000001'), { price: 1 }));
  await assertFails(deleteDoc(doc(db(A), P + 'prod000001')));
});

test('ออเดอร์: ตรวจรูปแบบข้อมูลตอนสร้าง', async () => {
  const bad = { 'จำนวน 0': { qty: 0 }, 'จำนวนทศนิยม': { qty: 1.5 }, 'ส่วนลดติดลบ': { discount: -100 },
    'สร้างเป็นยกเลิก': { status: 'cancelled' }, 'มียอดคืนตั้งแต่สร้าง': { refund: 100 },
    'วันขายล่วงหน้าเกินไป': { soldAt: Timestamp.fromMillis(Date.now() + 5 * 864e5) }, 'วันขายเป็นข้อความ': { soldAt: '2026-12-01' },
    'รหัส QR ผิดรูปแบบ': { code: 'AB CD' }, 'โน้ตยาวเกิน': { note: 'x'.repeat(201) }, 'ฟิลด์แปลกปลอม': { profit: 1 },
    'เวลาจากเครื่องลูกค้า': { createdAt: Timestamp.fromMillis(0) }, 'override ไม่ใช่ boolean': { override: 1 } };
  for (const [why, over] of Object.entries(bad)) await assertFails(setDoc(doc(db(A), O + 'orderbad001'), order(over)), why);
  await assertSucceeds(setDoc(doc(db(A), O + 'orderok0001'), order({ code: 'abcd2345', soldAt: Timestamp.fromMillis(Date.now() - 40 * 864e5) })));
});

test('ออเดอร์: ตัวเลขและสำเนาต้นทุนแก้ไม่ได้หลังบันทึก เปลี่ยนได้เฉพาะสถานะ', async () => {
  const ref = doc(db(A), O + 'order00001'), now = { updatedAt: serverTimestamp() };
  for (const over of [{ price: 1 }, { unitCost: 1 }, { snap: '{}' }, { qty: 9 }, { discount: 1 }, { soldAt: Timestamp.now() },
    { productId: 'x' }, { shipOut: 1 }, { createdAt: serverTimestamp() }]) {
    await assertFails(updateDoc(ref, { ...over, ...now }), JSON.stringify(Object.keys(over)));
  }
  await assertFails(updateDoc(ref, { status: 'paid', ...now }));
  await assertFails(updateDoc(ref, { status: 'done', refund: 500, ...now }));
  await assertFails(updateDoc(ref, { status: 'refunded', refund: -1, ...now }));
  await assertFails(updateDoc(ref, { status: 'cancelled' }));
  await assertSucceeds(updateDoc(ref, { status: 'refunded', refund: 99000, note: 'ลูกค้าขอคืน', ...now }));
  await assertSucceeds(updateDoc(ref, { status: 'cancelled', refund: 0, ...now }));
  await assertSucceeds(updateDoc(ref, { status: 'done', refund: 0, ...now }));
  await assertFails(deleteDoc(ref));
  const kept = (await getDoc(ref)).data();
  assert.equal(kept.price, 99000);
  assert.equal(kept.unitCost, 60000);
  assert.equal(kept.snap, '{"unit":60000}');
});

test('ค่าใช้จ่ายรายเดือน: ตรวจรหัสเดือนและตัวเลข', async () => {
  await assertFails(setDoc(doc(db(A), E + '2026-12'), expense()));
  await assertFails(setDoc(doc(db(A), E + '202613'), expense()));
  await assertFails(setDoc(doc(db(A), E + '202612'), expense({ rent: -5 })));
  await assertFails(setDoc(doc(db(A), E + '202612'), expense({ tax: 5 })));
  await assertFails(deleteDoc(doc(db(A), E + '202612')));
});

test('แพ็กหมดอายุ: เจ้าของอ่านได้ แต่เพิ่มหรือแก้สินค้า ออเดอร์ ค่าใช้จ่ายไม่ได้ · ต่ออายุแล้วกลับมาเขียนได้', async () => {
  const setExp = ms => env.withSecurityRulesDisabled(ctx => setDoc(doc(ctx.firestore(), 'shops/shopaaaaaaa1'),
    { expiresAt: Timestamp.fromMillis(Date.now() + ms) }, { merge: true }));
  await setExp(-864e5);
  await assertSucceeds(getDoc(doc(db(A), P + 'prod000001')));
  await assertSucceeds(getDocs(collection(db(A), 'shops/shopaaaaaaa1/products')));
  await assertSucceeds(getDoc(doc(db(A), O + 'order00001')));
  await assertSucceeds(getDoc(doc(db(A), E + '202612')));
  await assertFails(setDoc(doc(db(A), P + 'prodnew0001'), product()));
  await assertFails(updateDoc(doc(db(A), P + 'prod000001'), { archived: true, updatedAt: serverTimestamp() }));
  await assertFails(setDoc(doc(db(A), O + 'ordernew001'), order()));
  await assertFails(updateDoc(doc(db(A), O + 'order00001'), { status: 'cancelled', updatedAt: serverTimestamp() }));
  await assertFails(setDoc(doc(db(A), E + '202701'), expense()));
  await assertFails(setDoc(doc(db(A), E + '202612'), expense({ rent: 900000 })));
  // ร้าน B ยังไม่หมดอายุ ไม่ได้รับผลกระทบ และยังเข้าร้าน A ไม่ได้
  await assertFails(getDoc(doc(db(B), P + 'prod000001')));
  await setExp(864e5);
  await assertSucceeds(setDoc(doc(db(A), P + 'prodnew0001'), product()));
  await assertSucceeds(updateDoc(doc(db(A), O + 'order00001'), { status: 'cancelled', updatedAt: serverTimestamp() }));
});

test('กฎเดิมยังทำงานเหมือนเดิม', async () => {
  await assertSucceeds(getDoc(doc(anon(), 'shops/shopaaaaaaa1')));
  await assertFails(getDocs(collection(db(B), 'shops')));
  await assertSucceeds(getDocs(query(collection(db(A), 'shops'), where('ownerUid', '==', A))));
  await assertFails(updateDoc(doc(db(A), 'shops/shopaaaaaaa1'), { quota: 9999 }));
  await assertSucceeds(updateDoc(doc(admin(), 'shops/shopaaaaaaa1'), { quota: 61 }));
  const code = { status: 'blank', shop: 'ร้าน A', shopId: 'shopaaaaaaa1', batch: '20261231-ab12', createdAt: serverTimestamp() };
  await assertSucceeds(setDoc(doc(db(A), 'codes/abcd2345ef'), code));
  await assertFails(setDoc(doc(db(B), 'codes/abcd2345eg'), code));
  await assertSucceeds(getDoc(doc(anon(), 'codes/abcd2345ef')));
  await assertFails(setDoc(doc(db(A), 'cards/abcdef12'), { name: 'x', wish: 'y', createdAt: serverTimestamp() }));
  await assertFails(getDocs(collection(db(A), 'leads')));
  // กรอกการ์ด + นับโควตาใน commit เดียวกัน (ไม่ต้องล็อกอิน)
  const { writeBatch } = require('firebase/firestore');
  const ym = new Date().toISOString().slice(0, 7).replace('-', '');
  const fill = d => writeBatch(d)
    .update(doc(d, 'codes/abcd2345ef'), { status: 'filled', name: 'คุณแม่', wish: 'สุขสันต์วันเกิด', filledAt: serverTimestamp() })
    .set(doc(d, 'usage/shopaaaaaaa1_' + ym), { shopId: 'shopaaaaaaa1', count: 1, last: 'abcd2345ef' }).commit();
  await assertSucceeds(fill(anon()));
  await assertFails(updateDoc(doc(anon(), 'codes/abcd2345ef'), { name: 'แก้ทีหลัง' }));
});

test('โลโก้ร้าน: เจ้าของตั้งและลบของตัวเอง คนอื่นอ่านได้อย่างเดียว แอดมินลบได้', async () => {
  const L = 'shopLogos/shopaaaaaaa1', png = 'data:image/png;base64,iVBORw0KGgo=', logo = (over = {}) => ({ data: png, updatedAt: serverTimestamp(), ...over });
  await assertSucceeds(setDoc(doc(db(A), L), logo()));
  await assertSucceeds(setDoc(doc(db(A), L), logo({ data: 'data:image/jpeg;base64,/9j/4AAQ' })));
  for (const d of [anon(), db(B), admin()]) await assertSucceeds(getDoc(doc(d, L)));
  for (const d of [anon(), db(A), db(B), admin()]) await assertFails(getDocs(collection(d, 'shopLogos')));
  // คนอื่นตั้งหรือแก้โลโก้ร้าน A ไม่ได้ (รวมแอดมิน) และร้าน A ตั้งให้ร้าน B หรือร้านที่ไม่มีอยู่ไม่ได้
  for (const d of [anon(), db(B), admin()]) await assertFails(setDoc(doc(d, L), logo()));
  await assertFails(setDoc(doc(db(A), 'shopLogos/shopbbbbbbb2'), logo()));
  await assertFails(setDoc(doc(db(A), 'shopLogos/nosuchshop01'), logo()));
  // รูปแบบข้อมูล
  for (const bad of [{ data: 'data:image/svg+xml;base64,PHN2Zz4=' }, { data: 'data:text/html;base64,PGI+' }, { data: 'https://example.com/a.png' },
    { data: 'data:image/png;base64,AAAA"><script>' }, { data: 'data:image/png;base64,' + 'A'.repeat(60001) }, { data: 123 }, { data: '' },
    { extra: 1 }, { updatedAt: Timestamp.fromMillis(1) }]) await assertFails(setDoc(doc(db(A), L), logo(bad)));
  await assertFails(setDoc(doc(db(A), L), { data: png }));
  await assertSucceeds(setDoc(doc(db(A), L), logo({ data: 'data:image/jpeg;base64,' + 'A'.repeat(59000) })));
  // ลบ
  for (const d of [anon(), db(B)]) await assertFails(deleteDoc(doc(d, L)));
  await assertSucceeds(deleteDoc(doc(db(A), L)));
  await assertSucceeds(setDoc(doc(db(A), L), logo()));
  await assertSucceeds(deleteDoc(doc(admin(), L)));
});
