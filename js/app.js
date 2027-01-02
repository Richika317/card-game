/* 画面と、対戦の進め方（CPU戦／ホスト／ゲスト）。
   ルールの計算はホスト側の engine.js だけがやる。ゲストは「見てよい情報(view)」を受け取り、操作を送るだけ。 */
import { CARDS, SAMPLE_DECKS, TYPE_NAME, FRAMES } from './cards.js';
import { RULES } from './rules.js';
import { MARKS, CARD_MARKS, marksHtml, glyph } from './marks.js';
import { newGame, act, view, deckErrors, costNow } from './engine.js';
import { aiMove } from './ai.js';
import { openRoom, isLocal } from './net.js';
import { sfx, lag, bgm, unlock, soundOn, volume, setVolume } from './sound.js';
import * as FX from './fx.js';
import { draw } from './dom.js';

const $app = document.getElementById('app'), $stage = document.getElementById('stage');
/* いつも横画面にする。スマホを縦に持っている時は全体を90度回す（css の html.rot）。
   回したあとの幅と高さを --vw / --vh に入れて、CSSはそれを基準に大きさを決める。 */
const view0 = { rot: false, k: 1, W: innerWidth, H: innerHeight };   // k＝大きい画面での拡大率
function fit() {
  const rot = matchMedia('(pointer:coarse)').matches && innerHeight > innerWidth, w0 = rot ? innerHeight : innerWidth, h0 = rot ? innerWidth : innerHeight, k = Math.max(1, Math.min(w0 / 1180, h0 / 640)), W = w0 / k, H = h0 / k, r = document.documentElement;
  Object.assign(view0, { rot, k, W, H }); r.style.setProperty('--k', k);
  r.classList.toggle('rot', rot); r.classList.toggle('land', W >= H); r.classList.toggle('short', W >= H && H <= 480);
  r.style.setProperty('--vw', W / 100 + 'px'); r.style.setProperty('--vh', H / 100 + 'px');
}
fit(); FX.initFx($stage, $app, view0); addEventListener('resize', fit); addEventListener('orientationchange', () => setTimeout(fit, 200));
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const store = { get: (k, d) => { try { const v = JSON.parse(localStorage.getItem(k)); return v ?? d; } catch (e) { return d; } }, set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} } };

const st = {
  screen: 'home', name: store.get('cg_name', ''), decks: store.get('cg_decks', []), deckSel: store.get('cg_deckSel', 's0'),
  sess: null, V: null, sel: null, pick: null, sheet: null, busy: false, msg: '', edit: null, prof: store.get('cg_prof', {}), pfTab: 'icon', joinCode: '', key: '', rooms: null, cpu: store.get('cg_cpu', 'normal'), wt: store.get('cg_wt', []), wfast: store.get('cg_wfast', false), dsort: store.get('cg_dsort', 'hand'), csort: store.get('cg_csort', 'cost'), conf: store.get('cg_conf', 'auto'), gone: false,
};
/* 対戦の途中を、このタブに覚えておく。読みこみ直したり、スマホがページを捨てたりしても続きから遊べる */
const SAVE = 'cg_match';
function saveMatch() { const s = st.sess; try { if (!s) return sessionStorage.removeItem(SAVE); sessionStorage.setItem(SAVE, JSON.stringify({ t: Date.now(), role: s.role, code: s.code, S: s.S, g: s.g, ack: s.ack, lock: s.lock, open: s.open, rooms: s.rooms, seen: s.seen, sit: s.sit, vs: s.vs, mem: s.mem, seats: s.seats, gs: s.gs, level: s.level})); } catch (e) {} }
function loadMatch() { try { const m = JSON.parse(sessionStorage.getItem(SAVE)); return m && Date.now() - m.t < 3 * 3600e3 && !(m.S && m.S.v !== 2) && !(m.role === 'host' && !m.gs) ? m : null; } catch (e) { return null; } }
const allDecks = () => [...SAMPLE_DECKS.map((d, i) => ({ key: 's' + i, ...d, sample: true })), ...st.decks.map((d, i) => ({ key: 'u' + i, ...d }))];
const myDeck = () => (allDecks().find(d => d.key === st.deckSel) || allDecks()[0]);
/* ---- 設定。1つの場所（cg_set）にまとめて覚える。SET は、いつでも今の値 ---- */
const SET0 = { speed: 'normal', cine: true, use: true, vib: true, endAsk: true, autoEnd: true, disc: true, odds: true, hold: 330, awake: true }, SET = { ...SET0, ...store.get('cg_set', {}) };
const vib = ms => { if (SET.vib && navigator.vibrate) navigator.vibrate(ms); };
/* ---- プロフィール：アイコンはカードの絵、背景はフィールドカードの景色から選ぶ。届いた物は、知っている番号だけを使う ---- */
const BGS = Object.keys(CARDS).filter(i => CARDS[i].type === 'F' && CARDS[i].img), ICONS = Object.keys(CARDS).filter(i => CARDS[i].img && !['F', 'B'].includes(CARDS[i].type));
const cleanProf = p => ({ icon: p && ICONS.includes(p.icon) ? p.icon : 'c501', bg: p && BGS.includes(p.bg) ? p.bg : 'f02' }), myProf = () => cleanProf(st.prof);
const pic = id => `url('${CARDS[id] && CARDS[id].img ? new URL(CARDS[id].img, location.href).href : ''}')`;
const icon = (id, cls = '') => `<i class="ic${cls}" style="--ic:${pic(id)}"></i>`;
const plateHtml = (name, prof, sub = '') => { const p = cleanProf(prof); return `<div class="pf" style="--bg:${pic(p.bg)}">${icon(p.icon)}<div><b>${esc(name)}</b>${sub ? `<small>${esc(sub)}</small>` : ''}</div></div>`; };
/* いま自分ができる事。相手が考えている間に割りこんで使えるカード（free）も入る */
const myL = V => { const pr = V && V.prompt; return !pr ? [] : pr.p === V.me ? pr.legal || [] : V.free || []; };
const deckLabel = s => { s = String(s || '').slice(0, 20); return !s ? '' : /デッキ$/.test(s) ? s : s + 'デッキ'; };
const myName = () => st.name.trim().slice(0, 12) || 'プレイヤー';

/* ================= 対戦の進め方 ================= */
function clearStage() { st.coin = false; $stage.querySelectorAll('.toss,.cine,.use,.eff1,.versus,.fx,.flyc,.tgtm,.arrow,.dragcard').forEach(e => e.remove()); FX.clearFx(); st.casts = []; st.want = null; clearTimeout(st.auto); st.auto = 0; st.pick = st.sel = st.sheet = null; st.busy = false; st.V = null; }
function leave() { const back = st.sess && st.sess.rooms && !st.V; clearStage(); if (st.sess && st.sess.room) st.sess.room.close(); if (st.sess && st.sess.list) st.sess.list.close(); st.sess = null; st.gone = false; st.screen = back ? 'rooms' : 'home'; saveMatch(); render(); }

function startCpu(old) {
  const s = st.sess = { role: 'cpu', level: old ? old.level : st.cpu };
  let tm = 0; const begin = () => { const cd = SAMPLE_DECKS[Math.floor(Math.random() * SAMPLE_DECKS.length)]; s.S = newGame([myDeck().cards, cd.cards], [myName(), 'CPU'], Date.now() & 0xfffffff); const top = cd.cards.filter(i => ICONS.includes(i)).sort((a, b) => (CARDS[b].cost || 0) - (CARDS[a].cost || 0)); s.g = (s.g || 0) + 1; s.vs = [{ prof: myProf(), deck: myDeck().name }, { prof: { icon: top[Math.floor(Math.random() * 6)], bg: BGS[Math.floor(Math.random() * BGS.length)] }, deck: cd.name }]; pump(); };
  const pump = () => {
    setView({ ...view(s.S, 0), g: s.g, vs: s.vs }); saveMatch();
    clearTimeout(tm); if (st.sess === s && s.S.winner == null && s.S.prompt && s.S.prompt.p === 1) tm = setTimeout(() => {
      if (st.sess !== s) return; let A; try { A = aiMove(s.S, 1, s.level); } catch (e) { console.error(e); A = aiMove(s.S, 1, 'easy'); }
      act(s.S, 1, A); pump(); }, 480 + (st.hold || 0));
  };
  s.send = A => { const e = act(s.S, 0, A); if (e) toast(e); pump(); };
  s.rematch = begin; st.screen = 'game';
  if (old) { s.resumed = true; s.S = old.S; s.g = old.g || 1; s.vs = old.vs; pump(); } else begin();
}

/* CPU同士の対戦を見る。下が CPU1。見る人は操作しない（V.watch）。シートを開いている間と、一時停止の間は進めない */
const wset = k => { const o = ((st.wt || [])[k]) || {}; return { deck: o.deck || '', lv: ['easy', 'normal', 'hard'].includes(o.lv) ? o.lv : 'normal' }; };
function startWatch() {
  const s = st.sess = { role: 'watch', level: 'normal', pause: false, fast: !!st.wfast }, W = [wset(0), wset(1)], LV = { easy: 'よわい', normal: 'ふつう', hard: 'つよい' }; let tm = 0;
  const show = () => setView({ ...view(s.S, 0), g: s.g, vs: s.vs, watch: true, oh: view(s.S, 1).P[1].hand });
  const begin = () => {
    const A = allDecks().filter(d => !deckErrors(d.cards).length), D = W.map(w => A.find(d => d.key === w.deck) || A[Math.floor(Math.random() * A.length)]), bg = BGS.slice().sort(() => Math.random() - .5);
    s.S = newGame(D.map(d => d.cards), ['CPU1', 'CPU2'], Date.now() & 0xfffffff); s.g = (s.g || 0) + 1; let used = '';
    s.vs = D.map((d, k) => { const top = [...new Set(d.cards)].filter(i => ICONS.includes(i) && i !== used).sort((a, b) => (CARDS[b].cost || 0) - (CARDS[a].cost || 0)).slice(0, 6); used = top[Math.floor(Math.random() * top.length)]; return { prof: { icon: used, bg: bg[k] }, deck: d.name }; }); show(); next(600);
  };
  const next = ms => { clearTimeout(tm); tm = setTimeout(tick, Math.max(ms, vsEnd - performance.now())); };
  const tick = () => {
    if (st.sess !== s || s.S.winner != null) return; if (s.pause || st.sheet || st.sel != null || peekEl) return next(250);
    const S = s.S, n0 = S.log.length, e0 = S.evn; let k = 0;
    do { const p = S.prompt.p; let A; try { A = aiMove(S, p, W[p].lv); } catch (e) { console.error(e); A = aiMove(S, p, 'easy'); } act(S, p, A); } while (S.winner == null && S.log.length === n0 && S.evn === e0 && ++k < 40);   // 「何もしない」は、待たずに先へ進める
    show(); next(s.fast ? 200 + (st.hold || 0) * .7 : 850 + (st.hold || 0));
  };
  s.send = () => {}; s.rematch = begin; st.screen = 'game'; begin();
}

/* ================= 部屋リスト =================
   「list」という名前の部屋に、部屋を作った人が1行ずつ札を出す。見る人は読むだけ。作った人がいなくなると札も消える。
   鍵をかけた部屋は、札に部屋番号を書かない。番号を教えてもらった人だけが入れる。 */
async function postRoom(s) {
  try { const list = await openRoom('list'); if (st.sess !== s) return list.close(); s.list = list; s.posted = ''; post(s); } catch (e) { console.warn('部屋リストに出せませんでした', e.code || e.message); }
}
function post(s) {
  if (!s.list) return; const r = { name: myName(), icon: myProf().icon, lock: !!s.lock, code: s.lock ? '' : s.code, n: s.mem.length, play: playing(s) }, k = JSON.stringify(r); if (k !== s.posted) { s.posted = k; s.list.set({ r }); }
}
let board = null;   // 部屋リストを見ている間のつながり
async function watchRooms(on) {
  if (!on) { if (board) { if (board.room) board.room.close(); board = null; } return; }
  if (board) return; const b = board = { room: null }; st.rooms = null; st.roomErr = '';
  try {
    const room = await openRoom('list'); if (board !== b) return room.close(); b.room = room;
    const show = (peers, loaded, err) => { if (board !== b) return; st.roomErr = err || ''; if (!loaded) return; st.rooms = Object.entries(peers).filter(([, p]) => p.r && typeof p.r === 'object' && (p.r.lock || /^\d{4}$/.test(p.r.code))).map(([id, { r }]) => ({ id, name: String(r.name || 'ホスト').slice(0, 12), icon: cleanProf(r).icon, lock: !!r.lock, code: r.lock ? '' : r.code, n: Math.max(1, Math.min(ROOM_MAX, +r.n || 1)), play: !!r.play, busy: +r.n >= ROOM_MAX })).sort((x, y) => x.busy - y.busy || x.play - y.play || x.lock - y.lock || (x.id < y.id ? -1 : 1)); render(); };
    if (room.online) room.on(show); else setTimeout(() => { if (board === b) room.on(show); }, 150);
  } catch (e) { if (board !== b) return; st.roomErr = e.code || e.message; st.rooms = []; render(); }
}
/* 鍵のかかった部屋：入れた番号の部屋に、その人がいるかを先に確かめる。ちがう番号で、知らない人の部屋に入らないように */
async function openLocked(id, code) {
  if (!/^\d{4}$/.test(code)) return toast('部屋番号は4けたの数字です'); if (st.checking) return;
  st.checking = true; let room = null, hit = false;
  try { room = await openRoom(code); hit = await new Promise(r => { room.on((p, loaded) => { if (p[id] && p[id].role === 'host') r(true); else if (room.online && loaded) setTimeout(() => r(false), 600); }); setTimeout(() => r(false), room.online ? 5000 : 400); }); } catch (e) { toast('部屋に入れませんでした：' + (e.code || e.message)); }
  st.checking = false; if (room) room.close(); if (st.screen !== 'rooms') return;
  if (hit) { st.sheet = null; st.key = ''; startGuest(code); } else if (room) toast('番号がちがいます');
}

/* ---- 部屋：最大10人。2人が対戦席に座り、ほかの人は観戦席。対戦の処理は、部屋を作った人の画面で行う ---- */
const ROOM_MAX = 10, playing = s => !!(s.S && s.S.winner == null);
/* 対戦の様子を1つにまとめて送る。hands・pr・free は、席ごとの「本人だけの情報」 */
function pack(S) { const a = view(S, 0), b = view(S, 1); return { c: { ...a, P: [b.P[0], a.P[1]], prompt: null, free: null }, hands: [a.P[0].hand, b.P[1].hand], pr: [a.prompt, b.prompt], free: [a.free, b.free] }; }
function unpack(B, q) {
  const V = { ...B.c, g: B.g, vs: B.vs }; if (q >= 0) return { ...V, me: q, ack: B.ack[q], P: B.c.P.map((P, k) => (k === q ? { ...P, hand: B.hands[q] || [] } : P)), prompt: B.pr[q], free: B.free[q] };
  const h = B.open && B.hands[0], pr = B.pr[0]; return { ...V, me: 0, watch: true, hid: h ? 0 : B.c.P[0].hand, oh: B.open ? B.hands[1] : null, P: [{ ...B.c.P[0], hand: h || [] }, B.c.P[1]], prompt: pr && { p: pr.p, kind: pr.kind, aft: pr.aft }, free: [] };
}
/* 部屋から届いた様子を画面に出す：見ている対戦があれば対戦画面、なければ対戦ルーム */
function route(s) {
  const B = s.B;
  if (B && B.g !== s.seen) { st.gone = !!s.R.gone; st.screen = 'game'; setView(unpack(B, B.gs.indexOf(s.me))); }
  else if (!B && st.V && st.V.winner != null && st.screen === 'game') render();
  else { if (st.V) clearStage(); st.gone = false; if (st.screen === 'game') st.screen = 'lobby'; render(); }
}
async function startHost(old, lock) {
  if (st.making) return; st.making = true;
  st.msg = '部屋を作っています…'; render();
  try {
    let room, code;
    if (old) { code = old.code; room = await openRoom(code); }
    else for (let k = 0; k < 6; k++) {
      code = String(1000 + Math.floor(Math.random() * 9000)); room = await openRoom(code);
      const taken = await new Promise(r => { let done = false; room.on(p => { if (!done && Object.keys(p).length) { done = true; r(true); } }); setTimeout(() => { if (!done) { done = true; r(false); } }, room.online ? 1200 : 250); });
      if (!taken) break; room.close(); room = null;
    }
    if (!room) throw new Error('空いている部屋が見つかりませんでした');
    /* mem＝部屋にいる人（来た順、自分が先頭）／seats＝対戦席の2人／gs＝いまの対戦をしている2人／sit＝自分が席に座りたいか／open＝観戦者に手札を見せるか */
    const me = room.id, s = st.sess = { role: 'host', code, room, me, S: null, g: 0, ack: [0, 0], mem: [me], seats: [me, null], gs: [null, null], sit: true, ready: false, open: true, seen: 0, peers: {}, vs: null, lock: !!lock, rooms: st.screen === 'rooms' };
    if (old) { for (const k of ['S', 'g', 'ack', 'mem', 'seats', 'gs', 'sit', 'open', 'seen', 'vs', 'lock', 'rooms']) if (old[k] !== undefined) s[k] = old[k]; s.resumed = true; }
    const who = id => { const p = id === me ? { name: myName(), prof: myProf(), deck: myDeck().cards, deckName: myDeck().name, ready: s.ready, sit: s.sit } : s.peers[id]; return p && { id, name: String(p.name || 'ゲスト').slice(0, 12), prof: cleanProf(p.prof), deck: Array.isArray(p.deck) ? p.deck : [], deckName: String(p.deckName || '').slice(0, 20), ready: p.ready === true, sit: p.sit !== false }; };
    const publish = () => {
      const play = playing(s), B = s.S ? { ...pack(s.S), g: s.g, vs: s.vs, ack: s.ack, gs: s.gs, open: s.open } : null, crowd = s.mem.some(id => !s.gs.includes(id));
      s.R = { owner: me, lock: s.lock, open: s.open, play, seats: s.seats, gone: play && s.gs.some(id => id !== me && !s.peers[id]), mem: s.mem.map(id => { const w = who(id); return w ? { id, name: w.name, prof: w.prof, deckName: s.seats.includes(id) ? w.deckName : '', ready: w.ready, bad: s.seats.includes(id) && !!deckErrors(w.deck).length } : null; }).filter(Boolean) }; s.B = B;
      /* 送る手札は、いる人のぶんだけ：相手がだれかの分と、観戦者に見せる時の分 */
      room.set({ role: 'host', name: myName(), prof: myProf(), R: s.R, B: B && { ...B, hands: B.hands.map((h, k) => s.gs[k] !== me || (s.open && crowd) ? h : null) } }); saveMatch(); post(s); route(s);
    };
    const sync = () => {
      const on = id => id === me || !!s.peers[id], guests = Object.keys(s.peers).filter(k => s.peers[k].role === 'guest'), play = playing(s);
      if (play) s.gs.forEach((id, k) => { if (on(id)) return; const b = guests.find(x => !s.gs.includes(x) && who(x).name === s.S.P[k].name); if (b) { s.gs[k] = b; s.seats[k] = b; } });   // 別のタブで入り直した時は、同じ名前の人が続きをする
      s.mem = s.mem.filter(on); for (const id of guests) if (!s.mem.includes(id) && s.mem.length < ROOM_MAX) s.mem.push(id);
      if (play) s.seats = s.gs.slice();
      else { s.seats = s.seats.map(id => id && s.mem.includes(id) && who(id).sit ? id : null); for (const id of s.mem) { const k = s.seats.indexOf(null); if (k >= 0 && !s.seats.includes(id) && who(id).sit) s.seats[k] = id; } }
      if (play) s.gs.forEach((id, k) => { const a = id !== me && s.peers[id] && s.peers[id].act; if (a && a.g === s.g && a.n === s.ack[k] + 1) { try { act(s.S, k, a.A && typeof a.A === 'object' ? a.A : {}); } catch (e) { console.error(e); } s.ack[k] = a.n; } });
      /* 席の2人とも「準備OK」になったら、対戦を始める */
      const w = s.seats.map(id => id && who(id)); if (!playing(s) && w.every(x => x && x.ready && !deckErrors(x.deck).length)) { s.g++; s.ack = [0, 0]; s.ready = false; s.seen = 0; s.gs = s.seats.slice(); s.vs = w.map(x => ({ prof: x.prof, deck: x.deckName })); s.S = newGame(w.map(x => x.deck), w.map(x => x.name), Date.now() & 0xfffffff); for (const id of s.gs) if (id !== me) s.peers[id].ready = false; }
      publish();
    };
    s.send = A => { const k = s.gs.indexOf(me); if (k < 0) return; const e = act(s.S, k, A); if (e) toast(e); publish(); };
    s.setReady = on => { s.ready = on; sync(); }; s.setSit = on => { s.sit = on; s.ready = false; sync(); }; s.setOpen = on => { s.open = on; publish(); };
    s.toRoom = () => { s.seen = s.g; s.ready = false; sync(); }; s.abort = () => { s.S = null; s.ready = false; sync(); };
    st.msg = ''; st.screen = 'lobby';
    room.on(peers => { if (st.sess !== s) return; s.peers = peers; sync(); });
    postRoom(s);
  } catch (e) { st.msg = ''; st.sess = null; saveMatch(); st.screen = 'home'; toast('部屋を作れませんでした：' + (e.code || e.message)); render(); }
  st.making = false;
}

async function startGuest(code, rooms = st.screen === 'rooms', old = null) {
  if (!/^\d{4}$/.test(code)) return toast('部屋番号は4けたの数字です');
  st.msg = '部屋に入っています…'; render();
  try {
    const room = await openRoom(code), me = room.id, s = st.sess = { role: 'guest', code, room, me, rooms, R: null, B: null, sent: 0, seen: old && old.seen || 0, sit: old ? old.sit !== false : true, ready: false, resumed: !!old, first: !old };   // seen＝見終わって（見るのをやめて）、対戦ルームに戻った対戦の番号
    const tell = () => { room.set({ role: 'guest', name: myName(), deck: myDeck().cards, deckName: myDeck().name, prof: myProf(), ready: s.ready, sit: s.sit }); saveMatch(); }; tell();
    s.send = A => { const V = st.V; s.sent = V.ack + 1; st.busy = true; room.set({ act: { g: V.g, n: s.sent, A } }); render(); };
    s.setReady = on => { s.ready = on; tell(); render(); }; s.setSit = on => { s.sit = on; s.ready = false; tell(); render(); };
    s.toRoom = () => { s.seen = s.B ? s.B.g : s.seen; s.ready = false; tell(); route(s); };
    st.msg = ''; st.screen = 'lobby';
    room.on((peers, loaded) => {
      if (loaded) s.loaded = true;
      if (st.sess !== s) return; const h = Object.values(peers).find(p => p.role === 'host');
      if (!h) { s.lost = true; if (st.V) { st.gone = true; render(); } else { s.R = null; render(); } return; }   // 部屋を作った人が切れた：画面はそのままで、戻るのを待つ
      s.lost = false; if (!h.R) return render(); s.R = h.R; s.B = h.B || null; const B = s.B, seat = s.R.seats.indexOf(me);
      if (s.sit && seat < 0 && s.R.mem.some(m => m.id === me) && s.R.seats.every(Boolean)) { s.sit = false; tell(); }   // 席がうまっていたら観戦席へ
      if (s.first && s.R.mem.some(m => m.id === me)) { s.first = false; if (B && !B.gs.includes(me)) s.seen = B.g; }   // 対戦の途中に来た人は、まず部屋の様子を見る
      if (B && B.g !== s.seen && s.ready) { s.ready = false; tell(); }
      const q = B ? B.gs.indexOf(me) : -1; if (q >= 0) { if (!st.V || B.g !== st.V.g || B.ack[q] >= s.sent) st.busy = false; if (B.g !== (st.V && st.V.g)) s.sent = 0; }
      route(s);
    });
  } catch (e) { st.msg = ''; st.sess = null; saveMatch(); st.screen = 'home'; toast('部屋に入れませんでした：' + (e.code || e.message)); render(); }
}

