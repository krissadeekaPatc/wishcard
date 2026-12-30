import {initializeApp} from 'https://www.gstatic.com/firebasejs/11.10.0/firebase-app.js';
import {initializeAuth, browserLocalPersistence, onAuthStateChanged,
  signInWithEmailAndPassword, signOut} from 'https://www.gstatic.com/firebasejs/11.10.0/firebase-auth.js';

const projectId = 'wishcard-af648';
const root = 'https://firestore.googleapis.com/v1/projects/'+projectId+'/databases/(default)/documents';
const app = initializeApp({projectId, apiKey: 'AIzaSyDRLomQr5Fx3OyaZaUNBJ16rdjDh24gnQY'}, 'sendjoy-admin');
const auth = initializeAuth(app, {persistence: browserLocalPersistence});
const form = document.querySelector('.auth');
const submit = form.querySelector('button');
const error = document.getElementById('err');
const password = document.getElementById('pw');
const email = document.getElementById('em');
let active = null;
for (const key of ['wc_tok','kit_p']) sessionStorage.removeItem(key);

async function logout() {
  document.body.hidden = true;
  await signOut(auth);
  location.reload();
}
document.getElementById('adminLogout').onclick = logout;
window.needLogin = logout;

// Resolve a fresh ID token for every request. Never attach it to other hosts.
async function request(user, url, options = {}) {
  if (!user || user !== auth.currentUser || !(url.startsWith(root+'/') || url.startsWith(root+':'))) {
    throw new Error('Invalid admin session');
  }
  const token = await user.getIdToken();
  if (user !== auth.currentUser) throw new Error('Session changed');
  const response = await fetch(url, {...options, cache:'no-store', redirect:'error',
    headers:{'Content-Type':'application/json', Authorization:'Bearer '+token}});
  if (response.status === 401 || response.status === 403) {
    if (active) await logout();
    throw new Error('Access denied');
  }
  if (!response.ok) throw new Error('Firestore request failed');
  return response;
}
window.adminFetch = (url, options) => request(active, url, options);
window.kitBytes = async id => {
  if (!/^(key|(?:m|[a-f0-9]{16})_\d+)$/.test(id)) throw new Error('Invalid item');
  const doc = await (await request(active, root+'/adminKit/'+id)).json();
  return Uint8Array.from(atob(doc.fields.data.bytesValue), c=>c.charCodeAt(0));
};

submit.onclick = async () => {
  submit.disabled = true;
  error.textContent = '';
  try {
    await signInWithEmailAndPassword(auth, email.value.trim(), password.value);
  } catch {
    error.textContent = 'เข้าสู่ระบบไม่ได้ ตรวจสอบอีเมลและรหัสผ่าน';
    submit.disabled = false;
  } finally { password.value = ''; }
};
form.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); submit.click(); } };
onAuthStateChanged(auth, async user => {
  if (active && active !== user) {
    document.body.hidden = true;
    location.reload();
    return;
  }
  if (!user) { submit.disabled = false; return; }
  submit.disabled = true;
  try {
    const grant = await (await request(user, root+'/adminAccess/session')).json();
    if (user !== auth.currentUser || !grant.fields.enabled.booleanValue) throw new Error();
    active = user;
    await window.startAdmin();
  } catch {
    active = null;
    document.getElementById('main').classList.add('hide');
    form.classList.remove('hide');
    error.textContent = 'ไม่มีสิทธิ์ผู้ดูแล หรือโหลดข้อมูลไม่ได้ กรุณาลองอีกครั้ง';
    if (auth.currentUser === user) await signOut(auth);
    submit.disabled = false;
  }
});
window.addEventListener('pageshow', e => { if (e.persisted) location.reload(); });
