/* 通信。部屋(4けたの番号)に入ると、自分のメモ書き(キーと値)を置けて、同じ部屋の人のメモ書きが見える。それだけ。
   対戦の進め方(だれがホストで何を送るか)は app.js が決める。
   ・Firebase：live/cg_<部屋>/<自分のID>/<キー> に文字列で置く（ローグ・アセント オンラインと同じ安全ルールで動く形）
   ・ローカル：Firebaseが無い時や ?local=1 の時は、同じブラウザの別タブ同士でつながる（動作確認用） */
const CHUNK = 7000;   // 安全ルールが1つの値を8000文字未満に制限しているので、長いものは分ける
const enc = o => { const out = {}; for (const k in o) { const s = JSON.stringify(o[k] ?? null); if (s.length <= CHUNK) out[k] = s; else { const n = Math.ceil(s.length / CHUNK); out[k] = '#' + n; for (let i = 0; i < n; i++) out[k + '_' + i] = s.slice(i * CHUNK, (i + 1) * CHUNK); } } return out; };
const dec = v => { const o = {}; for (const k in v || {}) { if (/_\d+$/.test(k)) continue; let s = v[k]; if (typeof s !== 'string') continue; if (s[0] === '#') { const n = +s.slice(1); let t = ''; for (let i = 0; i < n; i++) { if (typeof v[k + '_' + i] !== 'string') { t = null; break; } t += v[k + '_' + i]; } if (t == null) continue; s = t; } try { o[k] = JSON.parse(s); } catch (e) {} } return o; };

/* タブごとのID。読みこみ直しても同じまま */
function tabId() { let t = ''; try { t = sessionStorage.getItem('cg_tab') || Math.random().toString(36).slice(2, 6); sessionStorage.setItem('cg_tab', t); } catch (e) { t = Math.random().toString(36).slice(2, 6); } return t; }
function localRoom(code) {
  const id = 'tab' + tabId(), ch = new BroadcastChannel('cg_' + code), peers = {}; let cur = {}, cb = () => {}, end = false;
  ch.onmessage = e => { const m = e.data; if (m.hello) ch.postMessage({ id, v: cur }); if (m.id) { if (m.gone) delete peers[m.id]; else peers[m.id] = dec(m.v); cb({ ...peers }, true); } };
  ch.postMessage({ hello: 1 }); addEventListener('pagehide', () => { if (!end) ch.postMessage({ id, gone: 1 }); });
  return { id, online: false, set(o) { if (end) return; Object.assign(cur, enc(o)); ch.postMessage({ id, v: cur }); }, on(f) { cb = f; f({ ...peers }, true); }, close() { if (end) return; end = true; ch.postMessage({ id, gone: 1 }); ch.close(); } };
}

export const isLocal = () => !window.FB_CONFIG || !window.firebase || new URLSearchParams(location.search).has('local');

export async function openRoom(code) {
  if (isLocal()) return localRoom(code);
  const app = firebase.apps.length ? firebase.app() : firebase.initializeApp(window.FB_CONFIG);
  const old = await new Promise(r => { const un = app.auth().onAuthStateChanged(u => { un(); r(u); }, () => r(null)); });
  const user = old || (await app.auth().signInAnonymously()).user;
  const tab = tabId();
  // 自分のID。タブごとに分ける（同じブラウザの2タブでも対戦できる。読みこみ直しても同じIDのまま）
  const db = app.database(), id = user.uid + '_cg' + tab, room = db.ref('live/cg_' + code), mine = room.child(id), conn = db.ref('.info/connected');
  let cur = {}, cb = () => {}, peers = {}, loaded = false, err = null;   // loaded＝最初の読みこみが終わったか
  // 対戦の部屋と部屋リストの、2つに同時につなぐ事がある。やめる時は、自分が付けた見はりだけを外す
  const onConn = s => { if (!s.val() || !Object.keys(cur).length) return; mine.onDisconnect().remove(); mine.update(cur); };
  conn.on('value', onConn);
  const onRoom = room.on('value', s => { const v = s.val() || {}; peers = {}; for (const k in v) if (k !== id) peers[k] = dec(v[k]); loaded = true; cb(peers, loaded); }, e => { err = e.code || e.message; console.warn('部屋を読めませんでした', err); cb(peers, true, err); });
  return { id, online: true, set(o) { if (!Object.keys(cur).length) mine.onDisconnect().remove(); const e = enc(o); Object.assign(cur, e); return mine.update(e).catch(er => console.warn('送信できませんでした', er.code || er.message)); },
    on(f) { cb = f; f(peers, loaded, err); }, close() { cb = () => {}; room.off('value', onRoom); conn.off('value', onConn); if (!Object.keys(cur).length) return; mine.onDisconnect().cancel(); return mine.remove().catch(() => {}); } };
}