/* ================= 対戦画面の状態 ================= */
let lastKey = '';
/* 対応するか聞く場面を減らす。on＝いつも聞く／auto＝意味のありそうな時だけ聞く／off＝聞かない（ブロックは聞く） */
function autoPass(V) {
  const pr = V.prompt; if (!pr || pr.p !== V.me || st.conf === 'on' || V.winner != null) return null;
  const L = pr.legal || [], ix = index(V), ai = x => CARDS[ix[x.iid].id].ai, use = L.filter(x => x.a === 'play' || x.a === 'eff'), top = V.stack[V.stack.length - 1];
  if (pr.kind === 'block') { if (L.some(x => x.a === 'block' && x.iid != null)) return null; if (st.conf === 'auto' && use.some(x => ['shield', 'removal', 'dodge', 'actRemoval'].includes(ai(x)) && (!x.tgts || x.tgts.includes(V.battle.a)))) return null; return { a: 'block', iid: null }; }
  if (pr.kind === 'enddisc') return !SET.disc || st.conf === 'off' || st.autoEnd === V.turnNo || V.turn !== V.me ? { a: 'disc', iids: [] } : null;   // 捨てるかは、自分のターンの終わりにだけ聞く
  if (pr.kind !== 'chain' && pr.kind !== 'prio') return null;
  if (st.conf === 'auto') {
    if (use.some(x => ai(x) === 'counter')) return null;
    /* 相手のターン：コストはターンの終わりに回復するので、そのぶんを使うか聞く。相手が召喚した時は、そのカードに使えるカードがある時だけ。ターンの終わりには、使えるカードがあれば1度聞く */
    if (pr.kind === 'prio' && V.turn !== V.me && !V.battle) {
      const foe = V.P[1 - V.me].field.map(c => c.i);
      if (V.phase === 'end') return use.some(x => !['buff', 'shield', 'stall', 'buffnow', 'dodge'].includes(ai(x)) && (!x.tgts || ['dev', 'heal'].includes(ai(x)) || x.tgts.some(t => foe.includes(t)))) ? null : { a: 'pass' };
      if (use.some(x => ['stall', 'removal', 'actRemoval'].includes(ai(x)) && (pr.aft != null ? !x.tgts || x.tgts.includes(pr.aft) : ai(x) === 'stall' && foe.length))) return null;
    }
    if (pr.kind === 'prio' && V.battle && V.battle.p === V.me && (V.battle.b != null || V.battle.t !== 'P') && use.some(x => ai(x) === 'buff' && x.tgts.includes(V.battle.a))) return null;
    if (pr.kind === 'chain' && top && top.p !== V.me && top.tgt != null && ix[top.tgt] && ix[top.tgt].o === V.me && use.some(x => x.iid === top.tgt || (x.tgts && x.tgts.includes(top.tgt)))) return null;
  }
  return { a: 'pass' };
}
/* 場を離れるカードの演出：描き直す前の位置に写しを置いて、行き先に合わせて消す */
function leaving(pv, V, when) {
  if (FX.off()) return [];
  const now = new Set(V.P.flatMap(P => P.field.map(c => c.i))), at = z => new Set(V.P.flatMap(P => P[z].map(c => c.i))), end = at('end'), seal = at('seal');
  return pv.P.flatMap(P => P.field).filter(c => !now.has(c.i)).map(c => {
    const el = document.querySelector(`.zone .cd[data-c="${c.i}"]`); if (!el) return null;
    const g = el.cloneNode(true), b = cbox(el), d = when(c.i), die = CARDS[c.id].type === 'T' || end.has(c.i);
    g.className = `cd t${CARDS[c.id].type} fx ${die ? 'fxh' : seal.has(c.i) ? 'fxs' : 'fxb'}`; g.removeAttribute('data-c'); g.tabIndex = -1;
    Object.assign(g.style, { left: b.l + 'px', top: b.t + 'px', width: b.r - b.l + 'px', height: b.b - b.t + 'px', animationDelay: d + (seal.has(c.i) ? 420 : 0) + 'ms' }); g.style.setProperty('--dy', (c.o === V.me ? 1 : -1) * view0.H * .5 + 'px');
    g.life = d + (die ? 40 : 1150); if (die) FX.shatter(b, c.id, FX.strength(c.id, c.tr), { delay: d, turn: DEG[turnOf(c)] }); return g;
  }).filter(Boolean);
}
/* 強いカードの登場シーン。tier 4＝帯、5＝画面いっぱい。押すと飛ばせる */
const CINE = { 4: 1150, 5: 1900 };
/* 演出の速さと、大きな表示のあり・なしを、時間の表に反映する */
let SPD = 1;
function applySet() { SPD = SET.speed === 'fast' ? .6 : 1; CINE[4] = 1150 * SPD; CINE[5] = 1900 * SPD; USE.play = SET.use ? 1500 * SPD : 0; USE.summon = SET.use ? 1050 * SPD : 0; FLY = 330 * SPD; RAM = 1000 * SPD; }
function cine(c, tier) {
  const d = CARDS[c.id], old = $stage.querySelector('.cine'); if (old) old.remove();
  const el = document.createElement('div'), [col] = FX.COL[d.type] || FX.COL.M; el.className = `cine c${tier} t${d.type}`; el.style.cssText = `--art:url('${d.img ? new URL(d.img, location.href).href : ''}');--col:${col};--cd:${CINE[tier]}ms`;
  el.innerHTML = `<div class="cbn"><div class="cbg"></div><div class="cart"></div><div class="cnm"><small>${TYPE_EN[d.type]}</small><b>${esc(d.name)}</b><span>ATK ${c.pw}</span></div></div>`; $stage.appendChild(el);
  const t0 = performance.now(), end = () => { el.remove(); }, tm = setTimeout(end, CINE[tier]);
  el.addEventListener('click', ev => { ev.stopPropagation(); clearTimeout(tm); const left = CINE[tier] - (performance.now() - t0); end(); FX.hurry(left); for (const k in entering) entering[k].at -= left;
    for (const g of $stage.querySelectorAll('.fx')) { for (const a of g.getAnimations()) a.currentTime = (+a.currentTime || 0) + left; if (g.end) setTimeout(() => g.remove(), Math.max(0, g.end - performance.now() - left)); }   // 消える途中のカードも同じだけ早める
    if (st.auto) { clearTimeout(st.auto); st.auto = setTimeout(st.autoGo, Math.max(30, st.autoAt - performance.now() - left)); }
    lastHtml = ''; render(); });
  const W = view0.W, H = view0.H;
  if (tier >= 5) { FX.rays(W * .5, H * -.1, W * 1.1, col, { n: 30, life: CINE[5], a: .3 }); for (let k = 0; k < 7; k++) { const x = (k % 2 ? .7 : .05) * W + Math.random() * W * .25; FX.bolt(x, -20, x + (Math.random() - .5) * 200, H * (.5 + Math.random() * .6), col, { delay: 120 + k * 190, width: 6 }); } FX.motes(W / 2, H, 60, col, { w: W, h: H * .4, rise: H * .9, life: CINE[5], size: 6 }); FX.flash('#ffffff', .8, 260); FX.flash(col, .5, 300, CINE[5] - 160); FX.shake(3, 60); }
  else { FX.sparks(0, H * .5, 40, col, { ang: 0, spread: .5, speed: 1500, grav: 0, life: 900, h: H * .4 }); FX.motes(W / 2, H * .75, 26, col, { w: W, h: 60, rise: H * .4, life: CINE[4] }); FX.flash(col, .3, 260); }
}
/* コイントス。表なら部屋を作った人、裏なら相手。落ちてから結果を出し、終わったら先攻・後攻を選ぶ画面へ */
const COINFALL = 1180, COIN = 4000;
function coin(V, w) {
  const el = document.createElement('div'), nm = q => `<span class="cw${q === w ? ' won' : ''}"><i>${q ? '裏' : '表'}</i><b>${esc(V.P[q].name)}</b></span>`, ss = st.sess;
  el.className = 'toss'; el.style.cssText = `--turn:${w ? 1980 : 1800}deg`; el.setAttribute('role', 'status'); el.setAttribute('aria-label', 'コイントス');
  el.innerHTML = `<div class="cr">${nm(0)}<div class="cs"><div class="coin"><div class="fc">表</div>${Array.from({ length: 9 }, (_, k) => `<div class="ed" style="--z:${k}"></div>`).join('')}<div class="fc bk">裏</div></div><div class="sh"></div></div>${nm(1)}</div><p>${V.watch ? esc(V.P[w].name) + 'が先攻・後攻を選びます' : w === V.me ? 'あなたが先攻・後攻を選べます' : '相手が先攻・後攻を選びます'}</p>`;
  $stage.querySelectorAll('.toss').forEach(e => e.remove()); $stage.appendChild(el); st.coin = true;
  /* コインの動きは音に合わせる：はじく → FALL で台に落ちて跳ねる → かたかた回って、音が止まる時に止まる */
  const c = el.querySelector('.coin'), L = lag() * 1000, turn = w ? 1980 : 1800;
  if (!FX.off()) {
    const T = COINFALL + 1180, F = [], k = t => t / T; F.push({ offset: 0, transform: 'translateY(0) rotateX(0deg)', easing: 'cubic-bezier(.2,.7,.5,1)' }, { offset: k(COINFALL * .5), transform: `translateY(-36%) scale(1.14) rotateX(${turn / 2}deg)`, easing: 'cubic-bezier(.5,0,.8,.3)' }, { offset: k(COINFALL), transform: `translateY(0) rotateX(${turn}deg)`, easing: 'cubic-bezier(.2,.8,.5,1)' }, { offset: k(COINFALL + 70), transform: `translateY(-7%) rotateX(${turn + 20}deg) rotateY(8deg)`, easing: 'cubic-bezier(.5,0,.8,.3)' });
    for (let n = 0; n <= 56; n++) { const u = n / 56, A = 24 * (1 - u) ** 1.15, ph = Math.PI * 2 * (2.2 * u + 5.2 * u * u); F.push({ offset: Math.min(1, k(COINFALL + 140 + 1040 * u)), transform: `translateY(0) rotateX(${(turn + A * Math.cos(ph)).toFixed(2)}deg) rotateY(${(A * Math.sin(ph)).toFixed(2)}deg)` }); }
    const an = c.animate(F, { duration: T, delay: L, fill: 'both' }); el.querySelector('.sh').animate([{ opacity: 1, transform: 'none' }, { opacity: .3, transform: 'scale(.55)', offset: k(COINFALL * .5) }, { opacity: 1, transform: 'none', offset: k(COINFALL) }, { opacity: 1, transform: 'none' }], { duration: T, delay: L });
    an.ready.then(() => { sfx('coin'); sfx('coinfall', COINFALL - 85); sfx('pick', T + 60); });
  } else { sfx('coin'); sfx('pick', 300); }
  setTimeout(() => { el.remove(); if (st.sess !== ss) return; st.coin = false; render(); }, COIN);
}
/* 対戦前：2人のプロフィールとデッキの名前を見せる。押すと飛ばせる */
const VS = 3400; let vsEnd = 0;
function versus(V) {
  if (FX.off() || !V.vs) return; const ss = st.sess, el = document.createElement('div'), sd = (q, w) => { const x = V.vs[q] || {}, p = cleanProf(x.prof); return `<div class="vsd ${w}" style="--bg:${pic(p.bg)}"><div class="vsp">${icon(p.icon)}<b>${esc(V.P[q].name)}</b>${x.deck ? `<span>${esc(deckLabel(x.deck))}</span>` : ''}</div></div>`; };
  $stage.querySelectorAll('.versus').forEach(e => e.remove()); el.className = 'versus'; el.style.cssText = `--ud:${VS}ms`; el.setAttribute('role', 'status'); el.innerHTML = sd(V.me, 'me') + sd(1 - V.me, 'opp') + '<div class="vsv">VS</div>'; $stage.appendChild(el);
  vsEnd = performance.now() + VS; sfx('rise'); sfx('heavy', 700); const go = () => { el.remove(); vsEnd = 0; }, tm = setTimeout(go, VS); el.addEventListener('click', ev => { ev.stopPropagation(); if (st.sess === ss) { clearTimeout(tm); go(); } });
}
const entering = {}, leveled = {};   // 登場・レベルアップの途中のカード（描き直しても続きから動く）
const later = (m, i, len) => { const e = m[i]; if (!e) return null; const t = performance.now() - e.at; if (t > len) { delete m[i]; return null; } return Math.round(-t) + 'ms'; };
/* 使ったカードを大きく見せる。自分も相手も同じ。how は 'play'（ブレイク・フィールド）か 'summon'（相手の召喚）。続けて使われたら順番に出す */
const USE = { play: 1500, summon: 1050, eff: 1100 }; let FLY = 330; let useEnd = 0;
function showUse(how, id, p, wait, extra = '') {
  const d = CARDS[id], V = st.V, ss = st.sess, [col] = FX.COL[d.type] || FX.COL.M; if (!d || FX.off() || !USE[how]) return;
  setTimeout(() => {
    if (st.sess !== ss || st.screen !== 'game') return; const el = document.createElement('div'), me = p === V.me, who = esc(V.P[p].name);
    if (how === 'eff') { el.className = 'eff1 ' + (me ? 'me' : 'opp'); el.innerHTML = `<i></i><div><small>${who}</small><b>${esc(d.name)}の効果</b></div>`; $stage.querySelectorAll('.eff1').forEach(e => e.remove()); }
    else { el.className = `use ${how} ${me ? 'me' : 'opp'}`; el.innerHTML = `${bigCard(id)}<div class="ut"><small>${who}が${how === 'summon' ? '召喚' : d.type === 'F' ? 'フィールドカードを発動' : 'ブレイクカードを発動'}</small><b${d.name.length > 6 ? ' class="ln9"' : ''}>${esc(d.name)}</b>${extra ? (extra[0] === '<' ? extra : `<span>${extra}</span>`) : ''}</div>`; $stage.querySelectorAll('.use').forEach(e => e.remove()); }
    el.style.cssText = `--col:${col};--ud:${USE[how]}ms;--art:url('${d.img ? new URL(d.img, location.href).href : ''}')`; $stage.appendChild(el); if (how !== 'eff') fitText(el); setTimeout(() => el.remove(), USE[how]);
  }, wait);
}
/* 何をどこに使ったか：見せていたカードが、使った相手（b）へ飛んでいき、四すみの印で囲む。end＝飛び終わる時刻 */
function flyTo(id, b, end) {
  const d = CARDS[id], ss = st.sess, [col] = FX.COL[d.type] || FX.COL.M; if (!b || FX.off()) return;
  setTimeout(() => {
    const big = $stage.querySelector('.use .big'); if (st.sess !== ss || st.screen !== 'game' || !big) return; const a = box(big), h = (a.b - a.t) * .62, w = h * .72, el = document.createElement('div'), to = Math.min(b.r - b.l, b.b - b.t) * .8;
    el.className = 'flyc'; el.style.cssText = `left:${a.x - w / 2}px;top:${a.y - h / 2}px;width:${w}px;height:${h}px;--col:${col};--art:${pic(id)}`; $stage.appendChild(el);
    sfx('dash', 60); const an = el.animate([{ transform: 'none', opacity: 1 }, { transform: `translate(${(b.x - a.x) * .1}px,${(b.y - a.y) * .1 - 14}px) scale(1.06)`, opacity: 1, offset: .25, easing: 'cubic-bezier(.6,0,.9,.5)' }, { transform: `translate(${b.x - a.x}px,${b.y - a.y}px) scale(${Math.max(.18, to / h)}) rotate(${b.x > a.x ? 10 : -10}deg)`, opacity: .9 }], { duration: FLY, fill: 'forwards' });
    an.onfinish = () => el.remove(); setTimeout(() => el.remove(), FLY + 400); FX.trail(a, b, 34, col, { delay: FLY * .55, run: FLY * .45 });
  }, Math.max(0, end - FLY)); FX.lock(b, col, { delay: Math.max(0, end - FLY), life: 1100 });
}
const toHtml = (e, pv, V) => { const c = e.tgt != null && e.tgt !== 'P' && [...pv.P, ...V.P].flatMap(P => P.field).find(x => x.i === e.tgt); if (!c) return ''; const own = [pv, V].some(W => W.P[V.me].field.some(x => x.i === c.i)); return `<p><i style="--ta:${pic(c.id)}"></i><span class="tn"><em>${V.watch ? esc(V.P[own ? 0 : 1].name) + 'の' : own ? '自分の' : '相手の'}</em>${esc(CARDS[c.id].name)} に</span></p>`; };
const FX_PW = i => { const c = st.V && st.V.P.flatMap(P => P.field).find(x => x.i === i); return c && c.pw; };
/* 突撃：カードの写しが b へぶつかって戻る（攻撃も、場のモンスターの効果も同じ動き）。残像を2枚つける */
function charger(el, b, dur) {
  const a = cbox(el), g = el.cloneNode(true); g.className = el.className.replace(/\b(can|tg|sel|atk|enter|inb|done|pulse|rdy|turned|lvup)\b/g, '') + ' fx strike'; g.removeAttribute('data-c'); g.tabIndex = -1;
  Object.assign(g.style, { left: a.l + 'px', top: a.t + 'px', width: a.r - a.l + 'px', height: a.b - a.t + 'px', animationDuration: dur + 'ms' }); g.style.setProperty('--dx', b.x - a.x + 'px'); g.style.setProperty('--dy', (b.y - a.y) * .86 + 'px'); return g;
}
const shades = (g, life) => { for (const k of [1, 2]) { const s = g.cloneNode(true); s.classList.add('shade'); s.style.animationDelay = k * 38 + 'ms'; s.style.opacity = k === 1 ? .45 : .25; $stage.insertBefore(s, g); setTimeout(() => s.remove(), life); } };
const hideFor = (i, ms) => { const e = document.querySelector(`.zone .cd[data-c="${i}"]`); if (e) e.animate([{ opacity: 0 }, { opacity: 0 }], ms); };
/* 場のモンスターの効果：使ったモンスターが相手へ突撃する。hitAt＝ぶつかる時刻 */
let RAM = 1000;
function ram(i, b, hitAt) {
  const ss = st.sess; setTimeout(() => {
    const el = document.querySelector(`.zone .cd[data-c="${i}"]`); if (!el || st.sess !== ss || st.screen !== 'game') return;
    const g = charger(el, b, RAM); $stage.appendChild(g); shades(g, RAM); hideFor(i, RAM); setTimeout(() => g.remove(), RAM); sfx('dash', RAM / 2 - 150);
  }, Math.max(0, hitAt - RAM / 2)); FX.impact(b, 2, hitAt, 0);
}
/* 攻撃：描き直す前の位置で作る */
function strike(e, V) {
  if (FX.off()) return null;
  const el = document.querySelector(`.zone .cd[data-c="${e.a}"]`), to = document.querySelector(e.t === 'P' ? (e.p === V.me ? '.hpt.opp' : '.hpt.me') : `.zone .cd[data-c="${e.t}"]`); if (!el || !to) return null;
  const b = box(e.t === 'P' ? to : to.parentNode), tier = FX.atkTier(+(FX_PW(e.a) || 0)), dur = [0, 950, 1000, 1080, 1200, 1320][tier] * SPD, g = charger(el, b, dur); g.tier = tier; g.at = Math.round(dur * .5); g.life = dur + 60; g.to = b; if (g.tier >= 3) g.classList.add('hv'); return g;
}
function setView(V) {
  if (V.watch) V = { ...V, free: [], prompt: V.prompt && { p: -1, kind: V.prompt.kind, aft: V.prompt.aft } };   // 見ているだけの人に、自分の番は無い
  const key = JSON.stringify([V.g, V.turnNo, V.phase, V.prompt && [V.prompt.p, V.prompt.kind], V.stack.length, V.log.length, V.winner, V.ev.length ? V.ev[V.ev.length - 1].n : 0]);
  if (st.auto) { clearTimeout(st.auto); st.auto = 0; st.busy = false; }   // 自動で送る前に新しい場面が届いたら、そちらで決め直す（送信中のまま止まらないように）
  if (drag) endDrag();
  const pv = st.V, out = []; st.hold = 0;
  const news = pv && pv.g === V.g && pv.ev ? V.ev.filter(e => e.n > (pv.ev.length ? pv.ev[pv.ev.length - 1].n : 0)) : [], hit = news.find(e => e.k === 'hit'), sg = hit && st.screen === 'game' ? strike(hit, V) : null;
  const live = pv && pv.g === V.g && st.screen === 'game', P0 = live ? places(pv) : null;
  /* 使われたカード・効果。まだ処理待ち（stack）なら魔法陣だけ、処理が終わった時に効果の演出を出す */
  const casts = live ? (st.casts || []).filter(e => e.g === V.g) : [], fired = [];
  if (live) for (const e of news) if (e.k === 'play' || e.k === 'eff') casts.push({ ...e, g: V.g, fresh: true });
  if ((!pv || pv.g !== V.g || pv.turnNo) && !V.turnNo && V.winner == null) { if (!V.log.length && !(st.sess && st.sess.resumed)) versus(V); else if (st.sess) st.sess.resumed = false; sfx('shuffle', FX.off() ? 120 : VS - 300); }   // 対戦の始まり
  const toss = live && news.find(e => e.k === 'coin'); if (toss) { coin(V, toss.w); st.hold = COIN; }
  const use0 = Math.max(0, useEnd - performance.now()), effs = [], flies = []; let used = 0;   // use0＝前に出した「使ったカード」が終わるまでの残り
  st.casts = casts.filter(e => { const wait = V.stack.some(it => it.c.i === e.i); if (!wait) fired.push(e); const f = e.fresh; if (f && e.k === 'play' && !FX.off()) { const at = use0 + used++ * USE.play; showUse('play', e.id, e.p, at, toHtml(e, pv, V)); flies.push([e, at + USE.play]); if (V.stack.length <= pv.stack.length) sfx('play', at); } else if (f && e.k === 'eff') effs.push(e); e.fresh = wait ? false : f; return wait; });
  /* 召喚と、そのカードの召喚成功時の効果が一度に届いた時は、登場 → 効果 の順に見せる（lead＝登場にかかる時間） */
  const had = live ? new Set(pv.P.flatMap(P => P.field.map(c => c.i))) : null, born = live ? V.P.flatMap(P => P.field).filter(c => !had.has(c.i)) : [], own = born.filter(c => fired.some(e => e.i === c.i)), big = c => SET.cine && FX.strength(c.id, c.tr) >= 4,
    mine = c => !V.watch && V.P[V.me].field.some(x => x.i === c.i), intro = c => FX.off() ? 0 : big(c) ? CINE[FX.strength(c.id, c.tr)] : !mine(c) && CARDS[c.id].type !== 'T' ? USE.summon : 0;   // 場に出る前に見せる時間。強いカードは切りこみ、相手のふつうの召喚はカードを見せる
  const lead = own.length && !FX.off() ? own.reduce((n, c) => n + intro(c), 0) + [380, 420, 520, 680, 850, 1050][Math.max(...own.map(c => FX.strength(c.id, c.tr)))] : 0;
  const activated = effs.filter(e => !born.some(c => c.i === e.i)), marks = e => (CARD_MARKS[e.id] || []).filter(([k]) => CARDS[e.id].type === 'B' || CARDS[e.id].type === 'F' || !['force', 'immune', 'dbl', 'twice', 'noAtk', 'revive'].includes(k));
  const aimed = effs.some(e => e.tgt != null || marks(e).some(m => m[0] === 'dmg' || m[0] === 'disc' || m[0] === 'kill')), base = lead ? lead + (aimed ? RAM / 2 : 0) : used ? use0 + used * USE.play : FX.off() ? 0 : activated.length ? RAM / 2 + 40 : 0;
  const allKill = fired.some(e => marks(e).some(m => m[0] === 'kill' && m[1] === '全')), kill = fired.some(e => marks(e).some(m => m[0] === 'kill'));
  if (live) out.push(...leaving(pv, V, i => sg ? sg.at : lead && !allKill && !fired.some(e => e.tgt === i) ? 0 : allKill ? base + 330 : kill ? base + 240 : base));
  if (sg) out.push(sg);
  if (used) { useEnd = performance.now() + use0 + used * USE.play; st.hold = use0 + used * USE.play; }
  for (const e of effs) { showUse('eff', e.id, e.p, lead && !activated.includes(e) ? lead : 0); st.hold = Math.max(st.hold, 700); }
  if (live && V.battle && !pv.battle && !FX.off()) st.hold = Math.max(st.hold, 850);   // 攻撃の宣言を見せてから進む
  if (sg) st.hold = Math.max(st.hold, sg.life);
  if (fired.length) st.hold = Math.max(st.hold, base + (allKill ? 1300 : 500));
  const fld = W => new Set(W.P.flatMap(P => P.field.map(c => c.i)));
  if (pv && pv.g === V.g && (V.turnNo || news.length)) { const old = fld(pv), oldLv = {}; for (const P of pv.P) for (const c of P.field) oldLv[c.i] = c.lv || 1; st.fx = { lvup: new Set(V.P.flatMap(P => P.field).filter(c => oldLv[c.i] && (c.lv || 1) > oldLv[c.i]).map(c => c.i)), enter: new Set([...fld(V)].filter(i => !old.has(i))), dhp: V.P.map((P, q) => P.hp - pv.P[q].hp),
    drawn: new Set(V.P[V.me].hand.map(c => c.i).filter(i => !pv.P[V.me].hand.some(c => c.i === i))),
    banner: pv.turnNo !== V.turnNo ? (V.watch ? esc(V.P[V.turn].name) + 'のターン' : V.turn === V.me ? 'あなたのターン' : '相手のターン') : pv.phase !== V.phase && V.phase === 'attack' ? 'アタックフェイズ' : '' }; } else st.fx = null;
  if (pv && pv.g === V.g) {
    const me = V.me, old = fld(pv), now = fld(V), cnt = (W, z) => W.P.reduce((n, P) => n + P[z].length, 0), hand = W => Array.isArray(W.P[me].hand) ? W.P[me].hand.length : 0;
    const left = [...old].filter(i => !now.has(i)).length;
    if (V.winner != null && pv.winner == null) sfx(V.winner === me || V.watch ? 'win' : 'lose', sg ? sg.at + 700 : 250);
    else {
      if (V.fz && (!pv.fz || pv.fz.i !== V.fz.i)) sfx('seal');
      if (V.stack.length > pv.stack.length) sfx(V.stack[V.stack.length - 1].k === 'summon' ? 'place' : 'play');
      if (V.battle && !pv.battle) sfx('attack');
      if (!sg && pv.battle && !V.battle && !V.P.some((P, q) => P.hp < pv.P[q].hp)) sfx('hit');
      if (V.P.some((P, q) => P.hp < pv.P[q].hp) && !(sg && sg.tier >= 4)) sfx('damage', sg ? sg.at : lead + 60);
      if (left && cnt(V, 'seal') > cnt(pv, 'seal')) sfx('seal', sg ? sg.at + 80 : lead + 80); else if (left && cnt(V, 'end') > cnt(pv, 'end')) sfx('destroy', sg ? sg.at + 70 : lead + 120); else if (left) sfx('bounce', lead + 60);
      if (pv.turnNo !== V.turnNo) sfx('turn'); else if (pv.phase !== V.phase) sfx('phase');
      if (st.fx) [...st.fx.drawn].forEach((_, k) => sfx('draw', lead + 120 + k * DEAL)); { const n = V.P[1 - me].hand - pv.P[1 - me].hand; for (let k = 0; k < Math.min(5, n); k++) sfx('draw', lead + 120 + k * DEAL, .45); }   // 引いた枚数だけ、動きに合わせて鳴らす
    }
  }
  if (st.fx) { st.fx.act = new Set(news.filter(e => e.k === 'eff').map(e => e.i)); st.fx.hide = sg && hit.a; st.fx.dd = sg ? sg.at : lead; st.fx.dw = lead ? lead + 120 : 0; }
  /* 登場とレベルアップの時刻を決める（描く前に決めて、カードの動きと合わせる） */
  const T0 = performance.now(), come = [], s0 = st.sess;
  if (live && st.fx) {
    let wait = sg ? sg.life : lead ? 0 : fired.length ? base + 200 : 0; const cs = V.P.flatMap(P => P.field).filter(c => st.fx.enter.has(c.i)).sort((a, b) => own.includes(b) - own.includes(a));
    for (const c of cs) { const tier = FX.strength(c.id, c.tr); if (lead && !own.includes(c)) wait = Math.max(wait, base + 200); if (intro(c)) { const w = wait; if (big(c)) { setTimeout(() => { if (st.sess === s0 && st.screen === 'game') cine(c, tier); }, w); sfx(tier >= 5 ? 'legend' : 'rise', w); } else { showUse('summon', c.id, c.o, w, 'ATK ' + c.pw); sfx('place', w); come.fly = [...(come.fly || []), [c, w + USE.summon]]; } wait += intro(c); } entering[c.i] = { at: T0 + wait }; come.push([c, tier, wait + 330]); st.hold = Math.max(st.hold, wait + (tier >= 4 ? 900 : 550)); }
    const was = {}; for (const P of pv.P) for (const c of P.field) was[c.i] = DEG[turnOf(c)];
    for (const c of V.P.flatMap(P => P.field)) { const up = st.fx.lvup.has(c.i), to = DEG[turnOf(c)]; if (up || (was[c.i] != null && was[c.i] !== to)) leveled[c.i] = { at: T0 + (sg ? sg.at + 260 : base + 120), from: (was[c.i] || 0) - to, up }; }
  }
  if (typeof lastMove !== 'undefined' && Date.now() - lastMove > 400 && !peekHeld && peekId != null) hidePeek();
  st.V = V;
  if (key !== lastKey) { lastKey = key;
    /* 割りこみでカードを選んでいる途中に相手が動いても、まだ使えるなら選んだままにする */
    const i = st.pick && st.pick.type === 'tgt' && !st.pick.forced ? st.pick.A.iid : st.sel, k = V.prompt && V.prompt.p !== V.me && i != null ? myL(V).find(x => x.iid === i) : null;
    if (!k) { st.sel = null; st.pick = null; } else if (st.pick) { if (k.tgts && k.a === st.pick.A.a) st.pick.tgts = k.tgts; else st.pick = null; } }
  if (!st.pick) {   // 必ず答えが要る場面の選び方を用意する。断られて同じ場面に戻った時も、もう一度選べるようにする
    const pr = V.prompt, L = pr && pr.legal;
    if (L && pr.kind === 'mull') st.pick = { type: 'multi', kind: 'mull', from: V.P[V.me].hand.map(c => c.i), chosen: [] };
    if (L && pr.kind === 'enddisc') st.pick = { type: 'multi', kind: 'disc', from: [...L[0].ex, ...L[0].breaks], chosen: [] };
    if (L && pr.kind === 'target') st.pick = { type: 'tgt', A: { a: 'target' }, tgts: L[0].tgts, forced: true };
  }
  const wa = !st.busy && wantAttack(V), skip = wa ? { a: 'attack', iid: wa.iid, tgt: wa.to } : !st.busy && autoPass(V), ss = st.sess;
  if (skip) {   // 演出の途中で次へ進まないように、少し待ってから送る。send() を通さない（開いている記録などを閉じないため）
    const w = 30 + (pv && !wa && !FX.off() ? Math.min(st.hold, 4200) : 0); st.busy = true; st.pick = null; st.autoAt = performance.now() + w;
    st.auto = setTimeout(st.autoGo = () => { st.auto = 0; if (st.sess !== ss) return; st.busy = false; ss.send(skip); }, w);
  }
  render();
  for (const g of out) { g.end = performance.now() + (g.life || 900); $stage.appendChild(g); if (g === sg) { shades(g, g.life); if (!(hit.ko & 1)) hideFor(hit.a, g.life - 60); } setTimeout(() => g.remove(), g.life || 900); }
  if (live) playFx(V, pv, P0, { sg, hit, fired, marks, base, come, flies, effs, lead });
}
/* 盤の上の物の位置（いま描かれている画面から） */
function places(V) {
  const q = s => { const e = document.querySelector(s); return e ? box(e) : null; }, m = { hp: [], end: [], deck: [], hand: [] }, me = V.me;
  for (const e of document.querySelectorAll('.zone .cd[data-c]')) m[e.dataset.c] = box(e.parentNode);
  for (const p of [0, 1]) { const w = p === me ? 'me' : 'opp'; m.hp[p] = q('.hpt.' + w); m.end[p] = q(`.duo.${w} .pl.end`); m.hand[p] = p === me ? q('.hand') : q('.ohand'); m.deck[p] = [...document.querySelectorAll('.pl.deck')].map(box)[p === me ? 1 : 0]; }
  return m;
}
function playFx(V, pv, P0, { sg, hit, fired, marks, base, come, flies, effs, lead }) {
  const u = view0.H / 390, word = (b, t, col, o = {}) => b && FX.word(b.x, b.y, t, col, { size: (o.big ? 34 : 25) * u, ...o });
  const P1 = places(V), at = i => P0[i] || P1[i], fallen = pv.P.flatMap(P => P.field).filter(c => !V.P.some(P => P.field.some(x => x.i === c.i))), lost = V.P.map((P, q) => Math.max(0, pv.P[q].hp - P.hp));
  /* HPの増減は、光や煙に隠れないよう、いちばん上に大きく出す */
  V.P.forEach((P, q) => { const d = P.hp - pv.P[q].hp, b = P1.hp[q]; if (d && b) FX.word(b.x + (b.r - b.l) * .5, b.y - 16 * u, (d > 0 ? '+' : '') + d, d > 0 ? '#8dffb0' : '#ff5648', { size: 58 * u, life: 1500, num: true, delay: sg ? sg.at + 60 : base + 160 }); });
  if (V.battle && !pv.battle && P1[V.battle.a]) word({ x: P1[V.battle.a].x, y: P1[V.battle.a].y - 52 * u }, '攻撃！', '#ffd88a', { big: 1, life: 1000 });
  if (sg && sg.to) {
    FX.lock(sg.to, '#ff5a4a', { life: sg.at + 260 });
    const me = P0[hit.a], a = hit.ko & 1, b = hit.ko & 2, col = ['#ffd88a', '#ffd88a', '#ffd88a', '#ffa23d', '#ff6a2e', '#ff3b2e'][sg.tier]; if (!pv.battle) word({ x: me.x, y: me.y - 52 * u }, '攻撃！', '#ffd88a', { big: 1, life: 900, delay: 30 }); else if (pv.battle.t !== hit.t) word(sg.to, 'ブロック', '#a9d6ff', { big: 1, life: 800 });
    const te = hit.t !== 'P' && !b && document.querySelector(`.zone .cd[data-c="${hit.t}"]`); if (te) { const k = sg.to.y < me.y ? -1 : 1; te.parentNode.animate([{ translate: '0 0' }, { translate: `0 ${k * 16 * u}px`, offset: .25 }, { translate: `0 ${k * -5 * u}px`, offset: .6 }, { translate: '0 0' }], { duration: 420, delay: sg.at }); }   // 倒れなかったカードは、押されて戻る
    if (me) FX.trail(me, sg.to, 26 + sg.tier * 16, col, { delay: Math.max(0, sg.at - 120) });
    if (a && b) word({ x: (me.x + sg.to.x) / 2, y: (me.y + sg.to.y) / 2 }, '相打ち', '#ffffff', { delay: sg.at + 90, big: 1 }); else if (b) word(sg.to, '撃破', '#ffd98a', { delay: sg.at + 90, big: 1 }); else if (a) word(me, '返り討ち', '#ff9d92', { delay: sg.at + 90, big: 1 });
    FX.impact(hit.t === 'P' ? P0.hp[1 - hit.p] || sg.to : sg.to, sg.tier, sg.at, hit.t === 'P' ? lost[1 - hit.p] : 0); sfx('dash', sg.at - 150); if (lost.some(n => n) || sg.tier >= 4) setTimeout(() => vib(sg.tier >= 4 ? 45 : 20), sg.at); if (sg.tier >= 4) sfx(sg.tier >= 5 ? 'boom' : 'heavy', sg.at); else if (!lost.some(n => n)) sfx('hit', sg.at); }
  else if (hit && FX.off() && P0[hit.t]) FX.ring(P0[hit.t].x, P0[hit.t].y, 70, '#ffd88a');
  /* 使ったカードの行き先。相手を選んだカードはその相手へ、選ばないカードは効果の出る場所へ */
  const mid = q => { const B = [...document.querySelectorAll('.zone.' + (q === V.me ? 'me' : 'opp'))].map(box); return B.length ? { l: B[0].l, r: B[B.length - 1].r, t: B[0].t, b: B[0].b, x: (B[0].l + B[B.length - 1].r) / 2, y: B[0].y } : null; };
  const where = e => { if (e.tgt != null) return at(e.tgt); const k = marks(e).map(m => m[0] + (m[1] === '全' ? '*' : '')), q = e.p, fz = document.querySelector('.fzone'); return CARDS[e.id].type === 'F' ? fz && box(fz) : k.includes('kill*') ? mid(1 - q) : k.includes('neg') ? null : k.includes('dmg') ? P1.hp[1 - q] : k.includes('disc') ? P1.hand[1 - q] : k.includes('heal') || k.includes('guard') ? P1.hp[q] : k.includes('grave') ? P1.end[q] : k.includes('draw') ? P1.hand[q] : mid(q); };
  for (const [e, end] of flies) { const b = where(e); flyTo(e.id, b, end); FX.cast(b ? b.x : view0.W / 2, b ? b.y : view0.H * .47, Math.max(1, FX.strength(e.id)), CARDS[e.id].type, end); }
  /* 場のモンスターの効果：相手を選んだ時や、相手に何かする時は、そこへ突撃する。自分の味方に使う時は光を飛ばす */
  if (!FX.off()) for (const e of effs) {
    const b = where(e), [col] = FX.COL[CARDS[e.id].type] || FX.COL.M, ks = marks(e).map(m => m[0]), foe = e.tgt != null ? pv.P[1 - e.p].field.some(c => c.i === e.tgt) : ks.includes('dmg') || ks.includes('disc') || ks.includes('kill'); if (!b || e.tgt === e.i || (e.tgt == null && !foe)) continue;
    const t = Math.max(0, base - RAM / 2); FX.lock(b, foe ? '#ff5a4a' : col, { delay: t, life: RAM / 2 + 500 });
    if (foe && V.P[e.p].field.some(c => c.i === e.i)) { const a = P1[e.i]; ram(e.i, b, base); if (a) FX.trail(a, b, 34, col, { delay: base - 130 }); } else { const a = at(e.i) || P1.hp[e.p]; if (a) { FX.trail(a, b, 30, col, { delay: base - 240, run: 240, life: 620 }); FX.shot(a, b, col, { delay: base - 300, life: 320, size: 20 }); } }
  }
  for (const e of fired) {
    const d = CARDS[e.id], neg = V.log.slice(-10).some(l => l.includes(d.name) && l.includes('無効になった')), src = P1[e.i] || P0[e.i] || P1.hp[e.p]; if (neg || !src) continue;
    const tier = Math.max(1, FX.strength(e.id)), foes = fallen.filter(c => c.i !== e.i).map(c => P0[c.i]).filter(Boolean);
    if (d.type === 'F') FX.effect('field', 3, '', { src }, 0);
    else for (const [k, v] of marks(e)) {
      if (d.type !== 'B' && k === 'atk' && !d.onAttack) continue;
      const to = k === 'self' ? [at(e.i)] : e.tgt != null && at(e.tgt) ? [at(e.tgt)] : k === 'atk' ? [src] : foes, all = foes.slice(); all.dark = d.type !== 'B';
      FX.effect(k, tier, v, { src, to: to.filter(Boolean), all, hpMe: P1.hp[e.p], hpOp: P1.hp[1 - e.p], deck: P1.deck[e.p], hand: P1.hand[e.p], end: P1.end[e.p], ohand: P1.hand[1 - e.p] }, base);
      const lab = { kill: ['撃破', '#ff9d6b'], seal: ['封印', '#d3a6ff'], bounce: ['手札へ', '#b8ffe2'], self: ['手札へ', '#b8ffe2'], atk: ['ATK' + v, '#ffc46b'], noAtk: ['攻撃できない', '#a9d6ff'], neg: ['無効', '#ff9d92'], guard: ['ダメージ-' + v, '#a9d6ff'], draw: [v + 'ドロー', '#ffe08a'], disc: ['手札' + v + '枚', '#ff9d92'] }[k];
      if (lab) { const at2 = k === 'neg' ? [{ x: view0.W / 2, y: view0.H * .48 }] : k === 'guard' ? [P1.hp[e.p]] : k === 'draw' ? [P1.hand[e.p]] : k === 'disc' ? [P1.hand[1 - e.p]] : to.length > 1 ? [{ x: to.reduce((s, b) => s + b.x, 0) / to.length, y: to.reduce((s, b) => s + b.y, 0) / to.length }] : to; if (to.length > 1 && at2.length === 1 && k === 'kill') lab[0] = to.length + '体 撃破'; for (const b of at2) word(b, lab[0].replace('+undefined', ''), lab[1], { mark: k, big: to.length > 1, delay: base + (k === 'kill' ? v === '全' ? 420 : 300 : k === 'seal' ? 500 : 160) }); }
      if (k === 'kill' && v === '全') sfx(d.type === 'B' ? 'thunder' : 'heavy', base + 240); else if (['heal', 'seal', 'guard'].includes(k)) sfx(k === 'guard' ? 'heal' : k, base);
    }
  }
  for (const [c, end] of come.fly || []) flyTo(c.id, P1[c.i], end);
  for (const [c, tier, t] of come) { const b = P1[c.i]; if (b) { const P = pv.P.find(P => P.end.some(x => x.i === c.i)); if (P && P1.end[pv.P.indexOf(P)]) FX.effect('grave', 2, '', { end: P1.end[pv.P.indexOf(P)], hand: b }, Math.max(0, t - 500)); FX.land(b, tier, CARDS[c.id].type, t); if (tier) sfx('summon' + 'ABCDE'[tier - 1], t - 180); else sfx('place', t); } }
  for (const P of V.P) for (const c of P.field) if (st.fx && st.fx.lvup.has(c.i) && P1[c.i]) { const t = Math.max(0, leveled[c.i].at - performance.now()); FX.levelUp(P1[c.i], c.lv || 1, t); sfx('level', t); }
  if (V.winner != null && pv.winner == null && V.winner !== 2) setTimeout(() => FX.finale(V.watch || V.winner === V.me), sg ? sg.at + 750 : 200);
}
const send = A => { if (st.busy) return; st.want = null; st.fx = null; st.sel = null; st.pick = null; st.sheet = null; st.sess.send(A); };
let toastT = 0; function toast(s) { st.toast = s; clearTimeout(toastT); toastT = setTimeout(() => { st.toast = ''; render(); }, 2600); render(); }

