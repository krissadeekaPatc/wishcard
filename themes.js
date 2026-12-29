// ตัวเลือกปรับแต่งการ์ด (ใช้ร่วมกันระหว่าง create.html และ card.html)
// ถ้าเพิ่ม/ลบค่า ต้องแก้รายการใน firestore.rules ให้ตรงกันด้วย
window.WC = {
  themes: {
    pink:   { name: 'ชมพูหวาน', blobs: ['#ff7eb6', '#8f7bff', '#ffd36e'],
      bg: ['#ff8fb8,#c77dff', '#ffb36b,#ff6fa5', '#ff9ec4,#9b8cff', '#ffcf70,#ff8fa3', '#9b8cff,#ff8fb8', '#ff6fa5,#7b5cff'] },
    sunset: { name: 'พระอาทิตย์ตก', blobs: ['#ff9a5a', '#ff5e7e', '#ffd36e'],
      bg: ['#ff9a5a,#ff5e7e', '#ffb36b,#e85d75', '#ffcf70,#ff7a59', '#ff8a65,#c2407a', '#ffb36b,#ff6fa5', '#f76b1c,#b8336a'] },
    ocean:  { name: 'ทะเล', blobs: ['#4dd0e1', '#5c7cfa', '#a5f3fc'],
      bg: ['#4facfe,#00c6fb', '#43c6ac,#5c7cfa', '#36d1dc,#5b86e5', '#4dd0e1,#7b5cff', '#56ccf2,#2f80ed', '#2193b0,#6dd5ed'] },
    mint:   { name: 'มิ้นต์', blobs: ['#7fd8be', '#a3e635', '#fde68a'],
      bg: ['#7fd8be,#5fa8d3', '#a8e063,#56ab2f', '#7fd8be,#8f9bff', '#c6f6d5,#38b2ac', '#9be15d,#00b09b', '#43e97b,#38f9d7'] },
    night:  { name: 'กลางคืน', blobs: ['#7b5cff', '#ff6fa5', '#3b82f6'],
      bg: ['#1e1b4b,#4c1d95', '#0f172a,#5b21b6', '#1e1b4b,#be185d', '#111827,#3730a3', '#312e81,#831843', '#0f172a,#4c1d95'] },
    gold:   { name: 'ทองหรู', blobs: ['#fbbf24', '#f59e0b', '#fde68a'],
      bg: ['#b8860b,#f5d76e', '#8a6d1d,#e6b85c', '#c9a227,#7a4b0d', '#d4af37,#8b5a2b', '#a67c00,#ffd700', '#5c3d0c,#d4af37'] }
  },
  fx: {
    hearts:   { word: 'หัวใจ', name: '💗 หัวใจ',   ambient: ['💗', '✨', '🌸'], burst: ['💗', '💖', '💕', '🌸', '✨', '🎈', '🎉'] },
    flowers:  { word: 'ดอกไม้', name: '🌸 ดอกไม้',  ambient: ['🌸', '🌷', '🌼'], burst: ['🌸', '🌷', '🌼', '🌹', '💐', '✨'] },
    stars:    { word: 'ดาว', name: '✨ ดาว',     ambient: ['✨', '⭐', '🌟'], burst: ['✨', '⭐', '🌟', '💫'] },
    balloons: { word: 'ลูกโป่ง', name: '🎈 ลูกโป่ง', ambient: ['🎈', '🎈', '✨'], burst: ['🎈', '🎉', '🎊', '🎁'] },
    snow:     { word: 'หิมะ', name: '❄️ หิมะ',    ambient: ['❄️', '❄️', '✨'], burst: ['❄️', '⛄', '✨', '🎄'], fall: true },
    none:     { word: 'ประกาย', name: '🚫 ไม่มี',    ambient: [], burst: ['✨'] }
  },
  anims: { fade: 'ค่อยๆ ขึ้น', slide: 'เลื่อนเข้า', zoom: 'ซูม', flip: 'พลิก' },
  icons: ['💌', '🎁', '💐', '🌹', '🎂', '💖', '🧸', '🥂'],
  // ค่าเริ่มต้น = หน้าตาเดิมของการ์ด (การ์ดเก่าที่ไม่มีค่าเหล่านี้จะเหมือนเดิม)
  // คำลงท้ายของข้อความระบบ (ครับ / ค่ะ / ไม่ใส่)
  polites: { none: { name: 'ไม่ใส่', p: '', na: 'นะ' }, krub: { name: 'ครับ', p: 'ครับ', na: 'นะครับ' }, ka: { name: 'ค่ะ', p: 'ค่ะ', na: 'นะคะ' } },
  greets: ['ถึง', 'Hey,', 'สวัสดี', 'Dear', 'สุดที่รัก', ''],
  // การ์ดใหม่: เริ่มที่ greet 'ถึง' และไม่ใส่คำลงท้าย · การ์ดเก่าที่ไม่มีค่านี้ใช้ 'Hey,' + 'ครับ' เหมือนเดิม
  def: { theme: 'pink', fx: 'hearts', anim: 'fade', icon: '💌', title: 'HAPPY BIRTHDAY', intro: '', cake: 'on',
         greet: 'ถึง', polite: 'none', tag: '', endText: '', from: '' },
  legacy: { greet: 'Hey,', polite: 'krub' },
  pick: function (c) {
    const d = this.def, o = {};
    o.theme = this.themes[c.theme] ? c.theme : d.theme;
    o.fx = this.fx[c.fx] ? c.fx : d.fx;
    o.anim = this.anims[c.anim] ? c.anim : d.anim;
    o.icon = this.icons.indexOf(c.icon) >= 0 ? c.icon : d.icon;
    o.title = (c.title || '').trim() || d.title;
    o.intro = (c.intro || '').trim();
    o.cake = c.cake === 'off' ? 'off' : 'on';
    o.greet = c.greet === undefined ? this.legacy.greet : String(c.greet).trim().slice(0, 20);
    o.polite = c.polite === undefined ? this.legacy.polite : (this.polites[c.polite] ? c.polite : d.polite);
    o.tag = (c.tag || '').trim().slice(0, 30);
    o.endText = (c.endText || '').trim().slice(0, 80);
    o.from = (c.from || '').trim().slice(0, 30);
    return o;
  },
  // ข้อความระบบทุกจุดบนการ์ด ตามคำลงท้ายที่เลือก
  text: function (o) {
    const k = this.polites[o.polite] || this.polites.none, p = k.p, na = k.na;
    return {
      tag: o.tag || 'มีการ์ดมาให้คุณ',
      intro: o.intro || ('มีของขวัญเล็กๆ มาให้' + p + '\nแตะที่จอเพื่อเปิดดูได้เลย' + p),
      hint: 'แตะด้านขวาเพื่อไปต่อ' + p + ' →',
      cakeTag: 'ขอพรก่อน' + na, cake: 'แตะเค้กเพื่อเป่าเทียน' + p, cakeDone: 'เย้! ขอพรสำเร็จแล้ว' + p + ' 🎉',
      scTag: 'มีอะไรซ่อนอยู่' + p, sc: 'ลองใช้นิ้วขูดดู' + na + ' 👆', scPaint: 'ขูดตรงนี้' + p + ' ✨', scDone: 'เจอแล้ว' + p + '! แตะเพื่อไปต่อ 💗',
      end: o.endText || this.endMsg(o.title),
      from: o.from ? 'จาก ' + o.from : ''
    };
  },
  // ข้อความหน้าสุดท้ายตามหัวข้อ
  ends: {
    'HAPPY BIRTHDAY': 'ขอให้เป็นปีที่ดีที่สุดของคุณนะ 🎂',
    'HAPPY ANNIVERSARY': 'ขอบคุณที่อยู่ด้วยกันมาตลอดนะ 💍',
    'THANK YOU': 'ขอบคุณจากใจจริงนะ 🙏',
    'I LOVE YOU': 'รักนะ วันนี้และทุกวัน 💖',
    'CONGRATULATIONS': 'ยินดีด้วยนะ เก่งมากๆ เลย 🎓',
    'HAPPY NEW YEAR': 'ขอให้ปีใหม่มีแต่เรื่องดีๆ นะ 🎆'
  },
  endMsg: function (title) { return this.ends[(title || '').trim().toUpperCase()] || 'ขอให้มีความสุขมากๆ นะ ✨'; },
  grad: function (pair) { return 'linear-gradient(160deg,' + pair + ')'; }
};
