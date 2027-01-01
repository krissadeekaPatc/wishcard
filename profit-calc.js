/* SendJoy · ต้นทุนและกำไร: สูตรคำนวณทั้งหมด (ไม่มี DOM ไม่มี network ใช้ได้ทั้งในเบราว์เซอร์และ Node)
   เงินทุกค่าเป็น "สตางค์" จำนวนเต็ม · จำนวนวัตถุดิบเป็น "หนึ่งในพัน" จำนวนเต็ม (1.5 = 1500) · ปัดเศษตอนแสดงผลเท่านั้น */
(function (root) {
  'use strict';
  var MAX_MONEY = 100000000000; // 1,000 ล้านบาท ต่อช่อง (ตรงกับ firestore.rules)
  var DAY = 864e5, BKK = 7 * 36e5;
  var STATUSES = ['done', 'cancelled', 'refunded'];
  var EXPENSE_KEYS = ['rent', 'salary', 'subscription', 'utilities', 'ads', 'other'];
  var PART_KEYS = ['items', 'labor', 'packaging', 'card', 'other'];

  function int(v) { return Number.isSafeInteger(v) && v >= 0 ? v : 0; }

  // "1,234.5" -> 123450 · คืน null ถ้าไม่ใช่ตัวเลขเงินที่ถูกต้อง (ไม่ใช้ float จึงไม่มีเศษเพี้ยน)
  function parseFixed(text, decimals, max) {
    var s = String(text == null ? '' : text).replace(/[,\s฿]/g, '');
    if (s === '') return 0;
    var m = /^(\d{1,12})?(?:\.(\d*))?$/.exec(s);
    if (!m || (m[1] === undefined && !m[2])) return null;
    var frac = m[2] || '';
    if (frac.length > decimals) return null;
    var n = Number((m[1] || '0') + (frac + '000').slice(0, decimals));
    return Number.isSafeInteger(n) && n <= max ? n : null;
  }
  function toSatang(text) { return parseFixed(text, 2, MAX_MONEY); }
  function toMilli(text) { return parseFixed(text, 3, 1000000000); }

  function lineCost(qtyMilli, unitSatang) { return Math.round(int(qtyMilli) * int(unitSatang) / 1000); }

  function parseItems(raw) {
    var list = raw;
    if (typeof raw === 'string') { try { list = JSON.parse(raw || '[]'); } catch (e) { list = []; } }
    if (!Array.isArray(list)) return [];
    return list.slice(0, 40).map(function (x) {
      x = x || {};
      return { n: String(x.n || '').slice(0, 40), q: int(x.q), u: String(x.u || '').slice(0, 12), c: int(x.c) };
    });
  }

  // ต้นทุนต่อชิ้นของสินค้า: แต่ละค่าอยู่ในช่องเดียว จึงนับครั้งเดียวเสมอ
  function productParts(p) {
    p = p || {};
    var items = parseItems(p.items).reduce(function (s, x) { return s + lineCost(x.q, x.c); }, 0);
    var parts = { items: items, labor: int(p.labor), packaging: int(p.packaging), card: int(p.card), other: int(p.other) };
    parts.unit = parts.items + parts.labor + parts.packaging + parts.card + parts.other;
    return parts;
  }

  function margin(profit, revenue) { return revenue > 0 ? profit / revenue * 100 : null; }

  function productSummary(p) {
    var parts = productParts(p), price = int(p && p.price), profit = price - parts.unit;
    return { price: price, cost: parts.unit, parts: parts, profit: profit, margin: margin(profit, price) };
  }

  // รายการที่อาจถูกนับซ้ำ: ชื่อซ้ำกัน หรือใส่ทั้งในวัตถุดิบและในช่องเฉพาะ
  function duplicateWarnings(p) {
    var out = [], seen = {}, items = parseItems(p && p.items);
    items.forEach(function (x) {
      var k = x.n.trim().toLowerCase();
      if (!k) return;
      if (seen[k] && out.indexOf('dup:' + x.n.trim()) < 0) out.push('dup:' + x.n.trim());
      seen[k] = true;
    });
    function has(re) { return items.some(function (x) { return re.test(x.n); }); }
    if (int(p && p.labor) > 0 && has(/แรง|labor|labour/i)) out.push('labor');
    if (int(p && p.packaging) > 0 && has(/แพ็ก|แพค|กล่อง|ห่อ|ริบบิ้น|ถุง|pack|box|wrap|ribbon/i)) out.push('packaging');
    if (int(p && p.card) > 0 && has(/การ์ด|qr|sendjoy|card/i)) out.push('card');
    return out;
  }

  // สำเนาต้นทุน ณ วันที่ขาย เก็บไปกับออเดอร์ แก้สินค้าทีหลังจึงไม่กระทบกำไรย้อนหลัง
  function snapshot(p) {
    var parts = productParts(p);
    return JSON.stringify({ items: parseItems(p.items), labor: parts.labor, packaging: parts.packaging,
      card: parts.card, other: parts.other, itemsTotal: parts.items, unit: parts.unit });
  }

  function readSnap(raw) {
    var s = null;
    try { s = typeof raw === 'string' ? JSON.parse(raw) : raw; } catch (e) { s = null; }
    if (!s || typeof s !== 'object') return null;
    return { items: int(s.itemsTotal), labor: int(s.labor), packaging: int(s.packaging), card: int(s.card), other: int(s.other) };
  }

  /* รายรับสุทธิ = ราคาขาย × จำนวน − ส่วนลด + ค่าส่งที่เก็บจากลูกค้า
     ต้นทุนตรง  = จำนวน × ต้นทุนต่อชิ้น + ค่าส่งที่ร้านจ่าย + ค่าธรรมเนียม + ต้นทุนอื่นของออเดอร์
     ยกเลิก  = ไม่นับทั้งรายรับและต้นทุน · คืนเงิน = หักยอดที่คืนออกจากรายรับ ต้นทุนยังนับ (ของทำ/ส่งไปแล้ว) */
  function orderCalc(o) {
    o = o || {};
    var status = STATUSES.indexOf(o.status) < 0 ? 'done' : o.status;
    var qty = Math.max(1, int(o.qty)), unit = int(o.unitCost);
    var gross = int(o.price) * qty, billed = gross - int(o.discount) + int(o.shipIn);
    var cats = { items: 0, labor: 0, packaging: 0, card: 0, other: 0, custom: 0,
      shipOut: int(o.shipOut), fee: int(o.fee), orderOther: int(o.other) };
    var snap = o.override ? null : readSnap(o.snap);
    var snapSum = snap ? snap.items + snap.labor + snap.packaging + snap.card + snap.other : -1;
    if (snap && snapSum === unit) PART_KEYS.forEach(function (k) { cats[k] = snap[k] * qty; });
    else cats.custom = unit * qty;
    var direct = unit * qty + cats.shipOut + cats.fee + cats.orderOther;
    var refund = status === 'refunded' ? Math.min(int(o.refund), Math.max(0, billed)) : 0;
    if (status === 'cancelled') {
      Object.keys(cats).forEach(function (k) { cats[k] = 0; });
      return { status: status, qty: qty, billed: billed, refund: 0, revenue: 0, direct: 0, profit: 0, margin: null, cats: cats, counted: false, completed: false };
    }
    var revenue = billed - refund, profit = revenue - direct;
    return { status: status, qty: qty, billed: billed, refund: refund, revenue: revenue, direct: direct, profit: profit,
      margin: margin(profit, revenue), cats: cats, counted: true, completed: status === 'done' };
  }

  // ---- วันที่ (เวลาไทย UTC+7) ----
  function dayKey(ms) { return new Date(ms + BKK).toISOString().slice(0, 10); }
  function dayStart(key) { return Date.parse(key + 'T00:00:00Z') - BKK; }
  // ช่วง n วันล่าสุด รวมวันนี้: [from, to) เป็น ms
  function lastDays(n, now) {
    var to = dayStart(dayKey(now)) + DAY;
    return { from: to - n * DAY, to: to };
  }
  function customRange(fromKey, toKey) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(fromKey) || !/^\d{4}-\d{2}-\d{2}$/.test(toKey)) return null;
    var from = dayStart(fromKey), to = dayStart(toKey) + DAY;
    return isFinite(from) && isFinite(to) && to > from ? { from: from, to: to } : null;
  }

  function bucketSize(range) {
    var days = Math.round((range.to - range.from) / DAY);
    return days <= 31 ? 1 : days <= 182 ? 7 : 30;
  }

  function summarize(orders, range) {
    var total = { revenue: 0, direct: 0, profit: 0, completed: 0, completedProfit: 0, cancelled: 0, refunded: 0, refundAmount: 0, units: 0 };
    var cats = { items: 0, labor: 0, packaging: 0, card: 0, other: 0, custom: 0, shipOut: 0, fee: 0, orderOther: 0 };
    var size = bucketSize(range), count = Math.ceil((range.to - range.from) / (size * DAY));
    var series = [];
    for (var i = 0; i < count; i++) {
      var start = range.from + i * size * DAY;
      series.push({ from: start, to: Math.min(range.to, start + size * DAY), revenue: 0, direct: 0, profit: 0, orders: 0 });
    }
    var products = {};
    (orders || []).forEach(function (o) {
      var at = +o.soldAt;
      if (!(at >= range.from && at < range.to)) return;
      var c = orderCalc(o);
      if (c.status === 'cancelled') { total.cancelled++; return; }
      if (c.status === 'refunded') { total.refunded++; total.refundAmount += c.refund; }
      total.revenue += c.revenue; total.direct += c.direct; total.profit += c.profit;
      if (c.completed) { total.completed++; total.completedProfit += c.profit; total.units += c.qty; }
      Object.keys(cats).forEach(function (k) { cats[k] += c.cats[k]; });
      var b = series[Math.floor((at - range.from) / (size * DAY))];
      if (b) { b.revenue += c.revenue; b.direct += c.direct; b.profit += c.profit; b.orders++; }
      var key = o.productId || 'name:' + (o.name || '');
      var p = products[key] || (products[key] = { key: key, name: o.name || '-', at: at, revenue: 0, direct: 0, profit: 0, qty: 0, orders: 0 });
      if (at >= p.at && o.name) { p.name = o.name; p.at = at; } // ใช้ชื่อล่าสุดของสินค้า
      p.revenue += c.revenue; p.direct += c.direct; p.profit += c.profit; p.orders++;
      if (c.completed) p.qty += c.qty;
    });
    total.margin = margin(total.profit, total.revenue);
    total.avgProfit = total.completed ? Math.round(total.completedProfit / total.completed) : null;
    var top = Object.keys(products).map(function (k) { products[k].margin = margin(products[k].profit, products[k].revenue); return products[k]; })
      .sort(function (a, b) { return b.profit - a.profit || b.revenue - a.revenue; });
    return { total: total, cats: cats, series: series, bucketDays: size, products: top };
  }

  // ---- ค่าใช้จ่ายคงที่รายเดือน เฉลี่ยตามจำนวนวันที่อยู่ในช่วงที่เลือก ----
  function expenseTotal(e) { return EXPENSE_KEYS.reduce(function (s, k) { return s + int(e && e[k]); }, 0); }
  function monthKeys(range) {
    var out = [], d = new Date(range.from + BKK), end = dayKey(range.to - 1).slice(0, 7);
    var y = d.getUTCFullYear(), m = d.getUTCMonth();
    for (var i = 0; i < 1200; i++) {
      var k = y + '-' + String(m + 1).padStart(2, '0');
      out.push(k);
      if (k >= end) break;
      if (++m > 11) { m = 0; y++; }
    }
    return out;
  }
  function proratedExpenses(byMonth, range) {
    var sum = 0, months = [];
    monthKeys(range).forEach(function (k) {
      var y = +k.slice(0, 4), m = +k.slice(5, 7);
      var start = dayStart(k + '-01'), end = dayStart((m === 12 ? y + 1 : y) + '-' + String(m === 12 ? 1 : m + 1).padStart(2, '0') + '-01');
      var overlap = Math.max(0, Math.min(end, range.to) - Math.max(start, range.from));
      var full = expenseTotal((byMonth || {})[k.replace('-', '')]);
      var part = full * overlap / (end - start);
      sum += part;
      months.push({ month: k, total: full, days: Math.round(overlap / DAY), daysInMonth: Math.round((end - start) / DAY), share: Math.round(part) });
    });
    return { total: Math.round(sum), months: months };
  }

  // ---- แสดงผล ----
  function baht(satang, forceDecimals) {
    var v = Math.round(Number(satang) || 0), neg = v < 0, a = Math.abs(v), whole = Math.floor(a / 100), frac = a % 100;
    var s = String(whole).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    if (frac || forceDecimals) s += '.' + String(frac).padStart(2, '0');
    return (neg ? '−' : '') + '฿' + s;
  }
  function plain(satang) { var v = Math.round(Number(satang) || 0); return (v < 0 ? '-' : '') + Math.floor(Math.abs(v) / 100) + '.' + String(Math.abs(v) % 100).padStart(2, '0'); }
  function inputMoney(satang) { var v = int(satang); return v ? (v % 100 ? plain(v) : String(v / 100)) : ''; }
  function inputQty(milli) { var v = int(milli); return v ? String(v / 1000) : ''; }
  function pct(value) { return value === null || value === undefined || !isFinite(value) ? '–' : (Math.round(value * 100) / 100).toFixed(2).replace(/\.?0+$/, '') + '%'; }

  function csv(rows) {
    return '\ufeff' + rows.map(function (r) {
      return r.map(function (c) {
        var s = String(c == null ? '' : c);
        if (/^\s*[=+\-@＝＋－＠]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s)) s = "'" + s; // กันสูตรใน Excel
        return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
      }).join(',');
    }).join('\r\n');
  }

  var PC = { MAX_MONEY: MAX_MONEY, DAY: DAY, STATUSES: STATUSES, EXPENSE_KEYS: EXPENSE_KEYS, toSatang: toSatang, toMilli: toMilli,
    lineCost: lineCost, parseItems: parseItems, productParts: productParts, productSummary: productSummary, margin: margin,
    duplicateWarnings: duplicateWarnings, snapshot: snapshot, orderCalc: orderCalc, dayKey: dayKey, dayStart: dayStart,
    lastDays: lastDays, customRange: customRange, bucketSize: bucketSize, summarize: summarize, expenseTotal: expenseTotal,
    proratedExpenses: proratedExpenses, baht: baht, plain: plain, inputMoney: inputMoney, inputQty: inputQty, pct: pct, csv: csv };
  if (typeof module !== 'undefined' && module.exports) module.exports = PC; else root.PC = PC;
})(typeof self !== 'undefined' ? self : this);