/* ================= 部品 ================= */
const pay = (V, d, disc) => costNow(V.fz && CARDS[V.fz.id].fz, d, disc);   // フィールドカードで変わったあとの、いま支払うコスト
const costLabel = d => d.type === 'X' ? 'E' + d.ex : d.type === 'L' ? 'L' + d.over : d.type === 'T' ? '子' : d.type === 'F' ? 'F' : d.cost;
const KW = { force: '強制勝利', immune: '効果を受けない', dbl: '直接2ダメージ', twice: '2回攻撃', noAtk: '攻撃できない', noBlk: 'ブロックできない' };
/* カードの絵：画像を使わず、カードごとに決まる紋章をSVGで描く（色はコスト帯、形は種類とIDから決まる） */
const HUE = { 0: 100, 1: 100, 2: 150, 3: 12, 4: 190, 5: 42, 6: 262, 7: 305, 8: 28, 9: 350, 10: 52 };
const hue = d => d.type === 'X' ? 215 : d.type === 'L' ? 280 : HUE[d.cost] ?? 200;
const sigCache = {};
function sigil(id) {
  if (sigCache[id]) return sigCache[id];
  const d = CARDS[id]; let h = 7; for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const n = 3 + h % 5, rot = (h >> 3) % 360, inner = .34 + ((h >> 6) % 28) / 100, P = (r, a) => (50 + r * Math.cos(a)).toFixed(1) + ',' + (40 + r * Math.sin(a)).toFixed(1);
  const star = (R, k, m) => Array.from({ length: m * 2 }, (_, i) => P(i % 2 ? R * k : R, Math.PI * i / m + rot)).join(' ');
  const rays = Array.from({ length: 12 }, (_, i) => `<path d="M50,40 L${P(80, i * Math.PI / 6 + rot)} L${P(80, i * Math.PI / 6 + rot + .12)}Z"/>`).join('');
  let g = `<g fill="#fff" opacity=".1">${rays}</g>`;
  if (d.type === 'B') g += `<g fill="none" stroke="#fff" stroke-width="2.5" opacity=".55">${Array.from({ length: n + 3 }, (_, i) => `<path d="M${P(14, i * 6.283 / (n + 3) + rot)} L${P(30 + (i % 2) * 6, i * 6.283 / (n + 3) + rot)}"/>`).join('')}</g><path d="M56,10 L36,44 H49 L43,70 L66,34 H52Z" fill="#fff" stroke="rgba(0,0,0,.45)" stroke-width="1.5"/>`;
  else if (d.type === 'J') g += `<circle cx="50" cy="40" r="27" fill="#fff"/><path d="M50,13 a27,27 0 0 1 0,54 a13.5,13.5 0 0 1 0,-27 a13.5,13.5 0 0 0 0,-27Z" fill="#000"/><circle cx="50" cy="26.5" r="4.5" fill="#000"/><circle cx="50" cy="53.500" r="4.5" fill="#fff"/><circle cx="50" cy="40" r="27" fill="none" stroke="#c9ccd6" stroke-width="2"/>`;
  else if (d.type === 'T') g += `<circle cx="50" cy="42" r="15" fill="#fff" opacity=".9"/><circle cx="44" cy="39" r="2.6"/><circle cx="56" cy="39" r="2.6"/>`;
  else {
    g += `<circle cx="50" cy="40" r="31" fill="none" stroke="#fff" stroke-width="1.2" opacity=".45"/>`;
    if (d.type === 'X' || d.type === 'L') g += `<polygon points="${star(33, .62, n + 1)}" fill="none" stroke="#fff" stroke-width="2" opacity=".7" transform="rotate(${180 / (n + 1)} 50 40)"/>`;
    g += `<polygon points="${star(27, inner, n)}" fill="#fff" stroke="rgba(0,0,0,.4)" stroke-width="1.2"/><circle cx="50" cy="40" r="${5 + h % 4}" fill="hsl(${hue(d)} 85% 32%)"/>`;
    if (d.type === 'L') g += `<circle cx="50" cy="40" r="36" fill="none" stroke="#fff" stroke-width="3" stroke-dasharray="3 5"/>`;
  }
  return sigCache[id] = `<svg viewBox="0 0 100 80" preserveAspectRatio="xMidYMid meet" aria-hidden="true">${g}</svg>`;
}
/* 絵と枠：画像があれば画像、なければ紋章とCSSの枠 */
/* small＝小さいカード。上の段にマークが並ぶので、絵の上の端から見せて顔をマークの下に出す */
const artOf = (id, small) => { const d = CARDS[id], f = FRAMES[d.type], [px, py] = (d.imgPos || '50% 22%').split(' '), pos = small && parseFloat(py) <= 30 ? px + ' 0%' : d.imgPos; return (d.img ? `<span class="art pic" style="background-image:url('${esc(d.img)}')${pos ? ';background-position:' + esc(pos) : ''}"></span>` : `<span class="art">${sigil(id)}</span>`) + (f ? `<img class="frame" src="${esc(f)}" alt="">` : ''); };
/* 小さいカードの一番下：左に今のATK（大きく。今のLvと、上がっている▲・下がっている▼も）、右にほかのレベルのATK */
function atkRow(c, d) {
  const J = d.type === 'J', XL = d.type === 'X' || d.type === 'L', L = [XL ? [3, d.power, '3', ''] : [1, d.power, '1', '']];   // エクス・リミットはLv3固定
  if (J) L.push([2, d.black.power, '2', 'k'], [3, d.white.power, '3', 'w']);   // ブラック＝Lv2、ホワイト＝Lv3
  else { if (d.lv2) L.push([2, d.lv2.power, '2', '']); const m = d.lv3 || d.lvT; if (m) L.push([3, m.power, d.lvT ? 'T' : '3', '']); }
  const lv = XL ? 3 : J ? (c.js === 'B' ? 2 : c.js === 'W' ? 3 : 1) : c.tr ? 3 : c.lv || 1, now = L.find(x => x[0] === lv) || L[0], up = c.pw > now[1] ? ' up' : c.pw < now[1] ? ' dn' : '';
  const cur = tag => `<span class="pw ${now[3]}${up}${String(c.pw).length > 4 ? ' lg' : ''}">${tag || up ? `<i>${tag}${up ? (up === ' up' ? '▲' : '▼') : ''}</i>` : ''}${c.pw}</span>`;
  if (L.length === 1) return `<span class="atks n1">${cur(XL ? 'Lv3' : 'Lv1')}</span>`;
  return `<span class="atks">${cur(now[2] === 'T' ? 'Lv3<small>T</small>' : 'Lv' + now[2])}<span class="ots">${L.filter(x => x !== now).map(([n, v, t, k]) => `<span class="ot n${n} ${k}${v > 9999 ? ' lg' : ''}"><i>${n}</i><b>${v}</b></span>`).join('')}</span></span>`;
}
/* 場のカードの向き。Lv1＝正面、Lv2（ジャッジメントのブラック）＝右に倒す、Lv3（Lv:T・ホワイト）＝左に倒す。
   倒すと、カードの左右の帯に書いてあるそのレベルのATKが上に来る（もとのカードの作り）。エクス・リミットは帯が無いので正面のまま */
