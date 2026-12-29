/* 画面と、対戦の進め方（CPU戦／ホスト／ゲスト）。
   ルールの計算はホスト側の engine.js だけがやる。ゲストは「見てよい情報(view)」を受け取り、操作を送るだけ。 */
import { CARDS, SAMPLE_DECKS, TYPE_NAME, FRAMES } from './cards.js';
import { RULES } from './rules.js';
import { newGame, act, view, deckErrors } from './engine.js';
import { aiMove } from './ai.js';
import { openRoom, isLocal } from './net.js';
import { sfx, unlock, soundOn, setSound } from './sound.js';

const $app = document.getElementById('app'), $stage = document.getElementById('stage');
/* いつも横画面にする。スマホを縦に持っている時は全体を90度回す（css の html.rot）。
   回したあとの幅と高さを --vw / --vh に入れて、CSSはそれを基準に大きさを決める。 */
const view0 = { rot: false, W: innerWidth, H: innerHeight };
function fit() {
  const rot = matchMedia('(pointer:coarse)').matches && innerHeight > innerWidth, W = rot ? innerHeight : innerWidth, H = rot ? innerWidth : innerHeight, r = document.documentElement;
  Object.assign(view0, { rot, W, H });
  r.classList.toggle('rot', rot); r.classList.toggle('land', W >= H); r.classList.toggle('short', W >= H && H <= 480);
  r.style.setProperty('--vw', W / 100 + 'px'); r.style.setProperty('--vh', H / 100 + 'px');
}
fit(); addEventListener('resize', fit); addEventListener('orientationchange', () => setTimeout(fit, 200));
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const store = { get: (k, d) => { try { const v = JSON.parse(localStorage.getItem(k)); return v ?? d; } catch (e) { return d; } }, set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} } };

const st = {
  screen: 'home', name: store.get('cg_name', ''), decks: store.get('cg_decks', []), deckSel: store.get('cg_deckSel', 's0'),
  sess: null, V: null, sel: null, pick: null, sheet: null, busy: false, msg: '', edit: null, joinCode: '',
};
const allDecks = () => [...SAMPLE_DECKS.map((d, i) => ({ key: 's' + i, ...d, sample: true })), ...st.decks.map((d, i) => ({ key: 'u' + i, ...d }))];
const myDeck = () => (allDecks().find(d => d.key === st.deckSel) || allDecks()[0]);
const myName = () => st.name.trim().slice(0, 12) || 'プレイヤー';

/* ================= 対戦の進め方 ================= */
function leave() { if (st.sess && st.sess.room) st.sess.room.close(); st.sess = null; st.V = null; st.screen = 'home'; st.pick = st.sel = st.sheet = null; st.busy = false; render(); }

function startCpu() {
  const cpuDeck = SAMPLE_DECKS[Math.floor(Math.random() * SAMPLE_DECKS.length)];
  const s = st.sess = { role: 'cpu' };
  const begin = () => { s.S = newGame([myDeck().cards, cpuDeck.cards], [myName(), 'CPU（' + cpuDeck.name + '）'], Date.now() & 0xfffffff); pump(); };
  const pump = () => {
    setView(view(s.S, 0));
    if (st.sess === s && s.S.winner == null && s.S.prompt && s.S.prompt.p === 1) setTimeout(() => { if (st.sess !== s) return; act(s.S, 1, aiMove(s.S, 1)); pump(); }, 520);
  };
  s.send = A => { const e = act(s.S, 0, A); if (e) toast(e); pump(); };
  s.rematch = begin; st.screen = 'game'; begin();
}

async function startHost() {
  st.msg = '部屋を作っています…'; render();
  try {
    let room, code;
    for (let k = 0; k < 6; k++) {
      code = String(1000 + Math.floor(Math.random() * 9000)); room = await openRoom(code);
      const taken = await new Promise(r => { let done = false; room.on(p => { if (!done && Object.keys(p).length) { done = true; r(true); } }); setTimeout(() => { if (!done) { done = true; r(false); } }, room.online ? 1200 : 250); });
      if (!taken) break; room.close(); room = null;
    }
    if (!room) throw new Error('空いている部屋が見つかりませんでした');
    const s = st.sess = { role: 'host', code, room, S: null, g: 0, ack: 0, guest: null, gName: '', gDeck: null, gHere: false };
    const publish = () => { room.set({ role: 'host', name: myName(), g: s.g, guest: s.guest, view: s.S ? { ...view(s.S, 1), ack: s.ack, g: s.g } : null }); if (s.S) setView(view(s.S, 0)); else render(); };
    s.send = A => { const e = act(s.S, 0, A); if (e) toast(e); publish(); };
    s.begin = () => { if (!s.gDeck || deckErrors(s.gDeck).length) return toast('相手のデッキがルールに合っていません'); s.g++; s.ack = 0; s.S = newGame([myDeck().cards, s.gDeck], [myName(), s.gName], Date.now() & 0xfffffff); st.screen = 'game'; publish(); };
    s.rematch = s.begin;
    room.on(peers => {
      if (st.sess !== s) return;
      if (!s.guest || (!peers[s.guest] && !s.S)) s.guest = Object.keys(peers).find(k => peers[k].role === 'guest') || null;
      const g = s.guest && peers[s.guest]; s.gHere = !!g;
      if (g) { s.gName = String(g.name || 'ゲスト').slice(0, 12); s.gDeck = Array.isArray(g.deck) ? g.deck : null;
        if (s.S && g.act && g.act.g === s.g && g.act.n === s.ack + 1) { act(s.S, 1, g.act.A || {}); s.ack = g.act.n; } }
      publish();
    });
    st.msg = ''; st.screen = 'lobby'; publish();
  } catch (e) { st.msg = ''; toast('部屋を作れませんでした：' + (e.code || e.message)); render(); }
}

