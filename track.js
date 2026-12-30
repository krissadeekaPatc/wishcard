// บันทึกการเข้าดูหน้า: เครื่องไหน เข้ากี่ครั้ง (ไม่กระทบการแสดงผลถ้าล้มเหลว)
(async function () {
  try {
    if (/[?&]notrack/.test(location.search)) { localStorage.setItem('wc_notrack', '1'); }
    if (localStorage.getItem('wc_notrack')) return; // เครื่องของเจ้าของ ไม่นับ
    if (/[?&]preview/.test(location.search)) return; // ผู้สร้างดูตัวอย่าง ไม่นับ
    const P = 'wishcard-af648', K = 'AIzaSyDRLomQr5Fx3OyaZaUNBJ16rdjDh24gnQY';
    const cut = (s, n) => String(s || '').slice(0, n);
    let vid = localStorage.getItem('wc_vid');
    if (!vid) {
      vid = [...crypto.getRandomValues(new Uint8Array(8))].map(b => b.toString(16).padStart(2, '0')).join('');
      localStorage.setItem('wc_vid', vid);
    }
    const n = (parseInt(localStorage.getItem('wc_n') || '0', 10) || 0) + 1;
    localStorage.setItem('wc_n', String(n));

    const ua = navigator.userAgent;
    let model = '', os = '', browser = '';
    // Android บอกรุ่นเครื่องได้ (Chrome) / iPhone บอกได้แค่ว่าเป็น iPhone
    try {
      if (navigator.userAgentData && navigator.userAgentData.getHighEntropyValues) {
        const h = await navigator.userAgentData.getHighEntropyValues(['model', 'platformVersion']);
        model = h.model || '';
        os = (navigator.userAgentData.platform || '') + ' ' + (h.platformVersion || '');
      }
    } catch (e) {}
    if (!model) {
      const m = ua.match(/\(Linux; Android [^;]+; ([^;)]+)/);
      if (m) model = m[1].replace(/ Build.*$/, '');
      else if (/iPhone/.test(ua)) model = 'iPhone';
      else if (/iPad/.test(ua)) model = 'iPad';
      else if (/Macintosh/.test(ua)) model = 'Mac';
      else if (/Windows/.test(ua)) model = 'Windows PC';
    }
    if (!os.trim()) {
      const io = ua.match(/OS (\d+[_\d]*) like Mac OS X/);
      const an = ua.match(/Android ([\d.]+)/);
      os = io ? 'iOS ' + io[1].replace(/_/g, '.') : an ? 'Android ' + an[1] : /Mac OS X/.test(ua) ? 'macOS' : /Windows/.test(ua) ? 'Windows' : '';
    }
    browser = /Line\//.test(ua) ? 'LINE' : /FBAN|FBAV/.test(ua) ? 'Facebook' : /Instagram/.test(ua) ? 'Instagram'
      : /CriOS|Chrome\//.test(ua) ? 'Chrome' : /FxiOS|Firefox/.test(ua) ? 'Firefox' : /Safari/.test(ua) ? 'Safari' : 'อื่นๆ';

    let ip = '', loc = '';
    try {
      const t = await (await fetch('/cdn-cgi/trace', { cache: 'no-store' })).text();
      ip = (t.match(/^ip=(.*)$/m) || [])[1] || '';
      loc = (t.match(/^loc=(.*)$/m) || [])[1] || '';
    } catch (e) {}

    const page = location.pathname.replace(/^\//, '') || 'index.html';
    const qs0 = new URLSearchParams(location.search), card = qs0.get('id') || qs0.get('c') || '';
    const f = {
      vid: { stringValue: cut(vid, 40) }, n: { integerValue: String(n) },
      page: { stringValue: cut(page, 40) }, card: { stringValue: cut(card, 20) },
      ua: { stringValue: cut(ua, 400) }, model: { stringValue: cut(model, 80) },
      os: { stringValue: cut(os.trim(), 60) }, browser: { stringValue: cut(browser, 60) },
      screen: { stringValue: cut(screen.width + 'x' + screen.height + '@' + (devicePixelRatio || 1), 30) },
      lang: { stringValue: cut(navigator.language, 20) },
      tz: { stringValue: cut(Intl.DateTimeFormat().resolvedOptions().timeZone, 60) },
      ip: { stringValue: cut(ip, 60) }, loc: { stringValue: cut(loc, 10) },
      ref: { stringValue: cut(document.referrer, 200) }
    };
    const id = Date.now().toString(36) + vid.slice(0, 6);
    // บันทึกว่าเล่นไปถึงไหน (หน้า / เป่าเทียน / ขูดรูป) ครั้งละ 1 ขั้น ไม่ซ้ำ
    const sent = new Set(), q = (window.wcQ || []);
    // สถิติให้ร้าน (เฉพาะการ์ดจาก QR ร้าน): เก็บแค่ยอดรวม ไม่มี IP ไม่มีรุ่นเครื่อง
    const dev = /iPhone|iPad/.test(ua) ? 'ios' : /Android/.test(ua) ? 'android' : 'pc';
    const src = /Line\//.test(ua) ? 'line' : /FBAN|FBAV/.test(ua) ? 'facebook' : /Instagram/.test(ua) ? 'instagram' : 'web';
    let shopP = null; const svSent = new Set(), svWait = [];
    function sv(kind) {
      if (!shopP) { svWait.push(kind); return; }
      if (svSent.has(kind)) return; svSent.add(kind);
      shopP.then(function (o) {
        if (!o) return;
        fetch('https://firestore.googleapis.com/v1/projects/' + P + '/databases/(default)/documents:commit?key=' + K, {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, keepalive: true,
          body: JSON.stringify({ writes: [{
            update: { name: 'projects/' + P + '/databases/(default)/documents/sv/' + id + '_' + kind,
              fields: { shop: { stringValue: o.shop }, owner: { stringValue: o.owner }, code: { stringValue: o.code },
                vid: { stringValue: cut(vid, 40) }, kind: { stringValue: kind }, dev: { stringValue: dev }, src: { stringValue: src } } },
            updateTransforms: [{ fieldPath: 'at', setToServerValue: 'REQUEST_TIME' }],
            currentDocument: { exists: false } }] })
        }).catch(function () {});
      });
    }
    window.wcShop = function (shop, code) {
      if (shopP || !/^[a-z0-9]{1,30}$/i.test(shop)) return;
      shopP = fetch('https://firestore.googleapis.com/v1/projects/' + P + '/databases/(default)/documents/shops/' + shop + '?key=' + K)
        .then(function (r) { return r.ok ? r.json() : null; })
        .then(function (d) { return d && d.fields && d.fields.ownerUid ? { shop: shop, code: code, owner: d.fields.ownerUid.stringValue } : null; })
        .catch(function () { return null; });
      sv('open'); svWait.splice(0).forEach(sv);
    };
    window.wcStep = function (step) {
      step = cut(step, 20);
      if (sent.has(step)) return; sent.add(step);
      const m = step.match(/^s(\d+)\/(\d+)$/);
      if (m && m[1] === m[2]) sv('end');
      if (step === 'cake' || step === 'scratch') sv(step);
      fetch('https://firestore.googleapis.com/v1/projects/' + P + '/databases/(default)/documents:commit?key=' + K, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, keepalive: true,
        body: JSON.stringify({ writes: [{
          update: { name: 'projects/' + P + '/databases/(default)/documents/events/' + id + '_' + step.replace(/[^a-z0-9]/gi, '-'),
            fields: { view: { stringValue: id }, vid: { stringValue: cut(vid, 40) }, step: { stringValue: step } } },
          updateTransforms: [{ fieldPath: 'at', setToServerValue: 'REQUEST_TIME' }],
          currentDocument: { exists: false } }] })
      }).catch(function () {});
    };
    if (window.wcSQ) window.wcShop(window.wcSQ[0], window.wcSQ[1]);
    await fetch('https://firestore.googleapis.com/v1/projects/' + P + '/databases/(default)/documents:commit?key=' + K, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, keepalive: true,
      body: JSON.stringify({ writes: [{
        update: { name: 'projects/' + P + '/databases/(default)/documents/views/' + id, fields: f },
        updateTransforms: [{ fieldPath: 'at', setToServerValue: 'REQUEST_TIME' }],
        currentDocument: { exists: false } }] })
    });
    (window.wcQ || []).forEach(s => window.wcStep(s)); window.wcQ = null;
  } catch (e) {}
})();