const turnOf = c => { const d = CARDS[c.id]; if (d.type === 'J') return c.js === 'B' ? 2 : c.js === 'W' ? 3 : 1; if (d.type === 'X' || d.type === 'L' || d.power == null) return 1; return c.tr ? 3 : Math.min(3, c.lv || 1); };
const DEG = { 1: 0, 2: 90, 3: -90 };
/* board＝盤の上に置く時だけ true。選ぶ画面や一覧の中では、Lvが上がっていても正面のまま並べる */
function tile(c, cls = '', attr = '', sty = '', board = false) {
  const field = board || c.z === 'field' || c.z === 'fz', d = CARDS[c.id], pc = c.z === 'hand' && st.V && 'MBJR'.includes(d.type) ? pay(st.V, d) : d.cost, up = pc !== d.cost ? pc : 0, tn = board && d.type !== 'F' ? turnOf(c) : 1, badge = c.tr && c.un ? `<i class="bd">下${c.un}枚</i>` : '';
  return `<button class="cd t${d.type}${tn > 1 ? ' ln l' + tn : ''}${c.js ? ' js' + c.js : ''} ${cls}" data-c="${c.i}" data-id="${c.id}" style="--h:${hue(d)};--nl:${Math.max(6, d.name.length)};${sty}" ${attr}>${artOf(c.id, true)}${d.type === 'F' ? '' : `<b class="co${up ? ' cu' : ''}">${up || costLabel(d)}</b>`}${badge}${marksHtml(c, d, field)}<span class="nm">${esc(d.name)}</span>${c.pw != null ? atkRow(c, d) : `<span class="ty">${TYPE_NAME[d.type]}</span>`}</button>`;
}
/* 大きいカード。全種類で同じ作り：
     見出し（ATK と Lv、レベルの無い種類は種類の名前）／絵（レベルのある種類は左右に Lv2・Lv3 の帯）／
     名前の帯（右に種類の英字）／説明の枠／下のマス（COST。トゥルーだけ T-COST と2マス）
   種類は「色」と「印」で見分ける：モンスター金・ブレイク真珠・エクス藍・リミット薔薇・トゥルー菫・ジャッジメント白黒・フィールド空 */
const TYPE_EN = { M: 'MONSTER', B: 'BREAK', X: 'EX', L: 'LIMIT', J: 'JUDGMENT', R: 'TRUE', F: 'FIELD', T: 'TOKEN' };
function bigCard(id, c) {
  const d = CARDS[id], T = d.type, J = T === 'J', mon = d.power != null;
  const lv = c ? (J ? (c.js === 'B' ? 2 : c.js === 'W' ? 3 : 1) : c.tr ? 3 : c.lv || 1) : 0, on = n => lv === n ? ' on' : '';
  const cur = n => lv === n && c.pw != null;
  const a1 = mon ? (cur(1) ? c.pw : d.power) : null;
  const sub = n => { const m = J ? (n === 2 ? d.black : d.white) : n === 3 && d.lvT ? d.lvT : d['lv' + n]; if (!m) return '―'; return cur(n) ? c.pw : (m.power != null ? m.power : d.power); };
  const trim = t => (t || '').replace(/^(Lv[:：]?[0-9T]+|ブラック|ホワイト)?(（[^）]*）|\([^)]*\))?[:：]?\s*ATK\d+(。|$)/, (m, l) => l && !/^(ブラック|ホワイト)/.test(l) ? l + '：' : '').replace(/^(Lv[:：]?[0-9T]+)：$/, '');   // 帯に出ているATKは説明に書かない
  const ps = a => a.map(trim).filter(Boolean).map(t => `<p>${esc(t)}</p>`).join(''), now = c && c.kw ? `<p class="now">${c.kw.map(k => KW[k]).join('・')}</p>` : '';
  const no = n => sub(n) === '―' ? ' no' : '';
  const bars = (l2, l3) => `<div class="bmid"><div class="b2${on(2)}${no(2)}"><span>${l2}</span><span><i>ATK</i>${sub(2)}</span></div>${artOf(id)}<div class="b3${on(3)}${no(3)}"><span><i>ATK</i>${sub(3)}</span><span>${l3}</span></div></div>`;
  const head = (lab, k = 1, o = on(1)) => `<div class="hd l${k}${o}"><span><i>ATK</i>${c && c.pw != null && (T === 'X' || T === 'L') ? c.pw : a1}</span><span>${lab}</span></div>`;
  const tag = (t, txt) => `<div class="btag"><b>${t}</b>${txt ? `<span>${esc(txt)}</span>` : ''}</div>`;
  const cell = (lab, v, cls = '') => `<div class="cell ${cls}${lab.length > 6 ? ' lg' : ''}"><small>${lab}</small><b>${v}</b></div>`;
  let top, fx, bot;
  if (T === 'B' || T === 'F') {
    top = `<div class="hd ty"><span>${TYPE_EN[T]}</span><span>${TYPE_NAME[T]}カード</span></div>${artOf(id)}`;
    fx = `<div class="bfx">${ps([d.text])}</div>`;
    bot = T === 'F' ? '' : cell('COST', d.cost);   // フィールドはコストが無いので書かない（扱いは0）
  } else if (T === 'X' || T === 'L') {
    top = head('Lv:3', 3, ' on') + artOf(id);
    fx = `<div class="bfx">${ps([d.text])}${now}</div>`;
    bot = cell(T === 'X' ? 'EXTRA COST' : 'OVER COST', T === 'X' ? d.ex : d.over);
  } else if (T === 'R') {
    top = head('Lv:1') + bars('Lv:2', 'Lv:T<small>＝Lv3</small>');
    fx = `<div class="bfx">${tag('トゥルー召喚時', 'Lv:T（Lv3扱い）')}${ps([d.lvT && d.lvT.text.replace(/^Lv:T（トゥルー召喚時）：/, '')])}${d.text ? tag('通常') + ps([d.text]) : ''}${now}</div>`;
    bot = cell('COST', d.cost) + cell('T-COST', d.tcost);
  } else if (J) {
    top = head('Lv:1') + bars('Lv:2 黒', 'Lv:3 白');
    fx = `<div class="jfx"><div class="bfx jk${lv === 2 ? ' on' : ''}">${tag('Lv:2', 'HP' + d.bmax + '以下')}${ps([d.black.text.replace(/^ブラック[^：]*：/, '')])}</div><div class="bfx${lv === 3 ? ' on' : ''}">${tag('Lv:3', 'HP' + d.wmin + '以上')}${ps([d.white.text.replace(/^ホワイト[^：]*：/, '')])}</div></div>`;
    bot = cell('COST', d.cost);
  } else {
    top = head('Lv:1') + bars('Lv:2', 'Lv:3');
    fx = `<div class="bfx">${ps([d.evo && d.evo + '。', d.text, d.lv2 && d.lv2.text, d.lv3 && d.lv3.text])}${now}</div>`;
    bot = cell('COST', T === 'T' ? '―' : d.cost);
  }
  return `<div class="big t${T}" style="--h:${hue(d)}"><div class="bin"><div class="ztop${/class="bmid"/.test(top) ? ' sd' : ''}">${top}${marksHtml(c || { id }, d, false, true)}</div>
    <div class="bn"><span>${esc(d.name)}</span><em>${TYPE_EN[T]}</em></div><div class="zfx${bot ? '' : ' tall'}">${fx}</div>${bot ? `<div class="zbot">${bot}</div>` : ''}</div></div>`;
}
function index(V) { const m = {}; if (V.fz) m[V.fz.i] = { ...V.fz, z: 'fz' }; for (const P of V.P) for (const z of ['hand', 'field', 'end', 'seal']) if (Array.isArray(P[z])) for (const c of P[z]) m[c.i] = { ...c, z }; for (const it of V.stack) m[it.c.i] = { ...it.c, z: 'stack' }; return m; }
const ZN = { hand: '手札', field: 'フィールド', end: 'エンドゾーン', seal: '封印ゾーン', stack: '発動中', fz: 'フィールドカード置き場' };

/* ================= 画面 ================= */
let lastHtml = '', drawn = null;   // drawn＝いま画面に出ている対戦、または部屋リスト
function render() {
  bgm(scene()); stayAwake(!!st.sess && SET.awake); watchRooms(st.screen === 'rooms');
  const f = { home: homeHtml, lobby: lobbyHtml, rooms: roomsHtml, profile: profileHtml, settings: settingsHtml, game: gameHtml, decks: decksHtml, deck: deckHtml, gallery: galleryHtml, rules: rulesHtml }[st.screen];
  const keep = [...document.querySelectorAll('.scroll')].map(e => e.scrollTop);
  const html = f() + (st.toast ? `<div class="toast" role="status">${esc(st.toast)}</div>` : '');
  if (html === lastHtml && $app.firstChild) return;   // 何も変わっていなければ描き直さない（押している途中のボタンや動きを消さないため）
  const now = ['rooms', 'profile'].includes(st.screen) ? st.screen : st.screen === 'game' && st.V ? st.sess : null;   // 同じ画面の続きなら、変わった所だけを描き直す（部屋リストでは、番号を打っている途中の欄も残る）
  lastHtml = html; draw($app, html, now && drawn === now); drawn = now;
  document.querySelectorAll('.scroll').forEach((e, k) => { if (keep[k]) e.scrollTop = keep[k]; });
  const lg = document.querySelector('.loglist'); if (lg) lg.scrollTop = lg.scrollHeight;
  fitText($app); if (st.screen === 'game') afterGame(); idleEnd(); deal();
  if (typeof peekId !== 'undefined' && peekId != null) { peekEl = document.querySelector(`.cd[data-c="${peekId}"]`); if (peekEl && (!document.querySelector('.veil,.result') || peekEl.closest('.sheet')) && st.sel == null) peekEl.classList.add('peeking'); else hidePeek(); }
}

const IC = {
  home: '<svg viewBox="0 0 24 24"><path d="M3 11 12 3l9 8M6 9v11h12V9M10 20v-6h4v6"/></svg>',
  deck: '<svg viewBox="0 0 24 24"><path d="M8 3h11v15H8zM8 6H5v15h11v-3"/></svg>',
  cards: '<svg viewBox="0 0 24 24"><path d="M4 3h7v8H4zM13 3h7v8h-7zM4 13h7v8H4zM13 13h7v8h-7z"/></svg>',
  book: '<svg viewBox="0 0 24 24"><path d="M12 6C10 4 6.5 4 3 4.5V19c3.5-.5 7-.5 9 1.5 2-2 5.5-2 9-1.5V4.5C17.5 4 14 4 12 6zM12 6v14.5"/></svg>',
  menu: '<svg viewBox="0 0 24 24"><path d="M3 6h18M3 12h18M3 18h18"/></svg>',
  log: '<svg viewBox="0 0 24 24"><path d="M5 3h10l4 4v14H5zM15 3v4h4M8 11h8M8 14h8M8 17h5"/></svg>',
  close: '<svg viewBox="0 0 24 24"><path d="M5 5l14 14M19 5 5 19"/></svg>',
  hand: '<svg viewBox="0 0 14 18"><path d="M1.5 1.5h11v15h-11z"/></svg>',
  lock: '<svg viewBox="0 0 24 24"><path d="M5 11h14v10H5zM8 11V7.5a4 4 0 0 1 8 0V11M12 15v3"/></svg>',
  open: '<svg viewBox="0 0 24 24"><path d="M5 11h14v10H5zM8 11V7.5a4 4 0 0 1 7.6-1.7M12 15v3"/></svg>',
  gear: '<svg viewBox="0 0 24 24"><path d="M12 8.6a3.4 3.4 0 1 0 0 6.8 3.4 3.4 0 0 0 0-6.8zM10.3 2.8h3.4l.5 2.6 1.9 1 2.5-.9 1.7 2.9-2 1.7v2.2l2 1.7-1.7 2.9-2.5-.9-1.9 1-.5 2.6h-3.4l-.5-2.6-1.9-1-2.5.9-1.7-2.9 2-1.7v-2.2l-2-1.7 1.7-2.9 2.5.9 1.9-1z"/></svg>',
  snd: on => `<svg viewBox="0 0 24 24"><path d="M4 9v6h4l5 4V5L8 9z"/>${on ? '<path d="M16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12"/>' : '<path d="M17 9.5l5 5M22 9.5l-5 5"/>'}</svg>`,
};
const navHtml = cur => `<nav class="hnav">${[['dback', 'home', 'ホーム'], ['deck', 'deck', 'デッキ'], ['gallery', 'cards', 'カード一覧'], ['rules', 'book', 'あそびかた']].map(([a, i, t]) => `<button data-do="${a}" class="${cur === i ? 'on' : ''}"${cur === i ? ' aria-current="page"' : ''}>${IC[i]}${t}</button>`).join('')}</nav>`;
/* ホーム：左に使うデッキの主役カード3枚、右に対戦の入口、下に画面の切りかえ */
function homeHtml() {
  const dk = myDeck(), errs = deckErrors(dk.cards), rank = { L: 40, R: 35, X: 30, J: 5 };
  const top3 = [...new Set(dk.cards)].filter(id => CARDS[id] && CARDS[id].power != null && CARDS[id].text).sort((a, b) => (rank[CARDS[b].type] || 0) + CARDS[b].cost - (rank[CARDS[a].type] || 0) - CARDS[a].cost).slice(0, 3);
  const dis = errs.length ? ' disabled' : '';
  return `<main class="home"><header class="hbar"><button class="pfbtn" data-do="profile">${icon(myProf().icon)}<span><b>${esc(myName())}</b><small>プロフィール・名前を変える</small></span></button><span class="sp"></span><button class="icb tx" data-do="settings">${IC.gear}<span>設定</span></button></header>
  <section class="show"><div class="fan">${top3.map((id, k) => `<div style="display:contents;--k:${[0, -1, 1][k]};--z:${k ? 1 : 0}">${bigCard(id)}</div>`).join('')}</div>
   <label class="dsel"><small>使うデッキ</small><select id="deckSel" class="fld">${deckOpts()}</select></label></section>
  <section class="modes"><h1>カードゲーム<small>(仮)</small></h1>
   ${errs.length ? `<p class="err">このデッキは使えません：${esc(errs[0])}</p>` : ''}
   <div class="cpurow"><button class="mode" data-do="cpu"${dis}><span><b>CPUと対戦</b></span><svg class="sw" viewBox="0 0 40 40" aria-hidden="true"><path d="M6 4l22 22M34 4 12 26M4 24l12 12M24 36l12-12M8 32l-4 4M32 32l4 4"/></svg></button><div class="cpu2"><button class="btn ghost" data-do="watch">CPU同士を見る</button><div class="lvs" role="radiogroup" aria-label="CPUの強さ">${[['easy', 'よわい'], ['normal', 'ふつう'], ['hard', 'つよい']].map(([k, t]) => `<button data-lv="${k}" role="radio" aria-checked="${st.cpu === k}" class="${st.cpu === k ? 'on' : ''}">${t}</button>`).join('')}</div></div></div>
   <div class="mode room"><b>オンライン対戦</b><div class="join"><button class="btn" data-do="host"${dis}>部屋を作る</button><button class="btn" data-do="rooms"${dis}>部屋リスト</button></div>
   ${st.msg ? `<p class="hint">${esc(st.msg)}</p>` : isLocal() ? '<p class="hint">通信なしのテスト用。同じブラウザの別タブ同士で対戦できます。</p>' : ''}</div></section>
  ${navHtml('home')}${roomSheet()}</main>`;
}
/* 部屋を作る時の鍵の選択と、鍵のかかった部屋に入る時の番号 */
function roomSheet() {
  if (st.sheet === 'watch') { const side = k => { const w = wset(k); return `<div class="wside"><b>CPU${k + 1}</b><select class="fld" data-w="${k}:deck" aria-label="CPU${k + 1}のデッキ"><option value="">おまかせ</option>${deckOpts(w.deck)}</select><select class="fld" data-w="${k}:lv" aria-label="CPU${k + 1}の強さ">${[['easy', 'よわい'], ['normal', 'ふつう'], ['hard', 'つよい']].map(([v, t]) => `<option value="${v}"${v === w.lv ? ' selected' : ''}>${t}</option>`).join('')}</select></div>`; };
    return `<div class="veil" data-do="close"></div><div class="sheet frame9 mk" role="dialog"><h2>CPU同士の対戦</h2>${side(0)}${side(1)}<button class="btn" data-do="wstart">対戦を見る</button><button class="btn ghost" data-do="close">やめる</button></div>`; }
  if (st.sheet === 'mkroom') return `<div class="veil" data-do="close"></div><div class="sheet frame9 mk" role="dialog"><h2>部屋を作る</h2><div class="locks"><button data-do="mk"><i>${IC.open}</i><b>鍵なし</b><span>だれでも、部屋リストから入れる</span></button><button data-do="mklock"><i>${IC.lock}</i><b>鍵あり</b><span>部屋番号を知っている人だけ入れる</span></button></div><button class="btn ghost" data-do="close">やめる</button></div>`;
  if (st.sheet && st.sheet.ask) return `<div class="veil" data-do="close"></div><div class="sheet frame9 box" role="dialog"><h2>${esc(st.sheet.name)}の部屋</h2><p class="hint">鍵がかかっています。部屋番号を入れてください。</p><input id="key" class="fld num4" inputmode="numeric" maxlength="4" autocomplete="off" placeholder="部屋番号" aria-label="部屋番号" value="${esc(st.key)}"><button class="btn" data-do="unlock">入る</button><button class="btn ghost" data-do="close">やめる</button></div>`;
  return '';
}
function profileHtml() {
  const p = myProf(), T = st.pfTab === 'bg';
  return `<main class="dbld profpg"><header class="dh"><h2 class="gt">プロフィール</h2><span class="sp"></span><button class="btn" data-do="dback">決定</button></header><div class="pfmain">
  <section class="pfl">${plateHtml(myName(), p, deckLabel(myDeck().name))}<label>なまえ<input id="name" class="fld" maxlength="12" value="${esc(st.name)}" placeholder="プレイヤー"></label></section>
  <section class="pfr"><div class="lvs" role="radiogroup" aria-label="選ぶもの">${[['icon', 'アイコン'], ['bg', '背景']].map(([k, t]) => `<button data-pf="${k}" role="radio" aria-checked="${st.pfTab === k}" class="${st.pfTab === k ? 'on' : ''}">${t}</button>`).join('')}</div>
  <div class="scroll pick2${T ? ' bgs' : ''}">${(T ? BGS : ICONS).map(i => `<button data-pic="${i}" class="${(T ? p.bg : p.icon) === i ? 'on' : ''}" aria-label="${esc(CARDS[i].name)}">${icon(i)}${T ? `<span>${esc(CARDS[i].name)}</span>` : ''}</button>`).join('')}</div></section></div>${navHtml('')}</main>`;
}
/* ---- 設定の画面。ホームからは1枚の画面、対戦中はメニューから板で開く ---- */
function setBody() {
  const seg = (k, v, opts) => `<div class="lvs" role="radiogroup">${opts.map(([x, t]) => `<button data-set="${k}:${x}" role="radio" aria-checked="${String(v) === x}" class="${String(v) === x ? 'on' : ''}">${t}</button>`).join('')}</div>`, yn = [['true', 'あり'], ['false', 'なし']];
  const row = (t, d, c) => `<div class="sr"><div><b>${t}</b>${d ? `<small>${d}</small>` : ''}</div>${c}</div>`, on = (t, d, k, o = yn) => row(t, d, seg(k, SET[k], o)), vol = (k, t) => row(t, '', `<input type="range" min="0" max="10" step="1" data-vol="${k}" value="${volume(k)}" style="--v:${volume(k)}" aria-label="${t}">`);
  const fs = document.fullscreenEnabled || document.webkitFullscreenEnabled, isFs = document.fullscreenElement || document.webkitFullscreenElement;
  return `<section><h3>サウンド</h3>${vol('bgm', 'BGM')}${vol('se', '効果音')}</section>
  <section><h3>演出</h3>${row('エフェクト', 'ひかえめは、ゆれと光を減らす', seg('fx', FX.fxMode(), [['on', 'あり'], ['calm', 'ひかえめ'], ['off', 'なし']]))}${on('演出の速さ', '', 'speed', [['normal', 'ふつう'], ['fast', 'はやい']])}${on('強いカードの登場演出', '', 'cine')}${on('使ったカードの大きな表示', '', 'use')}${on('振動', '振動できるスマホだけ', 'vib')}</section>
  <section><h3>対戦</h3>${row('対応の確認', 'AUTOは、意味のありそうな時だけ聞く', seg('conf', st.conf, [['on', 'ON'], ['auto', 'AUTO'], ['off', 'OFF']]))}${on('ターン終了の確認', '攻撃できるモンスターが残っている時', 'endAsk')}${on('自動でターン終了', 'できる事が無くなって10秒後', 'autoEnd')}${on('ターンの終わりに捨てる', '捨てるカードを毎回聞く', 'disc')}${on('有利・不利の表示', '攻撃やブロックの相手を選ぶ時', 'odds')}</section>
  <section><h3>操作と画面</h3>${on('長押しの長さ', 'カードの説明が出るまで', 'hold', [['220', '短い'], ['330', 'ふつう'], ['550', '長い']])}${on('対戦中は画面を消さない', '', 'awake')}${fs ? row('全画面表示', '', `<button class="btn ghost" data-do="full">${isFs ? '元にもどす' : '全画面にする'}</button>`) : ''}</section>
  ${st.sess ? '' : `<section><h3>データ</h3>${row('データの引きつぎ', '名前・プロフィール・自分のデッキ・設定', '<button class="btn ghost" data-do="dataout">コピーする</button>')}<div class="din"><textarea id="dataTxt" class="fld" rows="2" placeholder="コピーした文字をここに貼る" aria-label="引きつぎの文字">${esc(st.dataTxt || '')}</textarea><button class="btn ghost" data-do="datain">読みこむ</button></div>${row('設定を最初に戻す', 'デッキや名前は消えない', '<button class="btn red" data-do="sreset">戻す</button>')}</section>`}`;
}
const settingsHtml = () => `<main class="dbld setpg"><header class="dh"><h2 class="gt">設定</h2><span class="sp"></span><button class="btn" data-do="dback">もどる</button></header><div class="scroll sets"><div class="cols">${setBody()}</div></div>${navHtml('')}</main>`;
function setOne(k, v) {
  if (k === 'fx') return FX.setFxMode(v); if (k === 'conf') { st.conf = v; return store.set('cg_conf', v); }
  SET[k] = v === 'true' ? true : v === 'false' ? false : k === 'hold' ? +v : v; store.set('cg_set', SET); applySet(); if (k === 'vib') vib(30);
}
function fullScreen() { const d = document, e = d.documentElement; try { const p = d.fullscreenElement || d.webkitFullscreenElement ? (d.exitFullscreen || d.webkitExitFullscreen).call(d) : (e.requestFullscreen || e.webkitRequestFullscreen).call(e); if (p && p.catch) p.catch(() => toast('全画面にできませんでした')); } catch (x) { toast('全画面にできませんでした'); } }
for (const k of ['fullscreenchange', 'webkitfullscreenchange']) document.addEventListener(k, () => render());
/* 引きつぎの文字を読む。知らないカードや形のちがう物は入れない */
function dataIn() {
  let o; try { o = JSON.parse(decodeURIComponent(escape(atob(String(st.dataTxt || '').trim().replace(/^CG1\./, ''))))); if (!o || typeof o !== 'object') throw 0; } catch (e) { return toast('文字が正しくありません。全部コピーできているか確かめてください'); }
  const D = (Array.isArray(o.decks) ? o.decks : []).filter(d => d && Array.isArray(d.cards)).slice(0, 100).map(d => ({ name: String(d.name || '自作デッキ').slice(0, 16), cards: d.cards.filter(i => CARDS[i] && CARDS[i].type !== 'T').slice(0, 200), t: +d.t || 0 }));
  if (!sure2('datain')) return toast(`もう一度押すと、いまの名前・デッキ（${st.decks.length}個）・設定を、読みこむ物（${D.length}個）と入れかえます`);
  st.name = String(o.name || '').slice(0, 12); st.prof = cleanProf(o.prof); st.decks = D; st.deckSel = 's0'; for (const k in SET0) if (o.set && typeof o.set[k] === typeof SET0[k]) SET[k] = o.set[k]; if (['on', 'auto', 'off'].includes(o.conf)) st.conf = o.conf;
  for (const [k, v] of [['cg_name', st.name], ['cg_prof', st.prof], ['cg_decks', D], ['cg_deckSel', 's0'], ['cg_set', SET], ['cg_conf', st.conf]]) store.set(k, v); applySet(); st.dataTxt = ''; toast('読みこみました');
}
function roomsHtml() {
  const L = st.rooms, free = (L || []).filter(r => !r.busy).length, bad = deckErrors(myDeck().cards);
  const row = r => `<button class="rm${r.busy ? ' busy' : ''}" data-room="${esc(r.id)}"${r.busy ? ' disabled' : ''}><i class="lk${r.lock ? ' on' : ''}">${r.lock ? IC.lock : IC.open}</i>${icon(r.icon)}<b>${esc(r.name)}</b><span>${r.play ? '<u>対戦中</u>　' : ''}${r.lock ? '鍵あり' : '鍵なし'}　${r.n} / ${ROOM_MAX}人</span><em>${r.busy ? '満員' : '入る'}</em></button>`;
  return `<main class="dbld rooms"><header class="dh"><h2 class="gt">部屋リスト</h2><span class="hint cnt2">${L ? `入れる部屋 ${free}` : ''}</span><span class="sp"></span><label class="byno"><input id="code" class="fld num4" inputmode="numeric" maxlength="4" autocomplete="off" placeholder="部屋番号" aria-label="部屋番号" value="${esc(st.joinCode)}"><button class="btn" data-do="join">入る</button></label><button class="btn" data-do="host">部屋を作る</button></header>
  <div class="scroll rlist">${st.roomErr ? `<p class="err">部屋リストを読めませんでした（${esc(st.roomErr)}）。電波を確かめて、開き直してください。</p>` : !L ? '<p class="none">部屋を探しています…</p>' : L.length ? L.map(row).join('') : '<p class="none">いま開いている部屋はありません。<br>「部屋を作る」で、相手を待てます。</p>'}${bad.length ? `<p class="err">選んでいるデッキは使えません：${esc(bad[0])}</p>` : ''}${st.msg ? `<p class="none">${esc(st.msg)}</p>` : ''}</div>${navHtml('')}${roomSheet()}</main>`;
}
const volHtml = () => `<div class="vols">${[['bgm', 'BGM'], ['se', '効果音']].map(([k, t]) => `<label>${t}<input type="range" min="0" max="10" step="1" data-vol="${k}" value="${volume(k)}" style="--v:${volume(k)}"></label>`).join('')}</div>`;
/* 場面に合うBGM。どちらかのHPが残り少なくなったら、終盤の曲に変えて最後まで続ける */
function scene() {
  const V = st.V; if (st.screen !== 'game' || !V) return 'home'; if (V.winner != null) return null;
  if (!V.turnNo) st.late = false; else if (V.P.some(P => P.hp <= RULES.hp * .3)) st.late = true; return st.late ? 'climax' : 'battle';
}