async function startGuest(code) {
  if (!/^\d{4}$/.test(code)) return toast('部屋番号は4けたの数字です');
  st.msg = '部屋に入っています…'; render();
  try {
    const room = await openRoom(code), s = st.sess = { role: 'guest', code, room, host: null, full: false, sent: 0 };
    room.set({ role: 'guest', name: myName(), deck: myDeck().cards });
    s.send = A => { const V = st.V; s.sent = V.ack + 1; st.busy = true; room.set({ act: { g: V.g, n: s.sent, A } }); render(); };
    room.on(peers => {
      if (st.sess !== s) return;
      const h = Object.values(peers).find(p => p.role === 'host'); s.host = h || null; s.full = !!(h && h.guest && h.guest !== room.id);
      if (h && h.view && !s.full) { if (!st.V || h.view.g !== st.V.g || h.view.ack >= s.sent) st.busy = false; st.screen = 'game'; setView(h.view); }
      else { if (!h || !h.view) { st.V = null; if (st.screen === 'game') st.screen = 'lobby'; } render(); }
    });
    st.msg = ''; st.screen = 'lobby'; render();
  } catch (e) { st.msg = ''; toast('部屋に入れませんでした：' + (e.code || e.message)); render(); }
}

/* ================= 対戦画面の状態 ================= */
let lastKey = '';
function setView(V) {
  const key = JSON.stringify([V.g, V.turnNo, V.phase, V.prompt && [V.prompt.p, V.prompt.kind], V.stack.length, V.log.length, V.winner]);
  const pv = st.V, fld = W => new Set(W.P.flatMap(P => P.field.map(c => c.i)));
  if (pv && pv.g === V.g && V.turnNo) { const old = fld(pv); st.fx = { enter: new Set([...fld(V)].filter(i => !old.has(i))), hit: V.P.map((P, q) => P.hp < pv.P[q].hp),
    banner: pv.turnNo !== V.turnNo ? (V.turn === V.me ? 'あなたのターン' : '相手のターン') : pv.phase !== V.phase && V.phase === 'attack' ? 'アタックフェイズ' : '' }; } else st.fx = null;
  if (pv && pv.g === V.g) {
    const me = V.me, old = fld(pv), now = fld(V), cnt = (W, z) => W.P.reduce((n, P) => n + P[z].length, 0), hand = W => Array.isArray(W.P[me].hand) ? W.P[me].hand.length : 0;
    const left = [...old].filter(i => !now.has(i)).length;
    if (V.winner != null && pv.winner == null) sfx(V.winner === me ? 'win' : 'lose', 250);
    else {
      if (V.fz && (!pv.fz || pv.fz.i !== V.fz.i)) sfx('seal');
      if (V.stack.length > pv.stack.length) sfx(V.stack[V.stack.length - 1].k === 'summon' ? 'place' : 'play');
      if (st.fx && st.fx.enter.size) sfx('summon');
      if (V.battle && !pv.battle) sfx('attack');
      if (pv.battle && !V.battle && !V.P.some((P, q) => P.hp < pv.P[q].hp)) sfx('hit');
      if (V.P.some((P, q) => P.hp < pv.P[q].hp)) sfx('damage', 60);
      if (left && cnt(V, 'seal') > cnt(pv, 'seal')) sfx('seal', 80); else if (left && cnt(V, 'end') > cnt(pv, 'end')) sfx('destroy', 120); else if (left) sfx('bounce', 60);
      if (pv.turnNo !== V.turnNo) sfx('turn'); else if (pv.phase !== V.phase) sfx('phase');
      if (hand(V) > hand(pv)) sfx('draw', 150);
    }
  }
  st.V = V;
  if (key !== lastKey) { lastKey = key; st.sel = null; st.pick = null; if (st.sheet && st.sheet !== 'log') st.sheet = null;
    const pr = V.prompt, L = pr && pr.legal;
    if (L && pr.kind === 'mull') st.pick = { type: 'multi', kind: 'mull', from: V.P[V.me].hand.map(c => c.i), chosen: [] };
    if (L && pr.kind === 'enddisc') st.pick = { type: 'multi', kind: 'disc', from: [...L[0].ex, ...L[0].breaks], chosen: [] };
    if (L && pr.kind === 'target') st.pick = { type: 'tgt', A: { a: 'target' }, tgts: L[0].tgts, forced: true };
  }
  render();
}
const send = A => { if (st.busy) return; st.sel = null; st.pick = null; st.sheet = null; st.sess.send(A); };
let toastT = 0; function toast(s) { st.toast = s; clearTimeout(toastT); toastT = setTimeout(() => { st.toast = ''; render(); }, 2600); render(); }