/* 対戦ルーム：盤の前の対戦席に2人がすわり、まん中に観戦席がならぶ。席の2人とも準備OKになると始まる */
function lobbyHtml() {
  const s = st.sess, R = s.R, host = s.role === 'host', my = R && R.mem.find(m => m.id === s.me), full = R && !my && R.mem.length >= ROOM_MAX, ok = R && my, lost = !R && (s.lost && s.loaded), seat = ok ? R.seats.indexOf(s.me) : -1, play = ok && R.play;
  const at = k => ok && R.seats[k] && R.mem.find(m => m.id === R.seats[k]), low = seat === 1 ? 1 : 0, two = ok && at(0) && at(1), free = ok && !play && R.seats.some(x => !x), sit2 = ok ? R.mem.filter(m => !R.seats.includes(m.id)) : [];
  const box = (w, k) => { const m = at(k), p = m && m.id === s.me ? { ...m, ready: s.ready } : m; return `<div class="seat ${w}${p && p.ready && !play ? ' ok' : ''}${k === seat ? ' mine' : ''}">${p ? plateHtml(p.name, p.prof, p.bad ? 'デッキがルールに合っていません' : deckLabel(p.deckName)) + `<em class="rs">${play ? '対戦中' : p.ready ? '準備OK' : '準備中'}</em>` : `<div class="empty"><b>${ok ? '対戦席　あいています' : ''}</b>${ok && seat < 0 ? '<button class="btn" data-do="sit">ここに座る</button>' : ok ? '<button class="btn" data-do="invite">招待リンクを送る</button>' : ''}</div>`}</div>`; };
  const say = full ? `この部屋は満員です（${ROOM_MAX}人）` : lost ? 'この番号の部屋が見つかりません。部屋が開いているか確かめてください。' : !ok ? '部屋に入っています…' : play ? (seat < 0 ? '対戦中です。観戦できます' : '対戦中です') : seat < 0 ? (free ? '対戦席があいています' : '観戦席にいます。対戦が始まると見られます') : !two ? (R.lock ? '部屋番号を相手に伝えてください' : '部屋リストから、だれでも入れます') : at(1 - seat).bad ? '相手のデッキがルールに合っていません' : s.ready ? (at(1 - seat).ready ? '対戦を始めます' : '相手の準備を待っています') : at(1 - seat).ready ? '相手は準備OKです' : 'デッキを選んで、準備OKを押す';
  const zs = w => `<div class="zone ${w}"></div>`.repeat(5), deck = on => on ? '<span class="pl deck" style="--n:40"></span>' : '<span></span>', gem = (d, a, b, off, c = '') => `<button class="turn${c}" ${d ? `data-do="${d}"` : ''}${off ? ' disabled' : ''}>${TURN_SVG}<span>${a}<br>${b}</span></button>`;
  const btn = play ? (seat < 0 || s.B ? gem('view', seat < 0 ? '観戦' : '対戦に', seat < 0 ? 'する' : 'もどる') : gem('', '対戦', '中', true)) : seat >= 0 ? gem('ready', s.ready ? '準備を' : '準備', s.ready ? 'やめる' : 'OK', !two || at(1 - seat).bad, s.ready ? ' on' : '') : free ? gem('sit', '席に', '座る') : gem('', '観戦', '席', true);
  return `<main class="game lobby">
  <header class="top"><button class="btn ghost out" data-do="leave">${host ? '部屋を閉じる' : '部屋を出る'}</button><div class="msg"><div class="say" role="status">${say}</div></div>${host ? `<button class="btn ghost out opn" data-do="open">観戦者の手札表示：${s.open ? 'あり' : 'なし'}</button>` : ''}</header>
  <div class="table"><div class="board">${deck(at(1 - low))}${zs('opp')}<span></span><span class="rmno"></span><span></span>${zs('me')}${deck(at(low))}</div></div>
  <div class="seats">${ok ? box('opp', 1 - low) : '<span></span>'}<div class="aud"><div class="no"><small>${ok && R.lock ? IC.lock + '鍵あり　' : ''}部屋番号</small><b class="code">${s.code}</b><small>${ok ? `${R.mem.length} / ${ROOM_MAX}人` : ''}</small></div>${ok ? `<div class="aul" aria-label="観戦席">${sit2.map(m => `<span class="au${m.id === s.me ? ' mine' : ''}">${icon(cleanProf(m.prof).icon)}<small>${esc(m.name)}</small></span>`).join('') || '<em>観戦している人はいません</em>'}</div>` : ''}</div>${ok ? box('me', low) : '<span></span>'}</div>
  <footer class="bot">${seat >= 0 && !play ? `<label class="dsel"><small>使うデッキ</small><select id="deckSel" class="fld"${s.ready ? ' disabled' : ''}>${deckOpts()}</select></label><button class="btn ghost" data-do="stand">観戦席へ移る</button>` : ok && seat < 0 ? '<button class="btn ghost" data-do="invite">招待リンクを送る</button>' : ''}</footer>
  <aside class="ctl"><div class="bar">${btn}</div></aside></main>`;
}
const deckOpts = (k = myDeck().key) => { return allDecks().filter(d => d.sample || !deckErrors(d.cards).length).map(d => `<option value="${d.key}"${d.key === k ? ' selected' : ''}>${esc(d.name)}（${d.cards.length}枚）${d.sample ? '' : '　自作'}</option>`).join(''); };

const PH = [['reset', 'リセット'], ['draw', 'ドロー'], ['main1', 'メイン'], ['attack', 'アタック'], ['main2', 'メイン2'], ['end', 'エンド']];
/* 攻撃する時のATK（「攻撃する時ATK+3000」などを足した値）と、戦った時の見こみ。x が選ぶ側 */
const aPw = c => c.pw + (CARDS[c.id].onAttack ? (CARD_MARKS[c.id] || []).reduce((n, m) => n + (m[0] === 'atk' ? parseInt(m[1]) || 0 : 0), 0) : 0), sure = c => (c.kw || []).includes('force');
const odds = (x, y, xp = aPw(x)) => sure(x) !== sure(y) ? (sure(x) ? ['有利', 'up'] : ['不利', 'dn']) : xp > y.pw ? ['有利', 'up'] : xp < y.pw ? ['不利', 'dn'] : ['互角', 'ev'];
const vsHtml = v => `<span class="vsn ${v[1]}${typeof v[0] === 'string' ? ' wd' : v[0] > 9999 ? ' lg' : ''}">${v[0]}</span>`;
function gameHtml() {
  const V = st.V; if (!V) return lobbyHtml();
  const me = V.me, op = 1 - me, M = V.P[me], O = V.P[op], pr = V.prompt, mine = pr && pr.p === me, L = myL(V), ix = index(V);
  const can = new Set(L.filter(x => x.iid != null).map(x => x.iid));
  const dis = st.pick && st.pick.kind === 'disc' && mine ? st.pick : null;
  const tg = st.pick && st.pick.type === 'tgt' ? new Set(st.pick.tgts) : null;
  const cls = c => (st.sel === c.i || (tg && st.pick.A.iid === c.i) ? 'sel ' : '') + (tg ? (tg.has(c.i) ? 'tg' : '') : can.has(c.i) && !st.busy ? 'can' : '') + (c.done ? ' done' : '') + (V.battle && (V.battle.a === c.i || V.battle.t === c.i || V.battle.b === c.i) ? ' inb' : '');
  const fx = st.fx || {};
  /* 攻撃相手・ブロック役を選ぶ時は「有利・互角・不利」、戦闘中は両方のATKを、カードに重ねて出す */
  const vsn = {}, aim = tg && st.pick.A.a === 'attack' ? ix[st.pick.A.iid] : null;
  if (aim) { if (aPw(aim) !== aim.pw) vsn[aim.i] = [aPw(aim), 'me']; for (const i of tg) if (SET.odds && i !== 'P' && ix[i]) vsn[i] = odds(aim, ix[i]); }
  else if (V.battle && V.winner == null && ix[V.battle.a]) { const B = V.battle, a = ix[B.a], d = ix[B.b != null ? B.b : B.t]; vsn[B.a] = [a.pw, d ? odds(a, d, a.pw)[1] : 'up']; if (d) vsn[d.i] = [d.pw, odds(d, a, d.pw)[1]];
    if (SET.odds && mine && pr.kind === 'block') for (const x of L) if (x.a === 'block' && x.iid != null && ix[x.iid]) vsn[x.iid] = odds(ix[x.iid], a, ix[x.iid].pw); }
  const rdy = new Set(mine && !st.busy && !st.pick && pr.atk || []);
  const cls2 = c => (rdy.has(c.i) ? 'rdy ' : '') + cls(c) + (entering[c.i] && later(entering, c.i, 800) ? ' enter e' + FX.strength(c.id, c.tr) : '') + (leveled[c.i] && later(leveled, c.i, 1500) ? (leveled[c.i].from ? ' turned' : '') + (leveled[c.i].up ? ' lvup' : '') : '') + (fx.act && fx.act.has(c.i) && !entering[c.i] ? ' pulse' : '') + (fx.hide === c.i ? ' away' : '') + (V.battle && V.battle.a === c.i ? ' atk' : '');
  /* 盤の上の山：デッキ・エンドゾーン・封印ゾーン・フィールドカード置き場（遊戯王の盤と同じく、モンスターゾーンの左右に置く） */
  const pile = (P, q, z) => {
    if (z === 'deck') return `<span class="pl deck" style="--n:${P.deck}" aria-label="デッキ ${P.deck}枚"><b class="num">${P.deck}</b><small>デッキ</small></span>`;
    const cs = P[z], t = cs[cs.length - 1], d = t && CARDS[t.id];
    return `<button class="pl ${z}${t ? ' has' : ''}${!st.busy && cs.some(c => can.has(c.i)) ? ' use' : ''}" data-zone="${q}:${z}" style="--n:${cs.length}${d ? ';--h:' + hue(d) : ''}" aria-label="${ZN[z]} ${cs.length}枚">${z === 'end' && t ? artOf(t.id) : ''}<b class="num">${cs.length}</b><small>${z === 'end' ? 'エンド' : '封印'}</small></button>`;
  };
  const zones = P => P.field.map(c => `<div class="zone${FX.strength(c.id, c.tr) >= 4 || (c.lv || 1) >= 3 ? ' aur t' + CARDS[c.id].type : ''}"${entering[c.i] || leveled[c.i] ? ` data-k="${Math.round((entering[c.i] || {}).at || 0)}/${Math.round((leveled[c.i] || {}).at || 0)}" style="--ed:${later(entering, c.i, 800) || '0ms'};--ld:${later(leveled, c.i, 1500) || '0ms'};--from:${(leveled[c.i] || {}).from || 0}deg"` : ''}>${tile(c, cls2(c), '', '', true)}${vsn[c.i] ? vsHtml(vsn[c.i]) : ''}</div>`).join('') + Array.from({ length: Math.max(0, RULES.fieldMax - P.field.length) }, (_, k) => `<div class="zone${P.field.length + k >= (V.fieldMax || 5) ? ' off' : ''}"></div>`).join('');
  const cmax = Math.max(M.cost, O.cost) > RULES.cost || (V.fz && CARDS[V.fz.id].fz === 'cap15') ? 15 : RULES.cost, orbs = n => Array.from({ length: cmax }, (_, i) => `<i class="${i < n ? 'on' : ''}"></i>`).join('');
  const WHO = q => V.watch ? esc(V.P[q].name) : q === me ? '自分' : '相手';
  const plate = (P, q) => `<div class="plate">${V.vs ? icon(cleanProf(V.vs[q].prof).icon) : ''}<div class="who">${esc(P.name)}</div><div class="hc" aria-label="手札">${IC.hand}<b class="num">${q === me ? V.hid || M.hand.length : O.hand}</b></div></div>`;
  const costP = (P, q) => { const o = `<div class="orbs">${orbs(P.cost)}</div>`, n = `<div><small>COST</small><b class="num">${P.cost}</b><i>/${cmax}</i></div>`; return `<div class="cp ${q === me ? 'me' : 'opp'}" aria-label="${esc(P.name)}のコスト ${P.cost}">${q === me ? n + o : o + n}</div>`; };
  /* まん中の2マスはHP。相手のHPのマスは直接攻撃の的にもなる */
  const hpTile = (P, q) => `<button class="hpt ${q === me ? 'me' : 'opp'}${fx.dhp && fx.dhp[q] < 0 ? ' hit' : ''}${P.hp <= RULES.hp * .3 ? ' low' : ''}${tg && tg.has('P') && q === op ? ' tg' : ''}"${fx.dhp && fx.dhp[q] ? ` data-k="${V.turnNo}.${V.log.length}"` : ''} style="--dd:${fx.dd || 0}ms" ${q === op ? 'data-c="P"' : 'tabindex="-1"'} aria-label="${esc(P.name)}のHP ${P.hp}"><small>${WHO(q)}</small>${fx.dd && fx.dhp && fx.dhp[q] < 0 ? `<b class="num was" aria-hidden="true">${P.hp - fx.dhp[q]}</b><b class="num nxt">${P.hp}</b>` : `<b class="num">${P.hp}</b>`}<span class="hpbar">${Array.from({ length: RULES.hp }, (_, i) => `<i class="${i < P.hp ? 'on' : ''}"></i>`).join('')}</span></button>`;
  const phName = Object.fromEntries(PH)[V.phase] || '準備';
  const top = V.stack[V.stack.length - 1], who = WHO;
  const itemTxt = it => `${who(it.p)}の${it.k === 'summon' ? '召喚' : it.k === 'break' ? 'ブレイク' : '効果'}《${esc(CARDS[it.c.id].name)}》${it.tgt != null && ix[it.tgt] ? '→《' + esc(CARDS[ix[it.tgt].id].name) + '》' : ''}`;
  const acts1 = st.sel != null && mine && !st.busy ? L.filter(x => x.iid === st.sel) : [], one = acts1.length === 1 ? acts1[0] : null;
  let say = '';
  if (V.winner != null) say = V.winner === 2 ? '引き分け' : V.watch ? esc(V.P[V.winner].name) + 'の勝ち' : V.winner === me ? 'あなたの勝ち' : 'あなたの負け';
  else if (st.busy && !st.auto) say = '送信中…';
  else if (!mine || st.auto) { const l = V.log[V.log.length - 1] || ''; say = V.turn == null || !l || l.startsWith('─') || !V.turnNo ? (V.watch ? (st.sess.toRoom ? '対戦の準備をしています' : 'CPU同士の対戦') : '相手を待っています') : esc(l); }   // 相手が動いている間は、いま起きたことを出す
  else if (st.pick && st.pick.type === 'tgt') say = st.pick.A.a === 'attack' ? `《${esc(CARDS[ix[st.pick.A.iid].id].name)}》で攻撃する相手を選ぶ` : '対象を選ぶ';
  else if (one) say = `もう一度押すか、${one.a === 'summon' || one.a === 'play' || one.a === 'field' ? '盤へ動かす' : '命令を押す'}と${{ summon: '召喚', play: '発動', field: '出す', eff: '効果を使う', block: 'ブロック' }[one.a] || '決定'}`;
  else if (pr.kind === 'main') say = V.phase === 'attack' ? '攻撃するモンスターを選ぶ' : (pr.legal || []).some(x => x.a === 'attack') ? 'カードを使うか、攻撃する' : '使うカードを選ぶ';
  else if (pr.kind === 'chain') say = itemTxt(top) + ' に対応できます';
  else if (pr.kind === 'prio') say = V.battle ? '戦闘の前にカードを使えます' : pr.aft != null && ix[pr.aft] ? `相手が《${esc(CARDS[ix[pr.aft].id].name)}》を召喚。カードを使えます` : V.phase === 'end' ? '相手のターンが終わります。カードを使えます' : '相手のターン。カードを使えます';
  else if (pr.kind === 'block') say = `《${esc(CARDS[ix[V.battle.a].id].name)}》${V.battle.t === 'P' ? 'の直接攻撃' : 'が《' + esc(CARDS[ix[V.battle.t].id].name) + '》に攻撃'}。${L.some(x => x.a === 'block' && x.iid != null) ? 'ブロックできます' : 'カードを使えます'}`;
  else if (pr.kind === 'order') say = '先攻か後攻を選ぶ';
  else if (pr.kind === 'mull') say = '引き直すカードを選ぶ（1度だけ）';
  else if (dis) say = dis.chosen.length ? `${dis.chosen.length}枚を捨てる` : 'いらないカードがあれば選んで捨てる';
  else if (pr.kind === 'target') say = '効果の対象を選ぶ';
  /* 右の丸いボタン。いま押すと何が起きるかだけを書く */
  const turnB = (act, a, b) => `<button class="turn" ${act}>${TURN_SVG}<span>${a}<br>${b}</span><i class="left" aria-hidden="true"></i></button>`;
  const wt = mine && !st.busy && V.winner == null && pr.kind === 'target' ? ['対象を', '選ぶ'] : null;
  let bar = wt ? turnB('disabled', ...wt) : turnB('disabled', V.turn === me || V.turn == null ? '相手を' : '相手の', V.turn === me || V.turn == null ? '待つ' : 'ターン');
  if (V.winner == null && mine && !st.busy) {
    if (st.pick && st.pick.type === 'tgt' && !st.pick.forced) bar = turnB('data-do="close"', '選ぶのを', 'やめる');
    else if (dis) bar = turnB('data-do="multiok"', ...(dis.chosen.length ? [dis.chosen.length + '枚捨てて', '終了'] : ['捨てずに', '終了']));
    else if (pr.kind === 'main' && !RULES.attackPhase) bar = turnB('data-act="endturn"', 'ターン', '終了');
    else if (pr.kind === 'main') { const go = V.turnNo > 1 || RULES.firstTurnAttack, nx = V.phase === 'main1' && go ? ['アタック', 'フェイズ'] : V.phase === 'attack' ? ['メイン2', 'へ進む'] : ['ターン', '終了'];
      bar = turnB('data-act="next"', ...nx) + (V.phase !== 'main2' && go ? '<button class="btn ghost" data-act="endturn">ターン終了</button>' : ''); }
    else if (pr.kind === 'chain' || pr.kind === 'prio') bar = turnB('data-act="pass"', '何も', 'しない');
    else if (pr.kind === 'block') bar = turnB('disabled', 'ブロック', 'する？');
  }
  if (V.watch && V.winner == null && st.sess.toRoom) bar = turnB('disabled', '観戦', '中') + '<button class="btn ghost" data-do="toroom">部屋にもどる</button>';
  else if (V.watch && V.winner == null) bar = turnB('data-do="wpause"', ...(st.sess.pause ? ['つづきを', '見る'] : ['一時', '停止'])) + `<button class="btn ghost" data-do="wfast">${st.sess.fast ? '▶▶ はやい' : '▶ ふつう'}</button>`;
  const order = !st.coin && !st.sheet && V.winner == null && mine && !st.busy && pr.kind === 'order' ? '<div class="veil"></div><div class="sheet"><h2>先攻か後攻を選ぶ</h2><div class="row2"><button class="btn" data-act="first">先攻</button><button class="btn red" data-act="second">後攻</button></div></div>' : '';
  const result = V.winner != null ? `<div style="--rd:${fx.dd ? fx.dd + 750 : 0}ms" class="result ${V.winner === 2 ? 'draw' : V.winner === me || V.watch ? 'win' : 'lose'}"><b>${V.winner === 2 ? '引き分け' : V.watch ? esc(V.P[V.winner].name) + 'の勝ち' : V.winner === me ? '勝利' : '敗北'}</b>${V.log.some(l => l.endsWith('は降参した')) ? `<p class="hint">${V.watch || V.winner === me ? esc(V.P[1 - V.winner].name) + 'が' : ''}降参しました</p>` : V.P.some(P => P.hp <= 0) ? '' : `<p class="hint">${V.winner === 2 ? 'お互いの' : V.watch ? esc(V.P[1 - V.winner].name) + 'の' : V.winner === me ? '相手の' : 'あなたの'}デッキがなくなりました</p>`}<div class="row2"><button class="btn ghost" data-do="leave">${st.sess.toRoom ? '部屋を出る' : 'ホームへ'}</button>${st.sess.rematch ? '<button class="btn" data-do="rematch">もう一度</button>' : st.sess.toRoom ? '<button class="btn" data-do="toroom">対戦ルームへ</button>' : ''}</div></div>` : '';
  const hn = M.hand.length, fan = (c, k) => { const t = hn > 1 ? k / (hn - 1) * 2 - 1 : 0; const dp = dis && dis.from.includes(c.i), dc = dp && dis.chosen.includes(c.i); return tile({ ...c, z: 'hand' }, (dis ? (dc ? 'chosen' : dp ? 'can' : 'done') : cls(c)) + (fx.drawn && fx.drawn.has(c.i) ? ' drawn' : ''), dp ? 'data-multi="1" data-mark="捨てる"' : '', (hn <= 7 ? `--r:${(t * 3.2 * Math.min(hn, 5) / 2).toFixed(1)}deg;--y:${(t * t * 9).toFixed(1)}px` : '') + (fx.drawn && fx.drawn.has(c.i) ? ';--di:' + [...fx.drawn].indexOf(c.i) : '')); };
  /* 盤：7列×3段。上段＝相手（デッキ・モンスター5・フィールド）、中段＝両者のエンド/封印と HP、下段＝自分 */
  return `<main class="game${V.turn === me ? ' myturn' : ''}${V.watch ? ' watch' : ''}">
  <header class="top"><button class="icb" data-do="menu" aria-label="メニュー">${IC.menu}</button><button class="icb" data-do="log" aria-label="対戦の記録">${IC.log}</button><button class="icb conf" data-do="conf" aria-label="対応の確認 ${st.conf}"><small>確認</small><b>${{ on: 'ON', auto: 'AUTO', off: 'OFF' }[st.conf]}</b></button>
    ${V.watch && V.oh ? `<button class="ohand see${O.hand > 6 ? ' many' : ''}" data-zone="${op}:hand" aria-label="${esc(O.name)}の手札を見る">${'<i></i>'.repeat(O.hand)}</button>` : `<div class="ohand${O.hand > 6 ? ' many' : ''}" aria-hidden="true">${'<i></i>'.repeat(O.hand)}</div>`}
    <div class="msg">${V.stack.length ? `<div class="stk">${V.stack.map(itemTxt).join('　')}</div>` : ''}<div class="say${mine ? '' : ' wait'}" role="status">${say}</div></div>
    ${plate(O, op)}</header>
  <div class="table"><div class="board">
    ${pile(O, op, 'deck')}${zones(O).replaceAll('class="zone', 'class="zone opp')}<span></span>
    <div class="duo opp">${pile(O, op, 'end')}${pile(O, op, 'seal')}</div>
    <div class="phx"><small>ターン</small><b class="num">${V.turnNo || 0}</b></div>
    ${hpTile(O, op)}<div class="fzone">${V.fz ? tile(V.fz, cls2(V.fz), '', '', true) : '<small>フィールド<br>カード</small>'}</div>${hpTile(M, me)}
    <div class="phx ${V.turn === me ? 'mine' : 'theirs'}"><small>${V.turn == null ? '' : WHO(V.turn)}</small><b>${phName}</b></div>
    <div class="duo me">${pile(M, me, 'end')}${pile(M, me, 'seal')}</div>
    <span></span>${zones(M).replaceAll('class="zone', 'class="zone me')}${pile(M, me, 'deck')}
  </div></div>
  <footer class="bot">${plate(M, me)}<div class="hand${hn > 7 ? ' many' : ''}"${fx.dw ? ` style="--dw:${fx.dw}ms"` : ''}>${M.hand.map(fan).join('') || (V.hid ? '<i class="bkc"></i>'.repeat(V.hid) : '<span class="hint">手札なし</span>')}</div></footer>
  <aside class="ctl">${costP(O, op)}<div class="bar">${bar}</div>${costP(M, me)}</aside>
  ${fx.banner ? `<div class="banner${V.turn === me ? '' : ' opp'}" aria-hidden="true"><span>${fx.banner}</span></div>` : ''}
  ${fx.dhp && fx.dhp[me] < 0 ? `<div class="hurt" data-k="${V.turnNo}.${V.log.length}" style="--dd:${fx.dd || 0}ms"></div>` : ''}
  ${sheetHtml(V, ix, L)}${order}${result}${st.gone && V.winner == null ? `<div class="gone" role="alert"><span>${st.sess.lost ? '部屋を作った人' : V.watch ? '対戦している人' : '相手'}との通信が切れています。戻るのを待っています…</span>${st.sess.abort ? '<button class="btn ghost" data-do="abort">対戦を中止する</button>' : '<button class="btn ghost" data-do="leave">部屋を出る</button>'}</div>` : ''}</main>`;
}
const TURN_SVG = `<svg viewBox="0 0 200 200" aria-hidden="true"><defs><radialGradient id="tg1" cx=".5" cy=".28" r=".8"><stop stop-color="#4f9bd6"/><stop offset=".5" stop-color="#1f5488"/><stop offset="1" stop-color="#0b2340"/></radialGradient><radialGradient id="tg0" cx=".5" cy=".3" r=".8"><stop stop-color="#4b4a47"/><stop offset="1" stop-color="#1d1d1d"/></radialGradient><linearGradient id="tg2" x2="0" y2="1"><stop stop-color="#f4dfae"/><stop offset=".5" stop-color="#a47c3e"/><stop offset="1" stop-color="#e0c078"/></linearGradient></defs>
  <circle cx="100" cy="100" r="90" fill="#0b0c0d"/><circle cx="100" cy="100" r="89" fill="none" stroke="url(#tg2)" stroke-width="6"/><circle class="halo" cx="100" cy="100" r="80" fill="none" stroke-width="6"/><circle cx="100" cy="100" r="74" fill="url(#tg0)"/><circle class="gem" cx="100" cy="100" r="74" fill="url(#tg1)"/><circle cx="100" cy="100" r="74" fill="none" stroke="url(#tg2)" stroke-width="2.5"/>
  <path d="M100 -2l9 15-9 15-9-15zM100 172l9 15-9 15-9-15zM-2 100l15-9 15 9-15 9zM172 100l15-9 15 9-15 9z" fill="url(#tg2)" stroke="#0b0c0d" stroke-width="2"/></svg>`;
const onBoard = (pk, ix) => pk.tgts.every(i => i === 'P' || (ix[i] && (ix[i].z === 'field' || ix[i].z === 'fz')));   // 対象が全部盤の上なら、盤の上でじかに選ぶ

function sheetHtml(V, ix, L) {
  const wrap = (h, closable = true, cls = '') => `<div class="veil" ${closable ? 'data-do="close"' : ''}></div><div class="sheet ${cls}" role="dialog">${h}</div>`;
  const me = V.me, pk = st.pick;
  if (st.sheet === 'log') return wrap(`<h2>対戦の記録</h2><div class="loglist">${V.log.map(l => `<p>${esc(l)}</p>`).join('')}</div><button class="btn ghost" data-do="close">閉じる</button>`, true, 'frame9 log');
  if (st.sheet === 'set') return wrap(`<h2>設定</h2><div class="scroll sets">${setBody()}</div><button class="btn" data-do="close">対戦にもどる</button>`, true, 'frame9 setsh');
  if (st.sheet === 'menu') return wrap(`<h2>メニュー</h2><p class="hint">${st.sess.code ? '部屋番号 ' + st.sess.code : V.watch ? 'CPU同士の対戦' : 'CPU戦'}</p>${volHtml()}<button class="btn ghost" data-do="settings">くわしい設定</button>${st.sess.toRoom && V.watch ? '<button class="btn" data-do="toroom">部屋にもどる</button>' : st.sess.toRoom && V.winner == null ? '<button class="btn red" data-do="giveup">降参する</button>' : ''}<button class="btn${st.sess.toRoom ? ' ghost' : ' red'}" data-do="leave">${st.sess.toRoom ? '部屋を出る' : '対戦をやめる'}</button><button class="btn" data-do="close">対戦にもどる</button>`, true, 'frame9 box');
  if (st.sheet && st.sheet.zone) { const [q, z] = st.sheet.zone.split(':'); const cs = z === 'hand' ? V.oh || [] : V.P[q][z]; return wrap(`<h2>${V.watch ? esc(V.P[q].name) : +q === me ? '自分' : '相手'}の${z === 'hand' ? '手札' : ZN[z]}（${cs.length}枚）</h2><div class="pick scroll${cs.length < 6 ? ' few' : cs.length < 8 ? ' mid' : ''}">${cs.slice().reverse().map(c => tile(c, !st.busy && L.some(x => x.iid === c.i) ? 'can' : '')).join('') || '<p class="hint">カードはありません</p>'}</div><button class="btn ghost" data-do="close">閉じる</button>`); }
  if (pk && pk.type === 'tgt') {
    if (onBoard(pk, ix)) return '';
    const t = pk.tgts.map(i => i === 'P' ? `<button class="cd tP tg" data-c="P"><span class="nm">相手プレイヤー</span></button>` : `<div class="own">${tile(ix[i], 'tg')}${ix[i].o === me ? '自分' : '相手'}・${ZN[ix[i].z]}</div>`).join(''), src = pk.A.iid ?? V.prompt.src;
    return wrap(`<h2>対象を選ぶ</h2>${src != null && ix[src] ? `<p class="hint">《${esc(CARDS[ix[src].id].name)}》の効果</p>` : ''}<div class="pick scroll${pk.tgts.length < 6 ? ' few' : pk.tgts.length < 8 ? ' mid' : ''}">${t}</div>${pk.forced ? '' : '<button class="btn ghost" data-do="close">やめる</button>'}`, !pk.forced);
  }
  if (pk && pk.type === 'multi' && pk.kind !== 'disc') {
    const ch = new Set(pk.chosen), sum = pk.chosen.reduce((s, i) => s + (CARDS[ix[i].id].cost || 0), 0);
    const head = { mull: ['最初の手札', 'デッキに戻して引き直すカードを選ぶ。1度だけできます。'], 
      ex: ['エクス召喚の素材', `合計コスト ${sum} / ${pk.m && pk.m.need}。手札・フィールドのモンスターをエンドゾーンへ送ります。`],
      tru: ['トゥルー召喚', `合計コスト ${sum} / ${pk.m && pk.m.need}。自分フィールドのカードを重ねて、その上に出します。`], lim: ['リミット召喚', `エンドゾーンのエクスカードを ${pk.m && pk.m.over} 枚封印します（いま ${pk.chosen.length} 枚）。`] }[pk.kind];
    const okB = pk.kind === 'mull' ? `<button class="btn" data-do="multiok">${ch.size ? ch.size + '枚引き直す' : 'このまま始める'}</button>`
      : `<button class="btn" data-do="multiok"${(pk.kind === 'ex' || pk.kind === 'tru' ? sum >= pk.m.need && V.P[me].field.length - pk.chosen.filter(i => ix[i].z === 'field').length < (V.fieldMax || 5) : ch.size === pk.m.over) ? '' : ' disabled'}>召喚する</button>${pk.kind === 'ex' && !ch.size ? '<button class="btn" data-do="auto">おまかせで選ぶ</button>' : ''}<button class="btn ghost" data-do="close">やめる</button>`;
    const mark = pk.kind === 'mull' ? '引き直す' : pk.kind === 'lim' ? '封印する' : '素材';
    return wrap(`<h2>${head[0]}</h2><p class="hint">${head[1]}</p><div class="pick scroll${pk.from.length < 6 ? ' few' : pk.from.length < 8 ? ' mid' : ''}">${pk.from.map(i => { const t = tile(ix[i], ch.has(i) ? 'chosen' : '', `data-multi="1" data-mark="${mark}"`); return pk.kind === 'ex' ? `<div class="own">${t}${ZN[ix[i].z]}</div>` : t; }).join('')}</div><div class="row2">${okB}</div>`, pk.kind === 'ex' || pk.kind === 'lim' || pk.kind === 'tru');
  }
  if (st.sel != null && ix[st.sel]) {   // 選んだカード：左にカードを大きく出し、命令はカードのすぐ上に出す（置き場所は afterGame が決める）
    const c = ix[st.sel], d = CARDS[c.id], acts = st.busy ? [] : L.filter(x => x.iid === c.i);
    const lab = x => x.a === 'summon' ? (x.tru ? ['トゥルー召喚', `デッキの上から${x.tcost}枚`] : x.need ? ['エクス召喚', '素材を選ぶ'] : x.over ? ['リミット召喚', '封印する札を選ぶ'] : ['召喚', `コスト${pay(V, d)}`]) : x.a === 'play' ? ['発動', `コスト${pay(V, d)}`] : x.a === 'eff' ? ['効果', '使う'] : x.a === 'attack' ? ['攻撃', '相手を選ぶ'] : x.a === 'field' ? ['出す', 'フィールドへ'] : ['ブロック', 'このカードで'];
    return `<div class="info">${bigCard(c.id, c)}<button class="icb" data-do="close" aria-label="閉じる">${IC.close}</button></div>${acts.length ? `<div class="cmds">${acts.map((x, k) => `<button class="cmd${x.a === 'attack' ? ' atk' : ''}" data-go="${k}">${lab(x)[0]}<small>${lab(x)[1]}</small></button>`).join('')}</div>` : ''}`;
  }
  return '';
}
/* 対戦中は、相手を待つ間に画面が消えないようにする（スマホが眠ると通信が切れるため） */
let awake = null;
async function stayAwake(on) {
  try { if (on && !awake && navigator.wakeLock && !document.hidden) { awake = 'wait'; awake = await navigator.wakeLock.request('screen'); awake.addEventListener('release', () => { awake = null; }); if (!st.sess) awake.release(); } else if (!on && awake && awake.release) awake.release(); } catch (e) { awake = null; }
}
document.addEventListener('visibilitychange', () => { if (!document.hidden && st.sess && SET.awake) stayAwake(true); });
/* 画面の座標 → 回転後の #stage の中の座標 */
const loc = (x, y) => view0.rot ? [y / view0.k, (innerWidth - x) / view0.k] : [x / view0.k, y / view0.k];
const box = el => { const r = el.getBoundingClientRect(), a = loc(r.left, r.top), b = loc(r.right, r.bottom); return { l: Math.min(a[0], b[0]), r: Math.max(a[0], b[0]), t: Math.min(a[1], b[1]), b: Math.max(a[1], b[1]), x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2 }; };
/* マスの中のカードの場所と大きさ（動いている途中でも、止まった時の大きさで返す） */
const cbox = el => { const p = el.parentNode, b = box(p), k = (b.r - b.l) / (p.offsetWidth || 1), w = el.offsetWidth * k / 2, h = el.offsetHeight * k / 2; return { l: b.x - w, r: b.x + w, t: b.y - h, b: b.y + h, x: b.x, y: b.y }; };
/* 最初の手札：1枚ずつ配る */
const DEAL = 95;
function deal() {
  const s = st.sess, V = st.V; if (!s || !V || st.screen !== 'game' || st.coin || s.dealt === V.g || !V.prompt || V.prompt.kind !== 'mull' || V.prompt.p !== V.me) return; const cs = [...document.querySelectorAll('.sheet [data-multi]')]; if (!cs.length) return;
  s.dealt = V.g; const w = Math.max(0, vsEnd - performance.now() - 150) + 120; cs.forEach((c, k) => { sfx('draw', w + k * 140); if (!FX.off()) c.animate([{ transform: 'translate(46vmax,-16vmax) rotate(24deg)', opacity: 0 }, { opacity: 1, offset: .3 }, { transform: 'none' }], { duration: 380, delay: w + k * 140, easing: 'cubic-bezier(.2,.85,.3,1)', fill: 'backwards' }); });
}
/* やる事がなくなったら、10秒後に自動でターンを終える。何かできる事がある時や、記録・メニュー・カードの説明を見ている間は数えない */
const IDLE = 10000; let idle = null;
function idleEnd() {
  const V = st.V, pr = V && V.prompt, on = SET.autoEnd && st.screen === 'game' && st.sess && !st.busy && !st.sheet && st.sel == null && !st.pick && V.winner == null && pr && pr.p === V.me && pr.kind === 'main' && (pr.legal || []).every(x => x.a === 'endturn');
  if (!on) { if (idle) { clearInterval(idle.t); idle = null; const e = document.querySelector('.turn .left'); if (e) e.style.display = ''; } return; }
  const show = () => { const e = document.querySelector('.turn .left'), n = Math.ceil((idle.at - performance.now()) / 1000); if (e) { e.style.display = 'grid'; e.textContent = Math.max(0, n); } if (n <= 0) { clearInterval(idle.t); idle = null; st.autoEnd = V.turnNo; send({ a: 'endturn' }); } };
  if (!idle || idle.n !== V.turnNo) { if (idle) clearInterval(idle.t); idle = { n: V.turnNo, at: performance.now() + IDLE + (st.hold || 0) }; idle.t = setInterval(() => idle && show(), 250); } show();
}
function afterGame() {
  const V = st.V; if (!V) return;
  const cm = document.querySelector('.cmds'), inf = document.querySelector('.info');
  if (inf) {
    const el = document.querySelector(`.zone .cd[data-c="${st.sel}"],.hand .cd[data-c="${st.sel}"],.fzone .cd[data-c="${st.sel}"]`), w = inf.offsetWidth + 14, rt = !!el && box(el).l < w; inf.classList.toggle('rt', rt);
    if (cm) { const b = el ? box(el) : { x: w + 120, t: view0.H * .6 }, h = cm.offsetWidth / 2 + 6, lo = rt ? h : w + h, hi = view0.W - (rt ? w : 0) - h; let y = b.t - 8; if (y < cm.offsetHeight + 6) y = b.b + cm.offsetHeight + 8;
      cm.style.left = Math.max(lo, Math.min(hi, b.x)) + 'px'; cm.style.top = y + 'px'; }
  }
  if (V.battle && V.winner == null) { const at = i => i === 'P' ? document.querySelector(V.turn === V.me ? '.hpt.opp' : '.hpt.me') : (document.querySelector(`.zone .cd[data-c="${i}"]`) || {}).parentNode, a = at(V.battle.a), t = at(V.battle.b ?? V.battle.t); if (a && t) { const p = box(a), q = box(t); arrow(p.x, p.y, q.x, q.y); target(q, t, V); return; } }
  arrow(); target();
}
/* 攻撃の対象の印：四すみの括弧と「対象」。自分がブロックを決める時は、そこに「ブロックしない」も出す */
function target(q, el, V) {
  let g = $stage.querySelector('.tgtm'); if (!q) { if (g) g.remove(); return; } if (!g) { g = document.createElement('div'); g.className = 'tgtm'; g.onclick = ev => { if (ev.target.closest('.btn') && !st.busy) { sfx('tap'); send({ a: 'block', iid: null }); } }; $stage.appendChild(g); }
  const pr = V.prompt, ask = pr && pr.p === V.me && pr.kind === 'block' && !st.busy && !st.pick && !st.sheet, hp = el.classList.contains('hpt'), h = ask + '/' + hp; g.style.cssText = `left:${q.l - 5}px;top:${q.t - 5}px;width:${q.r - q.l + 10}px;height:${q.b - q.t + 10}px`; g.classList.toggle('hp', hp);
  if (g.dataset.h !== h) { g.dataset.h = h; g.innerHTML = `<i></i>${ask ? '<button class="btn red" data-act="noblock">ブロックしない</button>' : '<b>対象</b>'}`; }
}
/* 攻撃の矢印 */
function arrow(x0, y0, x1, y1) {
  let g = $stage.querySelector('.arrow'); if (x0 == null) { if (g) g.remove(); return; }
  if (!g) { g = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); g.setAttribute('class', 'arrow'); $stage.appendChild(g); }
  const L = Math.hypot(x1 - x0, y1 - y0) || 1, ux = (x1 - x0) / L, uy = (y1 - y0) / L, k = Math.max(5, view0.H * .014), hd = Math.min(L, k * 4), bx = x1 - ux * hd, by = y1 - uy * hd, pt = (x, y, o) => (x - uy * o).toFixed(1) + ' ' + (y + ux * o).toFixed(1);
  g.innerHTML = `<path d="M${x0} ${y0}L${pt(bx, by, k)}L${pt(bx, by, k * 2.4)}L${x1} ${y1}L${pt(bx, by, -k * 2.4)}L${pt(bx, by, -k)}Z"/>`;
}