/* ================= 部品 ================= */
const costLabel = d => d.type === 'X' ? 'E' + d.ex : d.type === 'L' ? 'L' + d.over : d.type === 'T' ? '子' : d.type === 'F' ? 'F' : d.cost;
const KW = { force: '強制勝利', immune: '効果を受けない', dbl: '直接2ダメージ', twice: '2回攻撃', noAtk: '攻撃不可' };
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
const artOf = id => { const d = CARDS[id], f = FRAMES[d.type]; return (d.img ? `<span class="art pic" style="background-image:url('${esc(d.img)}')"></span>` : `<span class="art">${sigil(id)}</span>`) + (f ? `<img class="frame" src="${esc(f)}" alt="">` : ''); };
function tile(c, cls = '', attr = '', sty = '') {
  const d = CARDS[c.id], badge = c.js === 'B' ? '<i class="bd">黒</i>' : c.js === 'W' ? '<i class="bd">白</i>' : c.tr ? `<i class="bd">Lv:T${c.un ? '・下' + c.un : ''}</i>` : c.lv > 1 ? `<i class="bd">Lv${c.lv}</i>` : '';
  return `<button class="cd t${d.type}${c.js ? ' js' + c.js : ''} ${cls}" data-c="${c.i}" style="--h:${hue(d)};${sty}" ${attr}>${artOf(c.id)}${d.type === 'F' ? '' : `<b class="co">${costLabel(d)}</b>`}${badge}${c.kw ? '<i class="kw">' + c.kw.map(k => KW[k]).join(' ') + '</i>' : ''}<span class="nm">${esc(d.name)}</span>${c.pw != null ? `<span class="pw l${c.js === 'B' ? 2 : c.js === 'W' ? 3 : c.tr ? 3 : c.lv || 1}">${c.pw}</span>` : `<span class="ty">${TYPE_NAME[d.type]}</span>`}</button>`;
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
  const bars = (l2, l3) => `<div class="bmid"><div class="b2${on(2)}"><span>${l2}</span><span><i>ATK</i>${sub(2)}</span></div>${artOf(id)}<div class="b3${on(3)}"><span><i>ATK</i>${sub(3)}</span><span>${l3}</span></div></div>`;
  const head = (lab, k = 1, o = on(1)) => `<div class="hd l${k}${o}"><span><i>ATK</i>${c && c.pw != null && (T === 'X' || T === 'L') ? c.pw : a1}</span><span>${lab}</span></div>`;
  const tag = (t, txt) => `<div class="btag"><b>${t}</b>${txt ? `<span>${esc(txt)}</span>` : ''}</div>`;
  const cell = (lab, v, cls = '') => `<div class="cell ${cls}${lab.length > 6 ? ' lg' : ''}"><small>${lab}</small><b>${v}</b></div>`;
  let top, fx, bot;
  if (T === 'B' || T === 'F') {
    top = `<div class="hd ty"><span>${TYPE_EN[T]}</span><span>${TYPE_NAME[T]}カード</span></div>${artOf(id)}`;
    fx = `<div class="bfx">${ps([d.text])}</div>`;
    bot = T === 'F' ? '' : cell('COST', d.cost);   // フィールドはコストが無いので書かない（扱いは0）
  } else if (T === 'X' || T === 'L') {
    top = head(T === 'X' ? 'Lv:3' : 'LIMIT', 3, ' on') + artOf(id);
    fx = `<div class="bfx">${ps([d.text])}${now}</div>`;
    bot = cell(T === 'X' ? 'EXTRA COST' : 'OVER COST', T === 'X' ? d.ex : d.over);
  } else if (T === 'R') {
    top = head('Lv:1') + bars('Lv:2', 'Lv:T');
    fx = `<div class="bfx">${tag('トゥルー召喚時')}${ps([d.lvT && d.lvT.text.replace(/^Lv:T（トゥルー召喚時）：/, '')])}${d.text ? tag('通常') + ps([d.text]) : ''}${now}</div>`;
    bot = cell('COST', d.cost) + cell('T-COST', d.tcost);
  } else if (J) {
    top = head('Lv:1') + bars('<u>黒</u>', '<u>白</u>');
    fx = `<div class="jfx"><div class="bfx jk${lv === 2 ? ' on' : ''}">${tag('BLACK', 'HP' + d.bmax + '以下')}${ps([d.black.text.replace(/^ブラック[^：]*：/, '')])}</div><div class="bfx${lv === 3 ? ' on' : ''}">${tag('WHITE', 'HP' + d.wmin + '以上')}${ps([d.white.text.replace(/^ホワイト[^：]*：/, '')])}</div></div>`;
    bot = cell('COST', d.cost);
  } else {
    top = head('Lv:1') + bars('Lv:2', 'Lv:3');
    fx = `<div class="bfx">${ps([d.evo && d.evo + '。', d.text, d.lv2 && d.lv2.text, d.lv3 && d.lv3.text])}${now}</div>`;
    bot = cell('COST', T === 'T' ? '―' : d.cost);
  }
  return `<div class="big t${T}" style="--h:${hue(d)}"><div class="bin"><div class="ztop">${top}</div>
    <div class="bn"><span>${esc(d.name)}</span><em>${TYPE_EN[T]}</em></div><div class="zfx${bot ? '' : ' tall'}">${fx}</div>${bot ? `<div class="zbot">${bot}</div>` : ''}</div></div>`;
}
/* デッキ作りの一覧用の、横長の小さい表示 */
function rowCard(id) {
  const d = CARDS[id];
  return `<div class="rc t${d.type}" style="--h:${hue(d)}"><div class="bart">${artOf(id)}${d.type === 'F' ? '' : `<b class="co">${costLabel(d)}</b>`}</div>
  <div><div class="bn">${esc(d.name)}</div><div class="bt">${TYPE_NAME[d.type]}${d.power != null ? '　ATK ' + d.power + (d.lv2 ? ' → ' + d.lv2.power : '') + (d.black && d.black.power ? ' / 黒 ' + d.black.power : '') : ''}</div>
  <p>${esc(d.text)}</p>${d.evo ? `<p class="sub">${esc(d.evo)}</p>` : ''}${d.lv2 ? `<p class="sub">${esc(d.lv2.text)}</p>` : ''}${d.lvT ? `<p class="sub">${esc(d.lvT.text)}</p>` : ''}${d.black ? `<p class="sub">${esc(d.black.text)}</p><p class="sub">${esc(d.white.text)}</p>` : ''}</div></div>`;
}
function index(V) { const m = {}; if (V.fz) m[V.fz.i] = { ...V.fz, z: 'fz' }; for (const P of V.P) for (const z of ['hand', 'field', 'end', 'seal']) if (Array.isArray(P[z])) for (const c of P[z]) m[c.i] = { ...c, z }; for (const it of V.stack) m[it.c.i] = { ...it.c, z: 'stack' }; return m; }
const ZN = { hand: '手札', field: 'フィールド', end: 'エンドゾーン', seal: '封印ゾーン', stack: '発動中', fz: 'フィールドカード置き場' };

/* ================= 画面 ================= */
function render() {
  const f = { home: homeHtml, lobby: lobbyHtml, game: gameHtml, deck: deckHtml, gallery: galleryHtml }[st.screen];
  const keep = document.querySelector('.scroll'); const y = keep ? keep.scrollTop : 0;
  $app.innerHTML = f() + (st.toast ? `<div class="toast" role="status">${esc(st.toast)}</div>` : '');
  const k2 = document.querySelector('.scroll'); if (k2) k2.scrollTop = y;
  const lg = document.querySelector('.loglist'); if (lg) lg.scrollTop = lg.scrollHeight;
  fitText($app);
  if (typeof peekId !== 'undefined' && peekId != null) { peekEl = document.querySelector(`.cd[data-c="${peekId}"]`); if (peekEl) peekEl.classList.add('peeking'); else hidePeek(); }
}