/* ---- あそびかた（docs/rules-memo.txt と、いまの仮の決めをまとめたもの） ---- */
function rulesHtml() {
  const sec = (t, ...ps) => `<section><h2>${t}</h2>${ps.map(p => Array.isArray(p) ? `<ul>${p.map(x => `<li>${x}</li>`).join('')}</ul>` : `<p>${p}</p>`).join('')}</section>`;
  return `<main class="dbld" style="grid-template-rows:auto minmax(0,1fr) auto"><header class="dh"><h2 class="gt">あそびかた</h2></header><div class="scroll"><div class="rules">
  ${sec('勝ち負け', [`HPは${RULES.hp}。相手のHPを0にすると勝ち。`, 'デッキが無くなった人は負け。'])}
  ${sec('始めかた', ['5枚引き、いらないカードを1度だけ引き直せる。', 'コイントスで勝った人が、先攻か後攻を選ぶ。'])}
  ${sec('ターンの流れ', ['<b>リセット</b>　コストが' + RULES.cost + 'に戻る。', `<b>ドロー</b>　手札が${RULES.hand}枚になるまで引く。`, '<b>メイン</b>　モンスターの召喚、カードの使用、攻撃を、好きな順番でできる。攻撃は1体につき1回。先攻の1ターン目は攻撃できない。', '<b>エンド</b>　いらない手札を、何枚でも捨てられる。コストはかからず、捨てたカードの効果は発動しない。そのあと、<b>お互いのコストが' + RULES.cost + 'に回復する</b>。相手のターンにも、ブレイクカードや効果を使える。'])}
  ${sec('戦闘', ['ATKの大きいほうが勝ち、負けたモンスターはエンドゾーンへ。同じなら両方。', '<b>戦闘に勝つと、そのモンスターのLvが1上がる</b>（Lv3まで）。攻撃しても、ブロックしても上がる。相打ちでは上がらない。Lvが変わるとATKも変わる。', '<b>カードの向きでLvが分かる。</b>Lv1は正面、Lv2は右に倒す、Lv3は左に倒す。ジャッジメントはブラックが右、ホワイトが左。場を離れるとLv1（正面）に戻る。', 'プレイヤーへの直接攻撃は1ダメージ。', '攻撃されたら、ほかのモンスターでブロックできる（1体につき1ターン1回）。', '「強制勝利」はATKに関係なく戦闘に勝つ。'])}
  ${sec('カードの種類', ['<b>モンスター</b>　コストを支払って召喚する。', '<b>ブレイク</b>　使い切りのカード。条件とコストが合えば、<b>自分のターンでも相手のターンでも、いつでも使える</b>。使えるカードは光る。', '<b>エクス</b>　手札とフィールドのモンスターを、合計コストが EXTRA COST 以上になるようエンドゾーンへ送って出す。', '<b>リミット</b>　エンドゾーンのエクスカードを OVER COST の枚数だけ封印して出す。', '<b>トゥルー</b>　コストを支払って出すか、デッキの上から T-COST の枚数を使ってトゥルー召喚する。', '<b>ジャッジメント</b>　自分のHPで、ブラックかホワイトに変わる。', '<b>フィールド</b>　場に1枚だけ。効果はお互いにかかる。'])}
  <section class="mkl"><h2>マークの意味</h2><p>カードの上のマークで、どんな効果か分かる。場に出たあとは、まだ働く効果のマークだけが残る。うすいマークは、書いてあるレベルになると働く。</p><dl>${Object.keys(MARKS).filter(k => Object.values(CARD_MARKS).some(a => a.some(m => m[0] === k))).map(k => `<dt><i class="mk ${MARKS[k].c || ''}${MARKS[k].x ? ' no' : ''}">${glyph(k)}</i></dt><dd>${MARKS[k].d}</dd>`).join('')}</dl><p class="cr">マークの絵柄：<a href="https://game-icons.net" target="_blank" rel="noopener">Game Icons</a>（CC BY 3.0）</p></section>
  ${sec('後出しが先', '相手がカードを使った時は、それに対応してカードを使える。後から出したものから順に処理する。', '左上の「確認」で、対応するか聞く回数を変えられる。AUTOは意味のありそうな時だけ、ONは毎回、OFFはブロックのほかは聞かない。')}
  ${sec('操作', ['手札のカードを盤へドラッグすると使う。', 'モンスターを相手へドラッグすると攻撃する。自分のターンなら、いつでもできる。', 'カードを押すと、できることが上に出る。もう一度押すと、それを使う。', '攻撃は、モンスターを押して相手を押すだけでもできる。', '攻撃された時は、ブロックするモンスターを押す。ブロックしない時は、攻撃の対象に出る「ブロックしない」を押す。', 'できる事が無くなると、10秒後に自動でターンが終わる。', '長押し（PCはマウスを乗せる）で詳しく見られる。', 'PCは、スペースで右の丸いボタン、Escでやめる。'])}
  ${sec('オンライン対戦', ['「部屋を作る」を押し、鍵をかけるかを選ぶ。<b>鍵なし</b>は、部屋リストからだれでも入れる。<b>鍵あり</b>は、4けたの部屋番号を知っている人だけが入れる。', '友だちと遊ぶ時は、部屋番号か招待リンクを送る。', `部屋には${ROOM_MAX}人まで入れる。対戦席の2人がデッキを選んで「準備OK」を押すと、対戦が始まる。ほかの人は観戦席で見られる。`, '対戦が終わると部屋に戻る。「観戦席へ移る」「ここに座る」で、対戦する人を入れかえられる。', '観戦者に手札を見せるかは、部屋を作った人が部屋の右上で決める。', '途中で通信が切れたり、画面を読みこみ直したりしても、続きから遊べる。'])}
  ${sec('デッキ', [`${RULES.deckMin}〜${RULES.deckMax}枚。同じカードは3枚まで。`, 'エクス、リミット、コスト10のカードは同じものを1枚まで。', 'コスト10は合計3枚まで。そのうちモンスターは1枚まで。'])}
  <section><p class="cr">BGM：Emma_MA「QaziJamJam」「Determined Pursuit」、Joth「Fantasy Orchestral Theme」　効果音：Kenney、rubberduck、StarNinjas、artisticdude ほか（CC0。くわしくは audio/README.md）</p></section>
  </div></div>${navHtml('book')}</main>`;
}
/* ---- カード一覧（大きい枠で全部見る） ---- */
function galleryHtml() {
  const rk = id => (({ X: 20, L: 21, R: 22, F: 23 })[CARDS[id].type] || CARDS[id].cost), ids = Object.keys(CARDS).filter(id => CARDS[id].type !== 'T').sort((a, b) => rk(a) - rk(b) || (CARDS[a].type === 'B') - (CARDS[b].type === 'B'));
  return `<main class="dbld" style="grid-template-rows:auto minmax(0,1fr) auto"><header class="dh"><h2 class="gt">カード一覧</h2><span class="hint">${ids.length}種。いまはすべて仮のカードです。</span></header><div class="scroll gal">${ids.map(id => bigCard(id)).join('')}</div>${navHtml('cards')}</main>`;
}

/* ---- デッキ作り：左がいまのデッキ（押すと1枚へる）、右が全カード（押すと1枚ふえる） ---- */
const dtile = (id, n, attr, cls = '') => `<div class="cell2 ${cls}">${tile({ id, i: '', pw: CARDS[id].power }, '', `${attr}="${id}" aria-label="${esc(CARDS[id].name)}"`)}${n ? `<b class="cnt">×${n}</b>` : ''}</div>`;
const TAB = id => ({ X: 'X', L: 'L', R: 'R', F: 'F' })[CARDS[id].type] || String(CARDS[id].cost);
/* デッキ一覧：新しく作るか、いまあるデッキを編集するかを選ぶ。自分のデッキは並べ替えられる */
const DSORT = { hand: '自由', new: '新しい順', name: '名前順', num: '枚数順' }, CSORT = { cost: 'コスト', atk: 'ATK', name: '名前', type: '種類' };
function sortDecks(mode) {
  const cur = st.decks[+st.deckSel.slice(1)], own = st.deckSel[0] === 'u'; if (mode) { st.dsort = mode; store.set('cg_dsort', mode); }
  const f = { new: (a, b) => (b.t || 0) - (a.t || 0), name: (a, b) => a.name.localeCompare(b.name, 'ja'), num: (a, b) => b.cards.length - a.cards.length }[st.dsort]; if (f) st.decks.sort(f);
  store.set('cg_decks', st.decks); if (own && cur) { st.deckSel = 'u' + st.decks.indexOf(cur); store.set('cg_deckSel', st.deckSel); }
}
const face = cards => cards.filter(i => CARDS[i] && CARDS[i].img && !'BF'.includes(CARDS[i].type)).sort((a, b) => (CARDS[b].power || 0) - (CARDS[a].power || 0))[0] || 'c501';
function decksHtml() {
  const cur = myDeck().key, one = (d, n) => { const er = deckErrors(d.cards), on = d.key === cur, i = +d.key.slice(1); return `<div class="dk${on ? ' on' : ''}" style="--bg:${pic(face(d.cards))}"><b>${esc(d.name)}</b><p>${er.length ? `<em class="err">${esc(er[0])}</em>` : `${d.cards.length}枚${on ? '　<em>使用中</em>' : ''}`}</p><div class="dkb">${on || er.length ? '' : `<button class="btn" data-use="${d.key}">使う</button>`}<button class="btn ghost" data-ed="${d.key}">${d.sample ? '元にして作る' : '編集'}</button>${d.sample || n < 2 ? '' : `<span class="mv"><button data-mv="${i}:-1" aria-label="前へ"${i ? '' : ' disabled'}>◀</button><button data-mv="${i}:1" aria-label="後ろへ"${i < n - 1 ? '' : ' disabled'}>▶</button></span>`}</div></div>`; };
  const A = allDecks(), mine = A.filter(d => !d.sample);
  return `<main class="dbld decks"><header class="dh"><h2 class="gt">デッキ</h2><span class="sp"></span>${mine.length > 1 ? `<div class="lvs srt" role="group" aria-label="並べ替え">${Object.entries(DSORT).map(([k, t]) => `<button data-ds="${k}" class="${(st.dsort || 'hand') === k ? 'on' : ''}">${t}</button>`).join('')}</div>` : ''}</header>
   <div class="scroll dks"><h3>自分のデッキ</h3><div class="dkg"><button class="dk new" data-do="dnew"><b>＋ 新しく作る</b><p>1枚も入っていないデッキから始める</p></button>${mine.map(d => one(d, mine.length)).join('')}</div><h3>サンプルデッキ</h3><div class="dkg">${A.filter(d => d.sample).map(d => one(d, 0)).join('')}</div></div>${navHtml('deck')}</main>`;
}
function openDeck(key) { const d = allDecks().find(d => d.key === key); st.edit = !d ? { name: '新しいデッキ', cards: [], idx: null } : d.sample ? { name: d.name + 'の改造', cards: d.cards.slice(), idx: null } : { name: d.name, cards: d.cards.slice(), idx: +d.key.slice(1) }; st.edit.was = edKey(); st.screen = 'deck'; render(); }
function deckHtml() {
  const e = st.edit, cnt = {}; for (const id of e.cards) cnt[id] = (cnt[id] || 0) + 1;
  const errs = deckErrors(e.cards), ids = Object.keys(CARDS).filter(id => CARDS[id].type !== 'T'), ord = id => (({ X: 20, L: 21, R: 22, F: 23 })[CARDS[id].type] || CARDS[id].cost) * 1000 + (CARDS[id].type === 'B' ? 500 : 0) + ids.indexOf(id), cs = st.csort || 'cost', by = { cost: (a, b) => ord(a) - ord(b), atk: (a, b) => (CARDS[b].power ?? -1) - (CARDS[a].power ?? -1) || ord(a) - ord(b), name: (a, b) => CARDS[a].name.localeCompare(CARDS[b].name, 'ja'), type: (a, b) => 'MJRXLBF'.indexOf(CARDS[a].type) - 'MJRXLBF'.indexOf(CARDS[b].type) || ord(a) - ord(b) }[cs], f = e.f || 'all', per = {};
  for (const id of e.cards) per[TAB(id)] = (per[TAB(id)] || 0) + 1;
  const tabs = [['all', '全部'], ...Array.from({ length: 10 }, (_, k) => [String(k + 1), k + 1]), ['X', 'EX'], ['L', 'LIMIT'], ['R', 'TRUE'], ['F', 'FIELD']].filter(([k]) => k === 'all' || ids.some(id => TAB(id) === k));
  return `<main class="dbld"><header class="dh"><button class="btn ghost" data-do="dback">戻る</button><input id="dname" class="fld" maxlength="16" value="${esc(e.name)}" aria-label="デッキの名前"><div class="dn ${errs.length ? 'bad' : ''}"><b class="num">${e.cards.length}</b>枚</div>
   <p class="sp ${errs.length ? 'err' : 'hint'}">${errs.length ? esc(errs[0]) : ''}</p>${e.idx != null ? '<button class="btn red" data-do="ddel">消す</button>' : ''}<button class="btn" data-do="dsave"${e.cards.length ? '' : ' disabled'}>保存</button></header>
   <div class="two"><section class="pane"><h2>デッキ<small>押すと1枚へる</small><span class="lvs srt" role="group" aria-label="カードの並べ替え">${Object.entries(CSORT).map(([k, t]) => `<button data-cs="${k}" class="${cs === k ? 'on' : ''}">${t}</button>`).join('')}</span></h2><div class="scroll tiles">${Object.keys(cnt).sort(by).map(id => dtile(id, cnt[id], 'data-dec')).join('') || '<p class="hint">カードがありません</p>'}</div></section>
   <section class="pane"><div class="tabs" role="tablist">${tabs.map(([k, t]) => `<button data-tab="${k}" class="${f === k ? 'on' : ''}${/[A-Z]/.test(k) ? ' w' : ''}" role="tab" aria-selected="${f === k}">${k === 'all' ? '' : `<i style="--n:${Math.min(13, per[k] || 0)}"></i>`}${t}</button>`).join('')}</div><div class="scroll tiles">${ids.filter(id => f === 'all' || TAB(id) === f).sort(by).map(id => dtile(id, cnt[id], 'data-inc')).join('')}</div></section></div></main>`;
}

/* ================= 操作 ================= */
$app.addEventListener('click', ev => {
  if (peekHeld) { peekHeld = false; ev.preventDefault(); return; }   // 長押しで詳細を見たあとの指はなしは、タップとして扱わない
  if (swallow) return;   // ドラッグの指はなし
  const t = ev.target.closest('button,[data-c],[data-do]');
  if (!t) { if (st.pick && st.pick.type === 'tgt' && !st.pick.forced && !ev.target.closest('.sheet')) { st.pick = null; st.fx = null; render(); } else if (st.sel != null && !ev.target.closest('.info')) { st.sel = null; st.fx = null; render(); } return; }   // 何もない所を押したら選択をやめる
  st.fx = null; hidePeek();
  if (t.disabled) ; else if (t.dataset.inc || t.dataset.dec || (t.dataset.c && t.dataset.c !== 'P')) sfx('card'); else if (t.tagName === 'BUTTON') sfx('tap');
  const V = st.V, pr = V && V.prompt, L = myL(V);
  if (t.dataset.inc) { st.edit.cards.push(t.dataset.inc); return render(); }
  if (t.dataset.dec) { const k = st.edit.cards.lastIndexOf(t.dataset.dec); if (k >= 0) st.edit.cards.splice(k, 1); return render(); }
  if (t.dataset.set) { const [k, v] = t.dataset.set.split(':'); setOne(k, v); return render(); }
  if (t.dataset.fx) { FX.setFxMode(t.dataset.fx); return render(); }
  if (t.dataset.pf) { st.pfTab = t.dataset.pf; const e = document.querySelector('.pick2'); if (e) e.scrollTop = 0; return render(); }
  if (t.dataset.pic) { st.prof = { ...myProf(), [st.pfTab === 'bg' ? 'bg' : 'icon']: t.dataset.pic }; store.set('cg_prof', st.prof); return render(); }
  if (t.dataset.lv) { st.cpu = t.dataset.lv; store.set('cg_cpu', st.cpu); return render(); }
  if (t.dataset.tab) { st.edit.f = t.dataset.tab; render(); const sc = document.querySelectorAll('.scroll')[1]; if (sc) sc.scrollTop = 0; return; }
  if (t.dataset.use) { st.deckSel = t.dataset.use; store.set('cg_deckSel', st.deckSel); return render(); }
  if (t.dataset.ed) return openDeck(t.dataset.ed);
  if (t.dataset.ds) { sortDecks(t.dataset.ds); return render(); }
  if (t.dataset.cs) { st.csort = t.dataset.cs; store.set('cg_csort', st.csort); return render(); }
  if (t.dataset.mv) { const [i, d] = t.dataset.mv.split(':').map(Number), D = st.decks, c = st.deckSel[0] === 'u' ? D[+st.deckSel.slice(1)] : null; if (!D[i + d]) return; [D[i], D[i + d]] = [D[i + d], D[i]]; if (c) { st.deckSel = 'u' + D.indexOf(c); store.set('cg_deckSel', st.deckSel); } sortDecks('hand'); return render(); }
  if (t.dataset.zone) { st.sheet = { zone: t.dataset.zone }; return render(); }
  if (t.dataset.act) { const a = t.dataset.act; if (a === 'endturn' && SET.endAsk && ((V.prompt || {}).legal || []).some(x => x.a === 'attack') && !sure2('end')) return toast('まだ攻撃できるモンスターがいます。もう一度押すと、ターンを終えます'); return send(a === 'noblock' ? { a: 'block', iid: null } : a === 'first' ? { a: 'order', first: true } : a === 'second' ? { a: 'order', first: false } : { a }); }
  if (t.dataset.go) { const x = L.filter(m => m.iid === st.sel)[+t.dataset.go]; return x && doAct(x); }
  if (t.dataset.c) {
    const i = t.dataset.c === 'P' ? 'P' : +t.dataset.c, pk = st.pick;
    if (pk && pk.type === 'multi' && t.dataset.multi) {
      const k = pk.chosen.indexOf(i); if (k >= 0) pk.chosen.splice(k, 1);
      else {
        if (pk.kind === 'lim' && pk.chosen.length >= pk.m.over) pk.chosen.shift();                    // 決まった枚数だけ。多く押したら先に選んだ物と入れかえる
        pk.chosen.push(i);
      }
      return render(); }
    if (pk && pk.type === 'tgt') {
      if (pk.tgts.includes(i)) return send({ ...pk.A, tgt: i });
      const o = !pk.forced && pk.A.a === 'attack' && L.find(x => x.a === 'attack' && x.iid === i); if (o && i !== pk.A.iid) return doAct(o);   // 攻撃するモンスターを選び直す
      if (!pk.forced) { st.pick = null; render(); } return;
    }
    if (pk && pk.kind === 'disc') { toast('捨てるのは手札のカードだけです'); return; }
    if (i === 'P') return;
    if (!st.sheet && !st.busy) {
      const mv = L.filter(x => x.iid === i); if (mv.length === 1 && mv[0].a === 'attack') return doAct(mv[0]);            // 攻撃しかできないなら、すぐ相手を選ぶ
      if (!mv.length && pr && pr.p === V.me && pr.atk && pr.atk.includes(i)) return goAttack(i);                          // メイン1でも、モンスターを押せばアタックフェイズへ進んで攻撃
      if (mv.length === 1 && st.sel === i) return doAct(mv[0]);                                                          // 選んだカードをもう一度押すと決定
    }
    st.sel = st.sel === i ? null : i; if (st.sheet) st.sheet = null; return render();
  }
  if (t.dataset.room) {
    const r = (st.rooms || []).find(r => r.id === t.dataset.room); if (!r || r.busy) return; if (deckErrors(myDeck().cards).length) return toast('選んでいるデッキは使えません');
    if (!r.lock) return startGuest(r.code); st.sheet = { ask: r.id, name: r.name }; st.key = ''; render(); const e = document.querySelector('#key'); if (e) e.focus(); return;
  }
  switch (t.dataset.do) {
    case 'close': if (st.pick && (st.pick.forced || st.pick.kind === 'mull' || st.pick.kind === 'disc') && !st.sheet && st.sel == null) return; if (st.sheet || st.sel != null) { st.sheet = null; st.sel = null; } else st.pick = null; return render();
    case 'multiok': { const pk = st.pick; if (pk.kind === 'mull') return send({ a: 'mull', iids: pk.chosen }); if (pk.kind === 'disc') return send({ a: 'disc', iids: pk.chosen }); return send({ a: 'summon', iid: pk.m.iid, mats: pk.chosen, ...(pk.m.tru ? { tru: true } : {}) }); }
    case 'auto': st.pick.chosen = cheapest(V, st.pick.m); return render();
    case 'log': st.sheet = 'log'; return render();
    case 'settings': if (st.screen === 'game' && st.V) st.sheet = 'set'; else st.screen = 'settings'; return render();
    case 'full': return fullScreen();
    case 'sreset': if (!sure2('sreset')) return toast('もう一度押すと、設定を最初の状態に戻します'); Object.assign(SET, SET0); store.set('cg_set', SET); st.conf = 'auto'; store.set('cg_conf', st.conf); FX.setFxMode('on'); setVolume('bgm', 5); setVolume('se', 7); applySet(); return toast('設定を最初の状態に戻しました');
    case 'dataout': { const t = 'CG1.' + btoa(unescape(encodeURIComponent(JSON.stringify({ name: st.name, prof: myProf(), decks: st.decks, set: SET, conf: st.conf })))); return (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(() => toast('コピーしました。メモなどに貼って残してください'), () => { st.dataTxt = t; toast('下のらんの文字を、全部コピーしてください'); }); }
    case 'datain': return dataIn();
    case 'menu': st.sheet = 'menu'; return render();
    case 'leave': return leave();
    case 'watch': st.sheet = 'watch'; return render();
    case 'wstart': st.sheet = null; return startWatch();
    case 'wpause': st.sess.pause = !st.sess.pause; return render();
    case 'wfast': st.sess.fast = st.wfast = !st.sess.fast; store.set('cg_wfast', st.wfast); return render();
    case 'rematch': return st.sess.rematch();
    case 'invite': { const u = new URL(location.href); u.search = isLocal() ? '?local' : ''; u.hash = ''; u.searchParams.set('room', st.sess.code); const url = u.href.replace('local=', 'local'), copy = () => (navigator.clipboard ? navigator.clipboard.writeText(url) : Promise.reject()).then(() => toast('招待リンクをコピーしました。相手に送ってください'), () => toast('コピーできませんでした。部屋番号を伝えてください'));
      if (navigator.share && matchMedia('(pointer:coarse)').matches) navigator.share({ title: 'カードゲームの対戦', text: '部屋番号 ' + st.sess.code, url }).catch(e => { if (e.name !== 'AbortError') copy(); }); else copy(); return; }
    case 'ready': { const s = st.sess; if (!s.ready && deckErrors(myDeck().cards).length) return toast('このデッキはルールに合っていません：' + deckErrors(myDeck().cards)[0]); return s.setReady(!s.ready); }
    case 'toroom': st.sheet = null; return st.sess.toRoom();
    case 'view': st.sess.seen = 0; saveMatch(); return route(st.sess);
    case 'sit': return st.sess.setSit(true);
    case 'stand': return st.sess.setSit(false);
    case 'open': return st.sess.setOpen(!st.sess.open);
    case 'abort': return st.sess.abort();
    case 'giveup': if (!sure2('giveup')) return toast('もう一度押すと、降参します'); st.sheet = null; return st.sess.send({ a: 'giveup' });
    case 'cpu': return startCpu();
    case 'host': if (deckErrors(myDeck().cards).length) return toast('選んでいるデッキは使えません'); st.sheet = 'mkroom'; return render();
    case 'mk': case 'mklock': st.sheet = null; return startHost(null, t.dataset.do === 'mklock');
    case 'profile': st.screen = 'profile'; return render();
    case 'rooms': st.screen = 'rooms'; return render();
    case 'unlock': return openLocked(st.sheet.ask, st.key);
    case 'join': if (deckErrors(myDeck().cards).length) return toast('選んでいるデッキは使えません'); return startGuest(st.joinCode.trim());
    case 'deck': st.screen = 'decks'; return render();
    case 'dnew': return openDeck('');
    case 'dback': if (st.edit && st.edit.was !== edKey() && !sure2('dback')) return toast('保存していません。もう一度押すと、変えた所を捨てて戻ります'); st.screen = st.edit ? 'decks' : 'home'; st.edit = null; return render();
    case 'gallery': st.screen = 'gallery'; return render();
    case 'rules': st.screen = 'rules'; return render();
    case 'conf': st.conf = { auto: 'on', on: 'off', off: 'auto' }[st.conf]; store.set('cg_conf', st.conf); toast({ on: '確認 ON：対応できる時は毎回聞きます', auto: '確認 AUTO：意味のありそうな時だけ聞きます', off: '確認 OFF：ブロックのほかは聞きません' }[st.conf]); { const A = st.V && !st.busy && autoPass(st.V); if (A) { st.pick = null; send(A); } } return;
    case 'dsave': { const e = st.edit, d = { name: e.name.trim() || '自作デッキ', cards: e.cards.slice().sort(), t: Date.now() }; if (e.idx != null) st.decks[e.idx] = d; else { st.decks.push(d); e.idx = st.decks.length - 1; } store.set('cg_decks', st.decks); const bad = deckErrors(d.cards).length; if (!bad) st.deckSel = 'u' + e.idx; else if (st.deckSel === 'u' + e.idx) st.deckSel = 's0'; store.set('cg_deckSel', st.deckSel); sortDecks(); st.edit = null; st.screen = 'decks'; return toast(bad ? '保存しました。ルールに合うまで、対戦では使えません' : 'デッキを保存しました'); }
    case 'ddel': if (!sure2('ddel')) return toast('もう一度押すと、このデッキを消します'); { const k = st.edit.idx, c = st.deckSel[0] === 'u' ? +st.deckSel.slice(1) : -1; st.decks.splice(k, 1); store.set('cg_decks', st.decks); st.deckSel = c === k ? 's0' : c > k ? 'u' + (c - 1) : st.deckSel; store.set('cg_deckSel', st.deckSel); st.edit = null; st.screen = 'decks'; } return toast('デッキを消しました');
  }
});
/* 取り返しのつかないボタンは、続けて2回押した時だけ効く */
let asked = ['', 0]; const sure2 = k => { const ok = asked[0] === k && Date.now() - asked[1] < 4000; asked = [ok ? '' : k, Date.now()]; return ok; };
const edKey = () => st.edit.name + '|' + st.edit.cards.slice().sort().join();
let down = null; const sig = e => JSON.stringify(e.dataset) + e.className.replace(/\b(can|tg|sel|enter|drawn|peeking)\b/g, '').trim();
$app.addEventListener('pointerdown', ev => { const e = ev.target.closest('button,[data-c],[data-do]'); down = e && { el: e, sig: sig(e) }; }, { capture: true });
/* 押してから離すまでの間に描き直されると、ブラウザはその押下を無かったことにする。同じ場所に同じボタンがあれば、代わりに押す */
$app.addEventListener('pointerup', ev => {
  const d = down; down = null; if (!d || d.el.isConnected || (drag && drag.on) || peekHeld) return;
  const e = document.elementFromPoint(ev.clientX, ev.clientY), n = e && e.closest('button,[data-c],[data-do]');
  if (n && sig(n) === d.sig) { n.click(); swallow = true; setTimeout(() => { swallow = false; }, 40); }
});
/* メイン1からの攻撃：先にアタックフェイズへ進めて、そのモンスターの攻撃につなぐ。to＝もう決まっている相手 */
function goAttack(i, to) { if (st.busy) return; st.fx = st.sel = st.pick = st.sheet = null; st.want = { i, to, n: st.V.turnNo }; st.sess.send({ a: 'next' }); }
function wantAttack(V) {
  const w = st.want, pr = V.prompt; if (!w) return; if (V.turnNo !== w.n || V.turn !== V.me || V.winner != null || V.battle) { st.want = null; return; }
  if (!pr || pr.p !== V.me || pr.kind !== 'main') return; st.want = null; const x = (pr.legal || []).find(x => x.a === 'attack' && x.iid === w.i); if (V.phase === 'attack' && x) return x.tgts.includes(w.to) ? { ...x, to: w.to } : (st.pick = { type: 'tgt', A: { a: 'attack', iid: x.iid }, tgts: x.tgts }, undefined);
}
/* エクス召喚の素材のおまかせ：足りる組み合わせのうち、失う物がいちばん小さいものを選ぶ（場のモンスターはATK、手札はコストで重さを見る） */
function cheapest(V, m) {
  const ix = index(V), c = m.mats.map(i => ix[i]).filter(c => CARDS[c.id].cost > 0).sort((a, b) => CARDS[b.id].cost - CARDS[a.id].cost).slice(0, 14), n = V.P[V.me].field.length, max = V.fieldMax || 5; let best = null, low = 1e9;
  const w = c.map(x => x.z === 'field' ? x.pw + 600 : CARDS[x.id].cost * 450 + 300);
  for (let b = 1; b < 1 << c.length; b++) { let s = 0, t = 0, f = 0; for (let k = 0; k < c.length; k++) if (b >> k & 1) { s += CARDS[c[k].id].cost; t += w[k]; if (c[k].z === 'field') f++; } if (s >= m.need && t < low && n - f < max) { low = t; best = b; } }
  return best ? c.filter((_, k) => best >> k & 1).map(x => x.i) : [];
}
/* 1枚のカードの行動。素材や対象が要るものは、先にそれを選ぶ。to＝ドラッグで直接落とした相手 */
function doAct(x, to) {
  st.fx = null;
  if (x.tgts && to != null && x.tgts.includes(to)) return send({ a: x.a, iid: x.iid, tgt: to });
  if (x.mats) { st.pick = { type: 'multi', kind: x.tru ? 'tru' : x.need ? 'ex' : 'lim', m: x, from: x.mats, chosen: [] }; st.sel = null; st.sheet = null; return render(); }
  if (x.tgts) { st.pick = { type: 'tgt', A: { a: x.a, iid: x.iid }, tgts: x.tgts }; st.sel = null; st.sheet = null; return render(); }
  return send({ a: x.a, iid: x.iid, ...(x.tru ? { tru: true } : {}) });
}
/* ---- ドラッグ：手札は盤へ持っていくと使う。モンスターは相手へ引くと攻撃する ---- */
let drag = null, swallow = false;
const legalNow = () => st.busy || !st.V ? [] : myL(st.V);
function endDrag() { if (!drag) return; const d = drag; drag = null; document.querySelectorAll('.vsn.dv').forEach(e => e.remove()); if (d.ghost) d.ghost.remove(); document.querySelectorAll('.drag,.aim,.dtg').forEach(e => { e.classList.remove('drag', 'aim'); if (e.classList.contains('dtg')) e.classList.remove('dtg', 'tg'); }); if (d.on) arrow(); }
$app.addEventListener('pointerdown', ev => {
  if (ev.button || st.screen !== 'game' || st.pick || st.sheet) return;
  const el = ev.target.closest('.hand .cd.can,.zone .cd.can,.zone .cd.rdy'); if (!el) return;
  const i = +el.dataset.c, acts = legalNow().filter(x => x.iid === i), rdy = (((st.V || {}).prompt || {}).atk || []).includes(i), atk = acts.find(x => x.a === 'attack') || (rdy && !el.closest('.hand') ? { a: 'attack', iid: i, go: true, tgts: ['P', ...st.V.P[1 - st.V.me].field.map(c => c.i)] } : null), hand = !!el.closest('.hand');
  if (hand ? acts.length : atk) drag = { i, id: ev.pointerId, x: ev.clientX, y: ev.clientY, hand, acts, atk, on: false };
});
/* 指の下の相手。少しずれていても、いちばん近い選べる相手に吸いつく */
const dropAt = ev => {
  const e = document.elementFromPoint(ev.clientX, ev.clientY), hit = e && e.closest('.zone .cd[data-c],.hpt[data-c],.fzone .cd[data-c]'); let c = hit && (hit.classList.contains('dtg') || !document.querySelector('.dtg')) ? hit : null;
  if (!c) { const [x, y] = loc(ev.clientX, ev.clientY); let m = 1e9; for (const t of document.querySelectorAll('.dtg')) { const b = box(t), d = Math.hypot(Math.max(b.l - x, 0, x - b.r), Math.max(b.t - y, 0, y - b.b)); if (d < Math.min(m, (b.r - b.l) * .55)) { m = d; c = t; } } }
  return c ? [c, c.dataset.c === 'P' ? 'P' : +c.dataset.c] : [null, null];
};
$app.addEventListener('pointermove', ev => {
  const d = drag; if (!d || ev.pointerId !== d.id) return;
  if (!d.on) {
    if (Math.hypot(ev.clientX - d.x, ev.clientY - d.y) < 12) return;
    peekHeld = false;   // 長押しで詳細を見たあと、そのまま引いても攻撃や使用ができる
    d.on = true; hidePeek(); try { $app.setPointerCapture(d.id); } catch (e) {}
    if (st.sel != null) { st.sel = null; st.fx = null; render(); }
    const el = document.querySelector(`.game .cd[data-c="${d.i}"]`); if (!el) return endDrag();
    d.from = box(el); d.tgts = d.hand ? (d.acts.length === 1 && d.acts[0].tgts) || [] : d.atk.tgts;
    for (const i of d.tgts) { const e = document.querySelector(i === 'P' ? '.hpt.opp' : `.zone .cd[data-c="${i}"]`); if (e) { e.classList.add('tg', 'dtg'); const cx = !d.hand && i !== 'P' && index(st.V); if (cx) e.insertAdjacentHTML('afterend', vsHtml(odds(cx[d.i], cx[i])).replace('vsn ', 'vsn dv ')); } }
    if (d.hand) { const g = d.ghost = el.cloneNode(true), w = el.offsetWidth; g.className = el.className.replace('can', '') + ' dragcard'; g.style.width = w * 1.1 + 'px'; g.style.aspectRatio = '59/86'; $stage.appendChild(g); el.classList.add('drag'); }
  }
  const [x, y] = loc(ev.clientX, ev.clientY), [e, i] = dropAt(ev);
  if (d.ghost) { d.ghost.style.left = x + 'px'; d.ghost.style.top = y + 'px'; const hb = document.querySelector('.bot'); d.ghost.classList.toggle('ok', !!hb && y <= box(hb).t); } else if (e && d.tgts.includes(i)) { const b = box(e); arrow(d.from.x, d.from.y, b.x, b.y); } else arrow(d.from.x, d.from.y, x, y);
  document.querySelectorAll('.aim').forEach(n => n.classList.remove('aim')); if (e && d.tgts.includes(i)) e.classList.add('aim');
});
addEventListener('pointerup', ev => {
  const d = drag; if (!d || ev.pointerId !== d.id) return;
  if (!d.on) { drag = null; return; }
  const [, i] = dropAt(ev), y = loc(ev.clientX, ev.clientY)[1], hb = document.querySelector('.bot'), top = hb ? box(hb).t : view0.H * .8;
  endDrag(); swallow = true; setTimeout(() => { swallow = false; }, 60);
  if (!d.hand) { if (d.atk.tgts.includes(i)) { sfx('tap'); d.atk.go ? goAttack(d.i, i) : doAct(d.atk, i); } return; }
  if (y > top) return;                                       // 手札の所で離したら、やめたことにする
  if (d.acts.length === 1) return doAct(d.acts[0], i);
  st.sel = d.i; st.fx = null; render();                      // 使い方が2つ以上あれば選んでもらう
});
addEventListener('pointercancel', endDrag);
/* PC：スペース＝右の丸いボタン、Esc＝やめる */
addEventListener('keydown', ev => {
  if (st.screen !== 'game' || /INPUT|SELECT/.test(ev.target.tagName)) return;
  if (ev.code === 'Space' && !ev.repeat) { const b = document.querySelector('.turn:not(:disabled)'); if (b && !document.querySelector('.veil')) { ev.preventDefault(); b.click(); } }
  if (ev.key === 'Escape') { if (st.sheet || st.sel != null) { st.sheet = null; st.sel = null; render(); } else { const b = document.querySelector('.turn[data-do=close],.veil[data-do=close]'); if (b) b.click(); } }
});
/* 説明の枠はスクロールさせない。入りきらない時は、入るまで字を小さくする。
   カードが何十枚あっても軽いように、「全部に書く→全部まとめて測る」を交互にする（1枚ずつ測ると、そのたびに画面全体の配置を計算し直して遅い） */
function shrink(list, min, max) {   // list：{ el, px }。はみ出しているものだけ、0.5pxずつ小さくする
  for (let n = 0; list.length && n < max; n++) {
    const over = list.filter(({ el, tall }) => (tall && el.scrollHeight > el.clientHeight + 1) || el.scrollWidth > el.clientWidth + 1).filter(o => o.px > min);
    for (const o of over) { o.px -= .5; o.el.style.fontSize = o.px + 'px'; } list = over;
  }
}
function fitText(root) {
  const bigs = [...root.querySelectorAll('.big')].map(b => ({ b, w: b.clientWidth })).filter(o => o.w); if (!bigs.length) return;
  /* 説明：枠に入るいちばん大きい字にする */
  const fx = bigs.flatMap(({ b, w }) => [...b.querySelectorAll('.bfx')].map(el => ({ el, tall: true, px: w * (el.parentNode.classList.contains('jfx') ? .062 : .082) })));
  for (const o of fx) o.el.style.fontSize = o.px + 'px'; shrink(fx, 6, 60);
  for (const { b } of bigs) { const jf = [...b.querySelectorAll('.jfx .bfx')]; if (jf.length) { const m = Math.min(...jf.map(e => parseFloat(e.style.fontSize))); jf.forEach(e => { e.style.fontSize = m + 'px'; }); } }   // ブラックとホワイトは同じ字の大きさにそろえる
  /* 名前：長い時は左に寄せ、それでも入らなければ字を小さくする */
  const nm = bigs.map(({ b, w }) => { const bn = b.querySelector('.bn'); return { w, bn, sp: bn && bn.querySelector('span'), em: bn && bn.querySelector('em') }; }).filter(o => o.sp);
  for (const { bn, sp } of nm) { bn.classList.remove('lft'); sp.style.fontSize = ''; sp.style.paddingRight = ''; sp.style.width = 'max-content'; }
  for (const o of nm) { o.nw = o.sp.offsetWidth; o.side = o.em ? o.em.offsetWidth + o.w * .035 : 0; o.bw = o.bn.clientWidth; }
  for (const o of nm) { o.sp.style.width = ''; o.long = o.nw > o.bw - o.w * .05 - 2 * o.side; if (o.long) { o.bn.classList.add('lft'); o.sp.style.paddingRight = o.side + 'px'; } }
  shrink(nm.filter(o => o.long).map(o => ({ el: o.sp, px: parseFloat(getComputedStyle(o.sp).fontSize) })), 7, 40);
  /* コストのマス：はみ出す時だけ縮める */
  const cl = bigs.flatMap(({ b, w }) => [...b.querySelectorAll('.cell')].map(c => ({ c, w }))); for (const { c } of cl) c.style.zoom = '';
  for (const o of cl) o.z = o.c.scrollWidth > o.c.clientWidth + 1 ? o.c.clientWidth / (o.c.scrollWidth + o.w * .05) : 0;
  for (const { c, z } of cl) if (z) c.style.zoom = z;
}
addEventListener('resize', () => { fitText(document); if (st.screen === 'game') afterGame(); });

/* ---- カードの詳細：マウスを乗せる、または長押しで出る ---- */
const $peek = document.createElement('div'); $peek.className = 'peek'; $peek.hidden = true; $stage.appendChild($peek);
let peekT = 0, peekHeld = false, peekEl = null, peekId = null, downXY = null;
function showPeek(el) {
  if (drag && drag.on) return;
  if (st.screen === 'game' && (st.sel != null || (document.querySelector('.sheet') && !el.closest('.sheet')))) return;   // シートが開いている間は、シートの中の選択肢だけ詳細を出す
  if (!el.isConnected && el.dataset.c) el = document.querySelector(`.cd[data-c="${el.dataset.c}"]`) || el;   // 押している間に画面が描き直されていたら探し直す
  if (peekEl !== el) sfx('card', 0, .45); peekId = el.dataset.c || null;
  const c = st.screen === 'game' && st.V && index(st.V)[+el.dataset.c]; if (!c && !CARDS[el.dataset.id]) return;
  $peek.innerHTML = c ? bigCard(c.id, c) : bigCard(el.dataset.id); $peek.hidden = false; fitText($peek);
  const { x, y } = box(el);
  $peek.classList.toggle('low', y < view0.H * .42); $peek.classList.toggle('rt', x < view0.W / 2);   // カードと反対側に出す   // カードが上のほうにあれば下に、下にあれば上に出す
  if (peekEl) peekEl.classList.remove('peeking'); peekEl = el; el.classList.add('peeking');
}
function hidePeek() { clearTimeout(peekT); $peek.hidden = true; peekId = null; if (peekEl) peekEl.classList.remove('peeking'); peekEl = null; }
const cardEl = ev => { const el = ev.target.closest && ev.target.closest('.cd[data-c]'); return el && el.dataset.c !== 'P' ? el : null; };
for (const e of ['pointerdown', 'pointerup', 'click', 'keydown']) addEventListener(e, unlock, { capture: true });
/* マウスは、実際に動かして乗せた時だけ出す（止めているマウスの下にカードが来ただけでは出さない） */
let lastMove = 0;
$app.addEventListener('pointermove', ev => { if (ev.pointerType !== 'mouse' || (!ev.movementX && !ev.movementY) || ev.buttons) return; lastMove = Date.now(); const el = cardEl(ev); if (el && (el !== peekEl || $peek.hidden)) showPeek(el); });
$app.addEventListener('pointerout', ev => { if (ev.pointerType === 'mouse' && cardEl(ev)) hidePeek(); });
$app.addEventListener('pointerdown', ev => { if (ev.pointerType === 'mouse') return; const el = cardEl(ev); if (!el) return; downXY = [ev.clientX, ev.clientY]; clearTimeout(peekT); peekT = setTimeout(() => { peekHeld = true; showPeek(el); vib(8); }, SET.hold); });
$app.addEventListener('pointermove', ev => { if (downXY && !peekHeld && Math.hypot(ev.clientX - downXY[0], ev.clientY - downXY[1]) > 12) clearTimeout(peekT); });
for (const e of ['pointerup', 'pointercancel']) addEventListener(e, ev => { if (ev.pointerType === 'mouse') return; downXY = null; clearTimeout(peekT); if (peekHeld) { hidePeek(); setTimeout(() => { peekHeld = false; }, 350); } });
$app.addEventListener('contextmenu', ev => { if (cardEl(ev)) ev.preventDefault(); });

$app.addEventListener('input', ev => {
  const t = ev.target;
  if (t.dataset.vol) { setVolume(t.dataset.vol, +t.value); t.style.setProperty('--v', t.value); if (t.dataset.vol === 'se') sfx('place'); return; }
  if (t.id === 'dataTxt') st.dataTxt = t.value;
  if (t.id === 'name') { st.name = t.value; store.set('cg_name', st.name); if (st.screen === 'profile') render(); }
  if (t.id === 'code') st.joinCode = t.value.replace(/\D/g, '');
  if (t.id === 'key') st.key = t.value.replace(/\D/g, '');
  if (t.id === 'dname') st.edit.name = t.value;
  if (t.dataset.w) { const [k, f] = t.dataset.w.split(':'), w = [wset(0), wset(1)]; w[k][f] = t.value; st.wt = w; store.set('cg_wt', w); return render(); }
  if (t.id === 'deckSel') { st.deckSel = t.value; store.set('cg_deckSel', st.deckSel); if (st.sess && st.screen === 'lobby') st.sess.setReady(false); else render(); }
});
$app.addEventListener('keydown', ev => { if (ev.key !== 'Enter' || ev.isComposing) return; const b = { code: 'join', key: 'unlock' }[ev.target.id]; if (b) document.querySelector(`[data-do=${b}]`).click(); });
/* 招待リンク（?room=部屋番号）から来た時：番号を入れて、そのまま部屋に入る。読みこみ直しで入り直さないように、URLからは消す */
const q0 = new URLSearchParams(location.search), inv = (q0.get('room') || '').replace(/\D/g, '').slice(0, 4);
if (q0.has('room')) { q0.delete('room'); history.replaceState(null, '', location.pathname + (q0.size ? '?' + q0.toString().replace(/=(&|$)/g, '$1') : '')); st.joinCode = inv; }
applySet();
const old = loadMatch();
if (old && old.role === 'cpu' && old.S && old.S.winner == null) startCpu(old);
else if (old && old.role === 'host') startHost(old);
else if (old && old.role === 'guest') startGuest(old.code, old.rooms, old);
else if (inv.length === 4 && !deckErrors(myDeck().cards).length) startGuest(inv);
if (new URLSearchParams(location.search).has('cards')) st.screen = 'gallery';   // URLに ?cards を付けるとカード一覧から開く
render();
setTimeout(() => { for (const d of Object.values(CARDS)) if (d.img) new Image().src = d.img; }, 800);   // 出した瞬間に絵が抜けないように先に読む
if (new URLSearchParams(location.search).has('local')) window.__cg = { st, setView, FX, html: () => lastHtml };   // 画面の確認用（通信なしの時だけ）