function homeHtml() {
  const errs = deckErrors(myDeck().cards);
  return `<main class="home"><header><h1>カードゲーム<small>(仮)　試作版</small></h1><p>HitPoint 10、コスト 10。モンスターで攻め、ブレイクで返す。</p></header>
  <section class="half blk"><label>なまえ<input id="name" maxlength="12" value="${esc(st.name)}" placeholder="プレイヤー"></label>
  <label>使うデッキ<select id="deckSel">${allDecks().map(d => `<option value="${d.key}"${d.key === myDeck().key ? ' selected' : ''}>${esc(d.name)}（${d.cards.length}枚）${d.sample ? '' : '　自作'}</option>`).join('')}</select></label>
  ${errs.length ? `<p class="err">このデッキは使えません：${esc(errs[0])}</p>` : myDeck().note ? `<p class="hint">${esc(myDeck().note)}</p>` : ''}
  <button class="btn ghost" data-do="deck">デッキを作る</button><button class="btn ghost" data-do="gallery">カード一覧を見る</button></section>
  <section class="half wht">
  <button class="btn" data-do="cpu"${errs.length ? ' disabled' : ''}>CPUと対戦する</button>
  <button class="btn" data-do="host"${errs.length ? ' disabled' : ''}>部屋を作って友だちを待つ</button>
  <div class="join"><input id="code" inputmode="numeric" maxlength="4" placeholder="部屋番号" value="${esc(st.joinCode)}"><button class="btn" data-do="join"${errs.length ? ' disabled' : ''}>部屋に入る</button></div>
  ${st.msg ? `<p class="hint">${esc(st.msg)}</p>` : ''}${isLocal() ? '<p class="hint">いまは通信なしのテスト用です。同じブラウザの別タブ同士で対戦できます。</p>' : ''}
  </section></main>`;
}

function lobbyHtml() {
  const s = st.sess;
  if (s.role === 'host') return `<main class="home"><section class="half blk"><p>部屋番号</p><div class="code">${s.code}</div><p>この番号を相手に伝えてください。</p></section>
   <section class="half wht">${s.gHere ? `<p><b>${esc(s.gName)}</b> が入りました。</p>${s.gDeck && !deckErrors(s.gDeck).length ? '' : '<p class="err">相手のデッキがルールに合っていません。</p>'}<button class="btn" data-do="begin">対戦を始める</button>` : '<p>相手が入るのを待っています…</p>'}
   <button class="btn ghost" data-do="leave">部屋を閉じる</button></section></main>`;
  return `<main class="home"><section class="half blk"><p>部屋番号</p><div class="code">${s.code}</div></section><section class="half wht">
   <p>${s.full ? 'この部屋はもう2人そろっています。' : s.host ? `<b>${esc(s.host.name || 'ホスト')}</b> の部屋に入りました。ホストが対戦を始めるのを待っています…` : 'この番号の部屋が見つかりません。ホストが部屋を開いているか確かめてください。'}</p>
   <button class="btn ghost" data-do="leave">部屋を出る</button></section></main>`;
}

const PH = [['reset', 'リセット'], ['draw', 'ドロー'], ['main1', 'メイン'], ['attack', 'アタック'], ['main2', 'メイン2'], ['end', 'エンド']];
function gameHtml() {
  const V = st.V; if (!V) return lobbyHtml();
  const me = V.me, op = 1 - me, M = V.P[me], O = V.P[op], pr = V.prompt, mine = pr && pr.p === me, L = (mine && pr.legal) || [], ix = index(V);
  const can = new Set(L.filter(x => x.iid != null).map(x => x.iid));
  const tg = st.pick && st.pick.type === 'tgt' ? new Set(st.pick.tgts) : null;
  const cls = c => (tg ? (tg.has(c.i) ? 'tg' : '') : can.has(c.i) && !st.busy ? 'can' : '') + (c.done ? ' done' : '') + (V.battle && (V.battle.a === c.i || V.battle.t === c.i || V.battle.b === c.i) ? ' inb' : '');
  const fx = st.fx || {}, ent = fx.enter || new Set();
  const cls2 = c => cls(c) + (ent.has(c.i) ? ' enter' : '') + (V.battle && V.battle.a === c.i ? ' atk' : '');
  /* 盤の上の山：デッキ・エンドゾーン・封印ゾーン・フィールドカード置き場（遊戯王の盤と同じく、モンスターゾーンの左右に置く） */
  const pile = (P, q, z) => {
    if (z === 'deck') return `<span class="pl deck" style="--n:${P.deck}" aria-label="デッキ ${P.deck}枚"><b class="num">${P.deck}</b><small>デッキ</small></span>`;
    if (z === 'fz') return '<span></span>';
    const cs = P[z], t = cs[cs.length - 1], d = t && CARDS[t.id];
    return `<button class="pl ${z}${t ? ' has' : ''}" data-zone="${q}:${z}" style="--n:${cs.length}${d ? ';--h:' + hue(d) : ''}" aria-label="${ZN[z]} ${cs.length}枚">${z === 'end' && t ? `<span class="art">${sigil(t.id)}</span>` : ''}<b class="num">${cs.length}</b><small>${z === 'end' ? 'エンド' : '封印'}</small></button>`;
  };
  const zones = P => P.field.map(c => `<div class="zone">${tile(c, cls2(c))}</div>`).join('') + Array.from({ length: Math.max(0, RULES.fieldMax - P.field.length) }, (_, k) => `<div class="zone${P.field.length + k >= (V.fieldMax || 5) ? ' off' : ''}"></div>`).join('');
  const orbs = n => Array.from({ length: RULES.cost }, (_, i) => `<i class="${i < n ? 'on' : ''}"></i>`).join('');
  const plate = (P, q) => `<div class="plate ${q === me ? 'me' : 'opp'}${V.turn === q ? ' act' : ''}"><div class="who">${esc(P.name)}</div>
    <div class="costrow"><small>コスト</small><b class="num">${P.cost}</b><span class="orbs">${orbs(P.cost)}</span></div>${q === op ? `<div class="hnd"><small>手札</small><b class="num">${O.hand}</b></div>` : ''}</div>`;
  /* まん中の2マスはHitPoint。相手のHitPointのマスは直接攻撃の的にもなる */
  const hpTile = (P, q) => `<button class="hpt ${q === me ? 'me' : 'opp'}${fx.hit && fx.hit[q] ? ' hit' : ''}${tg && tg.has('P') && q === op ? ' tg' : ''}" ${q === op ? 'data-c="P"' : 'tabindex="-1"'} aria-label="${esc(P.name)}のHitPoint ${P.hp}"><small>${q === me ? '自分' : '相手'}</small><b class="num">${P.hp}</b><span class="hpbar">${Array.from({ length: RULES.hp }, (_, i) => `<i class="${i < P.hp ? 'on' : ''}"></i>`).join('')}</span></button>`;
  const phName = Object.fromEntries(PH)[V.phase] || '準備';
  const top = V.stack[V.stack.length - 1], who = p => p === me ? '自分' : '相手';
  const itemTxt = it => `${who(it.p)}の${it.k === 'summon' ? '召喚' : it.k === 'break' ? 'ブレイク' : '効果'}《${esc(CARDS[it.c.id].name)}》${it.tgt != null && ix[it.tgt] ? '→《' + esc(CARDS[ix[it.tgt].id].name) + '》' : ''}`;
  let say = '';
  if (V.winner != null) say = V.winner === 2 ? '引き分け' : V.winner === me ? 'あなたの勝ち' : 'あなたの負け';
  else if (st.busy) say = '送信中…';
  else if (!mine) say = '相手の操作を待っています…';
  else if (pr.kind === 'main') say = V.phase === 'attack' ? 'アタックフェイズ。攻撃するモンスターを選ぶ' : 'メインフェイズ。光っているカードを選ぶ';
  else if (pr.kind === 'chain') say = itemTxt(top) + ' に対応できます';
  else if (pr.kind === 'prio') say = V.battle ? '戦闘の前にカードを使えます' : '相手のターン。カードを使えます';
  else if (pr.kind === 'block') say = `《${esc(CARDS[ix[V.battle.a].id].name)}》(${ix[V.battle.a].pw}) が${V.battle.t === 'P' ? 'あなた' : '《' + esc(CARDS[ix[V.battle.t].id].name) + '》'}に攻撃。ブロックするモンスターを選ぶ`;
  else if (pr.kind === 'order') say = 'じゃんけんに勝ちました。先攻・後攻を選ぶ';
  else if (pr.kind === 'mull') say = '引き直すカードを選ぶ（1度だけ）';
  else if (pr.kind === 'enddisc') say = 'ターンエンド。捨てるカードがあれば選ぶ';
  else if (pr.kind === 'target') say = '効果の対象を選ぶ';
  let bar = '';
  if (V.winner != null) bar = (st.sess.rematch ? '<button class="btn" data-do="rematch">もう一度</button>' : '') + '<button class="btn ghost" data-do="leave">ホームへ</button>';
  else if (mine && !st.busy) {
    if (pr.kind === 'main') bar = `<button class="btn" data-act="next">${V.phase === 'main1' && L.some(x => x.a === 'endturn') && (V.turnNo > 1 || RULES.firstTurnAttack) ? 'アタックフェイズへ' : V.phase === 'attack' ? 'メインフェイズ2へ' : 'ターン終了'}</button>${V.phase !== 'main2' && (V.turnNo > 1 || RULES.firstTurnAttack) ? '<button class="btn ghost sec" data-act="endturn">ターン終了</button>' : ''}`;
    if (pr.kind === 'chain' || pr.kind === 'prio') bar = '<button class="btn" data-act="pass">何もしない</button>';
    if (pr.kind === 'block') bar = '<button class="btn" data-act="noblock">ブロックしない</button>';
    if (pr.kind === 'order') bar = '<button class="btn" data-act="first">先攻</button><button class="btn" data-act="second">後攻</button>';
  }
  const result = V.winner != null ? `<div class="result ${V.winner === 2 ? 'draw' : V.winner === me ? 'win' : 'lose'}">${V.winner === 2 ? '引き分け' : V.winner === me ? '勝利' : '敗北'}</div>` : '';
  const hn = M.hand.length, fan = (c, k) => { const t = hn > 1 ? k / (hn - 1) * 2 - 1 : 0; return tile(c, cls(c), '', hn <= 7 ? `--r:${(t * 3.2 * Math.min(hn, 5) / 2).toFixed(1)}deg;--y:${(t * t * 9).toFixed(1)}px` : ''); };
  /* 盤：7列×3段。上段＝相手（デッキ・モンスター5・フィールド）、中段＝両者のエンド/封印と HitPoint、下段＝自分 */
  return `<main class="game${V.turn === me ? ' myturn' : ''}">
  <header class="top"><button class="gear" data-do="menu" aria-label="メニュー">☰</button>
    <div class="msg">${V.stack.length ? `<div class="stk">${V.stack.map(itemTxt).join('　')}</div>` : ''}<div class="say" role="status">${say}</div><button class="lastlog" data-do="log">${esc(V.log[V.log.length - 1] || '')}</button></div>
    ${plate(O, op)}</header>
  <div class="table"><div class="board">
    <div class="opp">${pile(O, op, 'deck')}</div>${zones(O).replaceAll('class="zone"', 'class="zone opp"')}<div class="opp">${pile(O, op, 'fz')}</div>
    <div class="duo opp">${pile(O, op, 'end')}${pile(O, op, 'seal')}</div>
    <div class="phx${V.turn === me ? ' mine' : ''}"><small>ターン${V.turnNo || 0}</small><b>${phName}</b></div>
    ${hpTile(O, op)}<div class="fzone">${V.fz ? tile(V.fz, cls2(V.fz)) : '<small>フィールド<br>カード</small>'}</div>${hpTile(M, me)}<div class="cell"></div>
    <div class="duo me">${pile(M, me, 'end')}${pile(M, me, 'seal')}</div>
    <div class="me">${pile(M, me, 'fz')}</div>${zones(M).replaceAll('class="zone"', 'class="zone me"')}<div class="me">${pile(M, me, 'deck')}</div>
  </div></div>
  <footer class="bot">${plate(M, me)}
    <div class="hand${hn > 7 ? ' many' : ''}">${M.hand.map(fan).join('') || '<span class="hint">手札なし</span>'}</div>
    <div class="bar">${bar}</div></footer>
  ${fx.banner ? `<div class="banner" aria-hidden="true"><span>${fx.banner}</span></div>` : ''}${result}
  ${sheetHtml(V, ix, L)}</main>`;
}

function sheetHtml(V, ix, L) {
  const wrap = (h, closable = true, cls = '') => `<div class="veil" ${closable ? 'data-do="close"' : ''}></div><div class="sheet ${cls}" role="dialog">${h}</div>`;
  const me = V.me, pk = st.pick;
  if (st.sheet === 'log') return wrap(`<h2>対戦の記録</h2><div class="loglist">${V.log.map(l => `<p>${esc(l)}</p>`).join('')}</div><button class="btn ghost" data-do="close">閉じる</button>`);
  if (st.sheet === 'menu') return wrap(`<h2>メニュー</h2><p class="hint">${st.sess.code ? '部屋番号 ' + st.sess.code : 'CPU戦'}</p><button class="btn" data-do="log">対戦の記録を見る</button><button class="btn ghost" data-do="sound">効果音：${soundOn() ? 'ON' : 'OFF'}</button><button class="btn" data-do="leave">対戦をやめてホームへ</button><button class="btn ghost" data-do="close">閉じる</button>`);
  if (st.sheet && st.sheet.zone) { const [q, z] = st.sheet.zone.split(':'); const cs = V.P[q][z]; return wrap(`<h2>${+q === me ? '自分' : '相手'}の${ZN[z]}（${cs.length}枚）</h2><div class="grid tiles">${cs.map(c => tile(c)).join('') || '<p class="hint">カードはありません</p>'}</div><button class="btn ghost" data-do="close">閉じる</button>`); }
  if (pk && pk.type === 'tgt') {
    const t = pk.tgts.map(i => i === 'P' ? `<button class="cd tP tg" data-c="P"><span class="nm">相手プレイヤーに直接攻撃</span></button>` : `<div class="opt">${tile(ix[i], 'tg')}<small><b>${ix[i].o === me ? '自分' : '相手'}・${ZN[ix[i].z]}</b>${esc(CARDS[ix[i].id].text)}</small></div>`).join('');
    return wrap(`<h2>${pk.A.a === 'attack' ? '攻撃先を選ぶ' : '対象を選ぶ'}</h2>${pk.A.iid != null ? `<p class="hint">《${esc(CARDS[ix[pk.A.iid].id].name)}》</p>` : V.prompt.src != null && ix[V.prompt.src] ? `<p class="hint">《${esc(CARDS[ix[V.prompt.src].id].name)}》の効果</p>` : ''}<div class="grid">${t}</div>${pk.forced ? '' : '<button class="btn ghost" data-do="close">やめる</button>'}`, !pk.forced);
  }
  if (pk && pk.type === 'multi') {
    const ch = new Set(pk.chosen), sum = pk.chosen.reduce((s, i) => s + (CARDS[ix[i].id].cost || 0), 0);
    const head = { mull: ['最初の手札', 'デッキに戻して引き直すカードを選ぶ。1度だけできます。'], disc: ['ターンエンド', 'ブレイクカードを何枚か（コストを支払う）、またはエクスカードを1枚、エンドゾーンへ捨てられます。捨てたカードの効果は発動しません。'],
      ex: ['エクス召喚の素材', `合計コスト ${sum} / ${pk.m && pk.m.need}。手札・フィールドのモンスターをエンドゾーンへ送ります。`],
      tru: ['トゥルー召喚', `合計コスト ${sum} / ${pk.m && pk.m.need}。自分フィールドのカードを重ねて、その上に出します。`], lim: ['リミット召喚', `エンドゾーンのエクスカードを ${pk.m && pk.m.over} 枚封印します（いま ${pk.chosen.length} 枚）。`] }[pk.kind];
    const okB = pk.kind === 'mull' ? `<button class="btn" data-do="multiok">${ch.size ? ch.size + '枚引き直す' : 'このまま始める'}</button>` : pk.kind === 'disc' ? `<button class="btn" data-do="multiok">${ch.size ? ch.size + '枚捨てる（コスト' + pk.chosen.filter(i => CARDS[ix[i].id].type === 'B').reduce((s, i) => s + CARDS[ix[i].id].cost, 0) + '）' : '捨てずに進む'}</button>`
      : `<button class="btn" data-do="multiok"${(pk.kind === 'ex' || pk.kind === 'tru' ? sum >= pk.m.need : ch.size === pk.m.over) ? '' : ' disabled'}>召喚する</button><button class="btn ghost" data-do="close">やめる</button>`;
    return wrap(`<h2>${head[0]}</h2><p class="hint">${head[1]}</p><div class="grid">${pk.from.map(i => `<div class="opt">${tile(ix[i], ch.has(i) ? 'chosen' : '', 'data-multi="1"')}<small><b>${ZN[ix[i].z]}</b>${esc(CARDS[ix[i].id].text)}</small></div>`).join('')}</div>${okB}`, pk.kind === 'ex' || pk.kind === 'lim' || pk.kind === 'tru');
  }
  if (st.sel != null && ix[st.sel]) {
    const c = ix[st.sel], d = CARDS[c.id], acts = st.busy ? [] : L.filter(x => x.iid === c.i);
    const lab = x => x.a === 'summon' ? (x.tru ? `トゥルー召喚する（デッキの上から${x.tcost}枚を下に重ねる）` : x.need ? 'エクス召喚する（素材を選ぶ）' : x.over ? 'リミット召喚する（封印するカードを選ぶ）' : `召喚する（コスト${d.cost}）`) : x.a === 'play' ? `発動する（コスト${d.cost}）` : x.a === 'eff' ? '効果を使う' : x.a === 'attack' ? '攻撃する' : x.a === 'field' ? 'フィールドに出す（コスト0）' : 'このカードでブロックする';
    return wrap(`${bigCard(c.id, c)}<div class="dacts"><p class="hint">${c.o === me ? '自分' : '相手'}の${ZN[c.z]}</p>${acts.map((x, k) => `<button class="btn" data-go="${k}">${lab(x)}</button>`).join('')}<button class="btn ghost" data-do="close">閉じる</button></div>`, true, 'det');
  }
  return '';
}

/* ---- カード一覧（大きい枠で全部見る） ---- */
function galleryHtml() {
  const ids = Object.keys(CARDS).filter(id => CARDS[id].type !== 'T');
  return `<main class="deck"><header class="dh"><h2 class="gt">カード一覧（${ids.length}種）</h2><span></span><span></span><button class="btn ghost" data-do="dback">戻る</button></header><p class="hint">いまのカードはすべて仮のカードです。</p><div class="scroll gal">${ids.map(id => bigCard(id)).join('')}</div></main>`;
}

/* ---- デッキ作り ---- */
function deckHtml() {
  const e = st.edit, cnt = {}; for (const id of e.cards) cnt[id] = (cnt[id] || 0) + 1;
  const errs = deckErrors(e.cards), ids = Object.keys(CARDS).filter(id => CARDS[id].type !== 'T');
  const gname = id => ({ X: 'エクスカード', L: 'リミットカード', R: 'トゥルーカード', F: 'フィールドカード' })[CARDS[id].type] || 'コスト' + CARDS[id].cost;
  const grp = [...new Set(ids.map(gname))];
  const g = gname;
  return `<main class="deck"><header class="dh"><input id="dname" maxlength="16" value="${esc(e.name)}" aria-label="デッキの名前"><div class="dn ${errs.length ? 'bad' : ''}"><b class="num">${e.cards.length}</b>枚</div>
   <button class="btn" data-do="dsave"${errs.length ? ' disabled' : ''}>保存</button><button class="btn ghost" data-do="dback">戻る</button></header>
   <p class="${errs.length ? 'err' : 'hint'}">${errs.length ? esc(errs.join('　')) : 'ルールどおりのデッキです。'}</p>
   <div class="scroll">${grp.map(G => `<h2>${G}</h2>${ids.filter(id => g(id) === G).map(id => `<div class="row">${rowCard(id)}<div class="stp"><button data-dec="${id}" aria-label="へらす">−</button><b class="num">${cnt[id] || 0}</b><button data-inc="${id}" aria-label="ふやす">＋</button></div></div>`).join('')}`).join('')}
   ${e.idx != null ? '<button class="btn ghost" data-do="ddel">このデッキを消す</button>' : ''}</div></main>`;
}

/* ================= 操作 ================= */
$app.addEventListener('click', ev => {
  if (peekHeld) { peekHeld = false; ev.preventDefault(); return; }   // 長押しで詳細を見たあとの指はなしは、タップとして扱わない
  const t = ev.target.closest('button,[data-c],[data-do]'); if (!t) return; st.fx = null; hidePeek();
  if (t.tagName === 'BUTTON' && !t.disabled) sfx('tap');
  const V = st.V, pr = V && V.prompt, L = (pr && pr.p === V.me && pr.legal) || [];
  if (t.dataset.inc) { st.edit.cards.push(t.dataset.inc); return render(); }
  if (t.dataset.dec) { const k = st.edit.cards.lastIndexOf(t.dataset.dec); if (k >= 0) st.edit.cards.splice(k, 1); return render(); }
  if (t.dataset.zone) { st.sheet = { zone: t.dataset.zone }; return render(); }
  if (t.dataset.act) { const a = t.dataset.act; return send(a === 'noblock' ? { a: 'block', iid: null } : a === 'first' ? { a: 'order', first: true } : a === 'second' ? { a: 'order', first: false } : { a }); }
  if (t.dataset.go) {
    const x = L.filter(m => m.iid === st.sel)[+t.dataset.go]; if (!x) return;
    if (x.mats) { st.pick = { type: 'multi', kind: x.tru ? 'tru' : x.need ? 'ex' : 'lim', m: x, from: x.mats, chosen: [] }; st.sel = null; return render(); }
    if (x.tgts) { st.pick = { type: 'tgt', A: { a: x.a, iid: x.iid }, tgts: x.tgts }; st.sel = null; return render(); }
    return send({ a: x.a, iid: x.iid, ...(x.tru ? { tru: true } : {}) });
  }
  if (t.dataset.c) {
    const i = t.dataset.c === 'P' ? 'P' : +t.dataset.c, pk = st.pick;
    if (pk && pk.type === 'multi' && t.dataset.multi) { const k = pk.chosen.indexOf(i); if (k >= 0) pk.chosen.splice(k, 1); else pk.chosen.push(i); return render(); }
    if (pk && pk.type === 'tgt') { if (pk.tgts.includes(i)) return send({ ...pk.A, tgt: i }); return; }
    if (i === 'P') return;
    st.sel = i; if (st.sheet) st.sheet = null; return render();
  }
  switch (t.dataset.do) {
    case 'close': if (st.pick && (st.pick.forced || st.pick.kind === 'mull' || st.pick.kind === 'disc') && !st.sheet && st.sel == null) return; if (st.sheet || st.sel != null) { st.sheet = null; st.sel = null; } else st.pick = null; return render();
    case 'multiok': { const pk = st.pick; if (pk.kind === 'mull') return send({ a: 'mull', iids: pk.chosen }); if (pk.kind === 'disc') return send({ a: 'disc', iids: pk.chosen }); return send({ a: 'summon', iid: pk.m.iid, mats: pk.chosen, ...(pk.m.tru ? { tru: true } : {}) }); }
    case 'log': st.sheet = 'log'; return render();
    case 'sound': setSound(!soundOn()); return render();
    case 'menu': st.sheet = 'menu'; return render();
    case 'leave': return leave();
    case 'rematch': return st.sess.rematch();
    case 'begin': return st.sess.begin();
    case 'cpu': return startCpu();
    case 'host': return startHost();
    case 'join': return startGuest(st.joinCode.trim());
    case 'deck': { const d = myDeck(); st.edit = d.sample ? { name: d.name + 'の改造', cards: d.cards.slice(), idx: null } : { name: d.name, cards: d.cards.slice(), idx: +d.key.slice(1) }; st.screen = 'deck'; return render(); }
    case 'dback': st.screen = 'home'; return render();
    case 'gallery': st.screen = 'gallery'; return render();
    case 'dsave': { const e = st.edit, d = { name: e.name.trim() || '自作デッキ', cards: e.cards.slice().sort() }; if (e.idx != null) st.decks[e.idx] = d; else { st.decks.push(d); e.idx = st.decks.length - 1; } store.set('cg_decks', st.decks); st.deckSel = 'u' + e.idx; store.set('cg_deckSel', st.deckSel); st.screen = 'home'; return toast('デッキを保存しました'); }
    case 'ddel': st.decks.splice(st.edit.idx, 1); store.set('cg_decks', st.decks); st.deckSel = 's0'; store.set('cg_deckSel', st.deckSel); st.screen = 'home'; return toast('デッキを消しました');
  }
});
/* 説明の枠はスクロールさせない。入りきらない時は、入るまで字を小さくする */
function fitText(root) {
  for (const big of root.querySelectorAll('.big')) {
    const w = big.clientWidth; if (!w) continue;
    /* 説明：枠に入るいちばん大きい字にする */
    for (const el of big.querySelectorAll('.bfx')) {
      let px = w * (el.parentNode.classList.contains('jfx') ? .062 : .082), n = 0; el.style.fontSize = px + 'px';
      while ((el.scrollHeight > el.clientHeight + 1 || el.scrollWidth > el.clientWidth + 1) && px > 6 && n++ < 60) { px -= .5; el.style.fontSize = px + 'px'; }
    }
    const jf = [...big.querySelectorAll('.jfx .bfx')];   // ブラックとホワイトは同じ字の大きさにそろえる
    if (jf.length) { const m = Math.min(...jf.map(e => parseFloat(e.style.fontSize))); jf.forEach(e => e.style.fontSize = m + 'px'); }
    /* 名前：長い時は左に寄せ、それでも入らなければ字を小さくする */
    const bn = big.querySelector('.bn'), sp = bn && bn.querySelector('span'), em = bn && bn.querySelector('em');
    if (sp) {
      bn.classList.remove('lft'); sp.style.fontSize = ''; sp.style.paddingRight = '';
      const r = document.createRange(); r.selectNodeContents(sp);
      const side = em ? em.offsetWidth + w * .035 : 0;
      if (r.getBoundingClientRect().width > sp.clientWidth - 2 * side) {
        bn.classList.add('lft'); sp.style.paddingRight = side + 'px';
        let px = parseFloat(getComputedStyle(sp).fontSize), n = 0;
        while (sp.scrollWidth > sp.clientWidth + 1 && px > 7 && n++ < 40) { px -= .5; sp.style.fontSize = px + 'px'; }
      }
    }
    /* コストのマス：はみ出す時だけ縮める */
    for (const c of big.querySelectorAll('.cell')) {
      c.style.zoom = ''; if (c.scrollWidth > c.clientWidth + 1) c.style.zoom = c.clientWidth / (c.scrollWidth + w * .05);
    }
  }
}
addEventListener('resize', () => fitText(document));

/* ---- カードの詳細：マウスを乗せる、または長押しで出る ---- */
const $peek = document.createElement('div'); $peek.className = 'peek'; $peek.hidden = true; $stage.appendChild($peek);
let peekT = 0, peekHeld = false, peekEl = null, peekId = null, downXY = null;
function showPeek(el) {
  if (!st.V || st.screen !== 'game') return;
  if (document.querySelector('.sheet') && (st.sel != null || !el.closest('.sheet'))) return;   // シートが開いている間は、シートの中の選択肢だけ詳細を出す
  if (!el.isConnected) el = document.querySelector(`.cd[data-c="${el.dataset.c}"]`) || el;   // 押している間に画面が描き直されていたら探し直す
  peekId = el.dataset.c;
  const i = +el.dataset.c, c = st.V && index(st.V)[i]; if (!c) return;
  $peek.innerHTML = bigCard(c.id, c) + `<p class="hint">${c.o === st.V.me ? '自分' : '相手'}の${ZN[c.z]}</p>`; $peek.hidden = false; fitText($peek);
  const r = el.getBoundingClientRect(), sx = r.left + r.width / 2, sy = r.top + r.height / 2, x = view0.rot ? sy : sx, y = view0.rot ? innerWidth - sx : sy;   // 回転している時は、回転後の位置に直す
  $peek.classList.toggle('low', y < view0.H * .42); $peek.classList.toggle('rt', x < view0.W / 2);   // カードと反対側に出す   // カードが上のほうにあれば下に、下にあれば上に出す
  if (peekEl) peekEl.classList.remove('peeking'); peekEl = el; el.classList.add('peeking');
}
function hidePeek() { clearTimeout(peekT); $peek.hidden = true; peekId = null; if (peekEl) peekEl.classList.remove('peeking'); peekEl = null; }
const cardEl = ev => { const el = ev.target.closest && ev.target.closest('.cd[data-c]'); return el && el.dataset.c !== 'P' ? el : null; };
addEventListener('pointerdown', unlock, { capture: true });
$app.addEventListener('pointerover', ev => { if (ev.pointerType !== 'mouse') return; const el = cardEl(ev); if (el) showPeek(el); });
$app.addEventListener('pointerout', ev => { if (ev.pointerType === 'mouse' && cardEl(ev)) hidePeek(); });
$app.addEventListener('pointerdown', ev => { if (ev.pointerType === 'mouse') return; const el = cardEl(ev); if (!el) return; downXY = [ev.clientX, ev.clientY]; clearTimeout(peekT); peekT = setTimeout(() => { peekHeld = true; showPeek(el); if (navigator.vibrate) navigator.vibrate(8); }, 330); });
$app.addEventListener('pointermove', ev => { if (downXY && !peekHeld && Math.hypot(ev.clientX - downXY[0], ev.clientY - downXY[1]) > 12) clearTimeout(peekT); });
for (const e of ['pointerup', 'pointercancel']) addEventListener(e, ev => { if (ev.pointerType === 'mouse') return; downXY = null; clearTimeout(peekT); if (peekHeld) { hidePeek(); setTimeout(() => { peekHeld = false; }, 350); } });
$app.addEventListener('contextmenu', ev => { if (cardEl(ev)) ev.preventDefault(); });

$app.addEventListener('input', ev => {
  const t = ev.target;
  if (t.id === 'name') { st.name = t.value; store.set('cg_name', st.name); }
  if (t.id === 'code') st.joinCode = t.value.replace(/\D/g, '');
  if (t.id === 'dname') st.edit.name = t.value;
  if (t.id === 'deckSel') { st.deckSel = t.value; store.set('cg_deckSel', st.deckSel); render(); }
});
if (new URLSearchParams(location.search).has('cards')) st.screen = 'gallery';   // URLに ?cards を付けるとカード一覧から開く
render();
